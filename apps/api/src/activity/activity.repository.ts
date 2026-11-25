import { anonymousTripScope } from '../privacy/social-visibility.js';
import {
  friendTripColumns,
  visibleFriendTrips,
} from './friend-travel.queries.js';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import { nextUtcDayStart } from '../trips/travel-date.js';
import { achievementDefinitions } from '../achievements/achievement-definitions.js';

@Injectable()
export class ActivityRepository {
  constructor(private readonly database: DatabaseService) {}

  private milestones(owner: string, today: string, unlocked: string[]) {
    return this.database.client.raw.sql`
      SELECT 'ACHIEVEMENT_UNLOCKED' AS kind,code AS id,code AS title,"observedAt" AS date FROM public."achievementObservation"
      WHERE "userId"=${owner} AND "observedAt" IS NOT NULL AND code IN (SELECT jsonb_array_elements_text(${JSON.stringify(unlocked)}::jsonb))
      UNION ALL
      SELECT 'COLLECTION_COMPLETED',"collectionId" || ':' || version,name || ' · ' || jsonb_array_length("memberIds"::jsonb) || ' lieux',"observedAt"
      FROM public."collectionMilestone" m WHERE "userId"=${owner} AND "observedAt" IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(m."memberIds"::jsonb) required(id)
          WHERE NOT EXISTS (SELECT 1 FROM public."tripPlace" p JOIN public.trip t ON t.id=p."tripId"
            WHERE p."placeId"=required.id AND t."userId"=m."userId" AND t."startDate"<${nextUtcDayStart(today)}))
    `.returnsRow({
      kind: 'pg/text@1',
      id: 'pg/text@1',
      title: 'pg/text@1',
      date: 'pg/timestamptz-string@1',
    });
  }

  async personal(
    owner: string,
    today: string,
    offset: number,
    unlocked: string[],
  ) {
    const db = this.database.client;
    const plan = db.raw.sql`WITH activity AS (
      SELECT 'TRIP_STARTED' AS kind,id,title,"startDate" AS date FROM public.trip
      WHERE "userId"=${owner} AND "startDate"<${nextUtcDayStart(today)}
      UNION ALL
      SELECT * FROM (${this.milestones(owner, today, unlocked)}) milestones
    ) SELECT kind,id,title,date FROM activity ORDER BY date DESC,kind,id LIMIT 13 OFFSET ${offset}`
      .returnsRow({
        kind: 'pg/text@1',
        id: 'pg/text@1',
        title: 'pg/text@1',
        date: 'pg/timestamptz-string@1',
      })
      .build();
    const items = [];
    for await (const row of db.runtime().query(plan)) {
      const title =
        row.kind === 'ACHIEVEMENT_UNLOCKED'
          ? (achievementDefinitions.find((d) => d.code === row.id)?.name ??
            row.title)
          : row.title;
      items.push({ ...row, title });
    }
    return {
      items: items.slice(0, 12),
      nextOffset: items.length > 12 ? offset + 12 : null,
    };
  }

  async notebook(
    viewer: string,
    filter: string,
    today: string,
    unlocked: string[],
    after: string[],
    tripId = '',
    featuredContestId = '',
  ) {
    const db = this.database.client;
    const scope = anonymousTripScope(today);
    const personal =
      !!viewer && !tripId && (filter === 'all' || filter === 'personal');
    const textColumn = { codecId: 'pg/text@1', nullable: true } as const;
    const plan = db.raw.sql`
      WITH friends AS (${visibleFriendTrips(db, viewer, today)}), events AS (
        SELECT 'TRIP_STARTED' AS kind,t.id,t.title,t."startDate" AS date,t."endDate",u.username,
          u."avatarUrl",t.rating,left(t.review,240) AS review,t."userId",t."coverStoragePath"
        FROM public.trip t JOIN public."user" u ON u.id=t."userId"
        WHERE t."startDate"<${scope.before} AND (${tripId}='' OR t.id=${tripId})
          AND NOT EXISTS (SELECT 1 FROM public."userBlock" b WHERE
            (b."blockerId",b."blockedId") IN ((u.id,${viewer}),(${viewer},u.id)))
          AND ((${filter} IN ('all','public') AND t.visibility=${scope.tripVisibility} AND u."profileVisibility"=${scope.profileVisibility})
            OR (${!!viewer} AND ${filter} IN ('all','friends') AND t.id IN (SELECT id FROM friends))
            OR (${!!viewer} AND ${filter} IN ('all','personal') AND u.id=${viewer}))
        UNION ALL
        SELECT kind,id,title,date,NULL,NULL,NULL,NULL,NULL,NULL,NULL
        FROM (${this.milestones(viewer, today, unlocked)}) m WHERE ${personal}
        UNION ALL
        SELECT 'PHOTO_CONTEST_OPENED',c.id,country.name,c."startsAt",NULL,NULL,NULL,NULL,NULL,NULL,NULL
        FROM public."photoContest" c JOIN public.country country ON country.id=c."countryId"
        WHERE ${filter === 'all' && !tripId} AND c."startsAt"<=now() AND c.id IS DISTINCT FROM NULLIF(${featuredContestId}, '')
      )
      SELECT kind,id,title,to_char(date AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS date,
        to_char("endDate" AT TIME ZONE 'UTC','YYYY-MM-DD') AS "endDate",username,"avatarUrl",rating,review,"userId","coverStoragePath"
      FROM events WHERE (date,kind,id)<(${after[0]}::timestamptz,${after[1]},${after[2]})
      ORDER BY events.date DESC,kind DESC,id DESC LIMIT 13
    `
      .returnsRow({
        kind: 'pg/text@1',
        id: 'pg/text@1',
        title: 'pg/text@1',
        date: 'pg/text@1',
        endDate: textColumn,
        username: textColumn,
        avatarUrl: textColumn,
        rating: { codecId: 'pg/float8@1', nullable: true },
        review: textColumn,
        userId: textColumn,
        coverStoragePath: textColumn,
      })
      .build();
    const rows = [];
    for await (const row of db.runtime().query(plan)) rows.push(row);
    return rows;
  }

  async friends(
    viewer: string,
    today: string,
    offset: number,
    tripId: string | null = null,
  ) {
    const db = this.database.client;
    const trips = visibleFriendTrips(db, viewer, today);
    const plan = db.raw.sql`
      SELECT * FROM (${trips}) visible WHERE (${tripId === null} OR id=${tripId ?? ''})
      ORDER BY date DESC,id LIMIT 13 OFFSET ${offset}
    `
      .returnsRow(friendTripColumns)
      .build();
    const rows = [];
    for await (const row of db.runtime().query(plan)) rows.push(row);
    return rows;
  }
}
