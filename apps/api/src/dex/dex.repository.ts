import { milestoneOwnerLock, pruneInvalidMilestones } from './collection-milestone.js';
import { Injectable } from '@nestjs/common';
import type { IDexCollection, IDexResponse } from './dex.types.js';
import { DatabaseService } from '../prisma/database.service.js';
import { nextUtcDayStart, utcToday } from '../trips/travel-date.js';

@Injectable()
export class DexRepository {
  constructor(private readonly database: DatabaseService) {}

  async photoIdentities(slug: string) {
    const plan = this.database.client.raw.sql`
      SELECT m."placeId", q."externalId" AS qid
      FROM public.collection c
      JOIN public."collectionMember" m ON m."collectionId" = c.id
      JOIN public."placeProviderMapping" q ON q."placeId" = m."placeId" AND q.provider = 'wikidata'
      WHERE c.slug = ${slug}
      ORDER BY m.position, q."externalId"
    `.returnsRow({ placeId: 'pg/text@1', qid: 'pg/text@1' }).build();
    const identities = new Map<string, string>();
    for await (const { placeId, qid } of this.database.client.runtime().query(plan)) {
      if (!identities.has(placeId)) identities.set(placeId, qid);
    }
    return identities;
  }

  async observeOwner(userId: string, today = utcToday()) {
    const db = this.database.client;
    return db.transaction(async tx => {
      const lock = milestoneOwnerLock(db, userId);
      for await (const row of tx.query(lock)) void row;
      const result = await this.forOwner(userId,today,tx);
      await tx.execute(pruneInvalidMilestones(db, userId, today));
      for (const collection of result.collections.filter(item=>item.completed)) {
        const members = JSON.stringify(collection.members.map(m=>m.placeId).sort());
        await tx.execute(db.raw.sql`INSERT INTO public."collectionMilestone" ("userId","collectionId",name,version,"memberIds","observedAt")
          VALUES (${userId},${collection.id},${collection.name},encode(sha256(convert_to(${members},'UTF8')),'hex'),${members},statement_timestamp())
          ON CONFLICT DO NOTHING`.affectedCount().build());
      }
      return result;
    });
  }

  async forOwner(userId: string, today = utcToday(), reader: Pick<ReturnType<DatabaseService['client']['runtime']>, 'query'> = this.database.client.runtime()): Promise<IDexResponse> {
    const plan = this.database.client.raw.sql`
      SELECT c.id, c.slug, c.name, c."inclusionRule", p.id AS "placeId",
             p.name AS "placeName", country.name AS country, country.iso2 AS "countryIso2", city.name AS city,
             CASE WHEN EXISTS (
               SELECT 1 FROM public."tripPlace" tp
               JOIN public.trip t ON t.id = tp."tripId"
               WHERE tp."placeId" = p.id AND t."userId" = ${userId}
               AND t."startDate" < ${nextUtcDayStart(today)}
             ) THEN 1 ELSE 0 END AS visited
      FROM public.collection c
      JOIN public."collectionMember" m ON m."collectionId" = c.id
      JOIN public.place p ON p.id = m."placeId"
      JOIN public.country country ON country.id = p."countryId"
      LEFT JOIN public.city city ON city.id = p."cityId"
      ORDER BY c.slug, m.position
    `.returnsRow({
      id: 'pg/text@1', slug: 'pg/text@1', name: 'pg/text@1', inclusionRule: 'pg/text@1',
      placeId: 'pg/text@1', placeName: 'pg/text@1', country: 'pg/text@1', countryIso2: 'pg/text@1',
      city: { codecId: 'pg/text@1', nullable: true }, visited: 'pg/int4@1',
    }).build();
    const collections = new Map<string, IDexCollection>();
    for await (const row of reader.query(plan)) {
      const { id, slug, name, inclusionRule, placeId, placeName, country, countryIso2, city, visited } = row;
      let collection = collections.get(id);
      if (!collection) {
        collection = { id, slug, name, inclusionRule, members: [], visitedCount: 0, totalCount: 0, completed: false };
        collections.set(id, collection);
      }
      collection.members.push({ placeId, name: placeName, country, countryIso2, city, visited: visited === 1 });
      collection.totalCount++;
      if (visited === 1) collection.visitedCount++;
    }
    return { collections: [...collections.values()].map(collection => ({
      ...collection, completed: collection.visitedCount === collection.totalCount,
    })) };
  }
}
