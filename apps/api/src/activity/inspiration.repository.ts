import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import { nextUtcDayStart } from '../trips/travel-date.js';
import { acceptedPeers, visibleFriendTrips } from './friend-travel.queries.js';

@Injectable()
export class InspirationRepository {
  constructor(private readonly database: DatabaseService) {}

  private links(kind: 'countries' | 'cities' | 'places') {
    const db = this.database.client;
    const columns = {
      tripId: 'pg/text@1',
      id: 'pg/text@1',
      name: 'pg/text@1',
    } as const;
    switch (kind) {
      case 'countries':
        return db.raw
          .sql`SELECT l."tripId", d.id,d.name FROM public."tripCountry" l JOIN public.country d ON d.id=l."countryId"`.returnsRow(
          columns,
        );
      case 'cities':
        return db.raw
          .sql`SELECT l."tripId", d.id,d.name FROM public."tripCity" l JOIN public.city d ON d.id=l."cityId"`.returnsRow(
          columns,
        );
      case 'places':
        return db.raw
          .sql`SELECT l."tripId", d.id,d.name FROM public."tripPlace" l JOIN public.place d ON d.id=l."placeId"`.returnsRow(
          columns,
        );
    }
  }

  private newDestinations(
    viewer: string,
    today: string,
    kind: 'countries' | 'cities' | 'places',
  ) {
    const db = this.database.client;
    const links = this.links(kind);
    return db.raw.sql`
      WITH links AS NOT MATERIALIZED (${links})
      SELECT d.id,d.name,t."userId",t.id AS "tripId",t.title,t.date,t.username
      FROM (${visibleFriendTrips(db, viewer, today)}) t JOIN links d ON d."tripId"=t.id
      WHERE NOT EXISTS (
        SELECT 1 FROM links mine JOIN public.trip own ON own.id=mine."tripId"
        WHERE mine.id=d.id AND own."userId"=${viewer} AND own."startDate"<${nextUtcDayStart(today)}
      )
    `.returnsRow({
      id: 'pg/text@1',
      name: 'pg/text@1',
      userId: 'pg/text@1',
      tripId: 'pg/text@1',
      title: 'pg/text@1',
      date: 'pg/timestamptz-string@1',
      username: 'pg/text@1',
    });
  }

  async suggestions(
    viewer: string,
    today: string,
    kind: 'countries' | 'cities' | 'places',
    offset: number,
  ) {
    const db = this.database.client;
    const plan = db.raw.sql`
      WITH ranked AS (
        SELECT id,name,count(DISTINCT "userId")::int AS "friendCount"
        FROM (${this.newDestinations(viewer, today, kind)}) candidates GROUP BY id,name
        ORDER BY "friendCount" DESC,name,id LIMIT 7 OFFSET ${offset}
      )
      SELECT status."hasFriends",r.id,r.name,r."friendCount",
        COALESCE(c."countryId",p."countryId") AS "countryId",
        COALESCE(c."wikidataId", (SELECT min(m."externalId") FROM public."placeProviderMapping" m
          WHERE m."placeId"=p.id AND m.provider='wikidata' HAVING count(*)=1)) AS qid FROM
        (SELECT EXISTS(SELECT 1 FROM (${acceptedPeers(db, viewer)}) peers) AS "hasFriends") status
      LEFT JOIN ranked r ON true
      LEFT JOIN public.city c ON ${kind}='cities' AND c.id=r.id
      LEFT JOIN public.place p ON ${kind}='places' AND p.id=r.id
      ORDER BY r."friendCount" DESC,r.name,r.id
    `
      .returnsRow({
        hasFriends: 'pg/bool@1',
        id: { codecId: 'pg/text@1', nullable: true },
        name: { codecId: 'pg/text@1', nullable: true },
        countryId: { codecId: 'pg/text@1', nullable: true },
        qid: { codecId: 'pg/text@1', nullable: true },
        friendCount: { codecId: 'pg/int4@1', nullable: true },
      })
      .build();
    const items = [];
    let hasFriends = false;
    for await (const row of db.runtime().query(plan)) {
      hasFriends = row.hasFriends;
      if (row.id !== null && row.name !== null && row.friendCount !== null)
        items.push({
          id: row.id,
          name: row.name,
          countryId: row.countryId,
          qid: row.qid,
          friendCount: row.friendCount,
        });
    }
    return {
      hasFriends,
      items: items.slice(0, 6),
      nextOffset: items.length > 6 ? offset + 6 : null,
    };
  }

  async sources(
    viewer: string,
    today: string,
    kind: 'countries' | 'cities' | 'places',
    id: string,
    offset: number,
  ) {
    const db = this.database.client;
    const plan = db.raw.sql`
      SELECT "tripId" AS id,title,username FROM (${this.newDestinations(viewer, today, kind)}) candidates
      WHERE id=${id} ORDER BY date DESC,"tripId" LIMIT 7 OFFSET ${offset}
    `
      .returnsRow({
        id: 'pg/text@1',
        title: 'pg/text@1',
        username: 'pg/text@1',
      })
      .build();
    const items = [];
    for await (const row of db.runtime().query(plan)) items.push(row);
    return {
      items: items.slice(0, 6),
      nextOffset: items.length > 6 ? offset + 6 : null,
    };
  }
}
