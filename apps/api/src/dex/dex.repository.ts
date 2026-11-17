import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import { nextUtcDayStart, utcToday } from '../trips/travel-date.js';

@Injectable()
export class DexRepository {
  constructor(private readonly database: DatabaseService) {}

  async forOwner(userId: string, today = utcToday()) {
    const plan = this.database.client.raw.sql`
      SELECT c.id, c.slug, c.name, c."inclusionRule", p.id AS "placeId",
             p.name AS "placeName", country.name AS country, city.name AS city,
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
      WHERE c.slug = 'universal-theme-parks'
      ORDER BY m.position
    `.returnsRow({
      id: 'pg/text@1', slug: 'pg/text@1', name: 'pg/text@1', inclusionRule: 'pg/text@1',
      placeId: 'pg/text@1', placeName: 'pg/text@1', country: 'pg/text@1',
      city: { codecId: 'pg/text@1', nullable: true }, visited: 'pg/int4@1',
    }).build();
    let collection: { id: string; slug: string; name: string; inclusionRule: string } | undefined;
    const members = [];
    let visitedCount = 0;
    for await (const row of this.database.client.runtime().query(plan)) {
      const { id, slug, name, inclusionRule, placeId, placeName, country, city, visited } = row;
      collection ??= { id, slug, name, inclusionRule };
      members.push({ placeId, name: placeName, country, city, visited: visited === 1 });
      if (visited === 1) visitedCount++;
    }
    if (!collection) return null;
    return { ...collection, members, visitedCount, totalCount: members.length, completed: visitedCount === members.length };
  }
}
