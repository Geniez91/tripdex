import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import { nextUtcDayStart } from '../trips/travel-date.js';
import type { IPersonalCollectionDetail, IPersonalCollectionMember, IPersonalCollectionPlace } from './personal-collection.dto.js';

const pageSize = 25;
const placeColumns = {
  placeId: 'pg/text@1',
  name: 'pg/text@1',
  country: 'pg/text@1',
  countryIso2: 'pg/text@1',
  city: { codecId: 'pg/text@1', nullable: true },
} as const;

@Injectable()
export class PersonalCollectionRepository {
  constructor(private readonly database: DatabaseService) {}

  async list(owner: string, today: string, offset: number) {
    const rows = await this.read(owner, today, offset, null);
    return {
      collections: rows.slice(0, pageSize).map(({ members: _members, ...summary }) => summary),
      nextOffset: rows.length > pageSize ? offset + pageSize : null,
    };
  }

  async detail(owner: string, today: string, id: string): Promise<IPersonalCollectionDetail | null> {
    const [row] = await this.read(owner, today, 0, id);
    if (!row) return null;
    return { ...row, members: JSON.parse(row.members) as IPersonalCollectionMember[] };
  }

  async search(query: string): Promise<IPersonalCollectionPlace[]> {
    const db = this.database.client;
    const pattern = '%' + query.replace(/[!%_]/g, match => '!' + match) + '%';
    const plan = db.raw.sql`
      SELECT p.id AS "placeId", p.name, country.name AS country,
        country.iso2 AS "countryIso2", city.name AS city
      FROM public.place p
      JOIN public.country country ON country.id = p."countryId"
      LEFT JOIN public.city city ON city.id = p."cityId"
      WHERE p.name ILIKE ${pattern} ESCAPE '!'
      ORDER BY lower(p.name), country.iso2, p.id
      LIMIT 25
    `.returnsRow(placeColumns).build();
    const places: IPersonalCollectionPlace[] = [];
    for await (const row of db.runtime().query(plan)) places.push(row);
    return places;
  }

  async create(owner: string, name: string) {
    const { id } = await this.database.client.orm.public.PersonalCollection.create({ userId: owner, name });
    return { id, name, visitedCount: 0, totalCount: 0, completed: false };
  }

  async rename(owner: string, id: string, name: string, today: string) {
    const db = this.database.client;
    return db.transaction(async tx => {
      const updated = await tx.orm.public.PersonalCollection.where({ id, userId: owner }).update({ name });
      if (!updated) return null;
      const [row] = await this.read(owner, today, 0, id, tx);
      if (!row) return null;
      const { members: _members, ...summary } = row;
      return summary;
    });
  }

  async delete(owner: string, id: string): Promise<boolean> {
    const db = this.database.client;
    const plan = db.raw.sql`
      DELETE FROM public."personalCollection" WHERE id = ${id} AND "userId" = ${owner} RETURNING id
    `.returnsRow({ id: 'pg/text@1' }).build();
    for await (const _row of db.runtime().query(plan)) return true;
    return false;
  }

  async updateMember(owner: string, id: string, placeId: string, present: boolean) {
    const db = this.database.client;
    return db.transaction(async tx => {
      const lock = db.raw.sql`
        SELECT id FROM public."personalCollection"
        WHERE id = ${id} AND "userId" = ${owner} FOR NO KEY UPDATE
      `.returnsRow({ id: 'pg/text@1' }).build();
      let owned = false;
      for await (const _row of tx.query(lock)) owned = true;
      if (!owned) return 'missing-collection' as const;

      if (!present) {
        await tx.execute(db.raw.sql`
          DELETE FROM public."personalCollectionMember" WHERE "collectionId" = ${id} AND "placeId" = ${placeId}
        `.affectedCount().build());
        return 'saved' as const;
      }

      const findPlace = db.raw.sql`
        SELECT id FROM public.place WHERE id = ${placeId} FOR KEY SHARE
      `.returnsRow({ id: 'pg/text@1' }).build();
      let known = false;
      for await (const _row of tx.query(findPlace)) known = true;
      if (!known) return 'missing-place' as const;

      await tx.execute(db.raw.sql`
        INSERT INTO public."personalCollectionMember" ("collectionId", "placeId")
        VALUES (${id}, ${placeId}) ON CONFLICT ("collectionId", "placeId") DO NOTHING
      `.affectedCount().build());
      return 'saved' as const;
    });
  }

  private async read(
    owner: string, today: string, offset: number, id: string | null,
    reader: Pick<ReturnType<DatabaseService['client']['runtime']>, 'query'> = this.database.client.runtime(),
  ) {
    const details = id !== null;
    const plan = this.database.client.raw.sql`
      WITH selected AS (
        SELECT id, name, "createdAt" FROM public."personalCollection"
        WHERE "userId" = ${owner} AND (${!details}::boolean OR id = ${id ?? ''})
        ORDER BY "createdAt" DESC, id DESC
        LIMIT ${pageSize + 1} OFFSET ${offset}
      ), members AS (
        SELECT m."collectionId", m."placeId", p.name, country.name AS country,
          country.iso2 AS "countryIso2", city.name AS city,
          EXISTS (
            SELECT 1 FROM public."tripPlace" tp
            JOIN public.trip t ON t.id = tp."tripId"
            WHERE tp."placeId" = m."placeId" AND t."userId" = ${owner}
              AND t."startDate" < ${nextUtcDayStart(today)}
          ) AS visited
        FROM selected s
        JOIN public."personalCollectionMember" m ON m."collectionId" = s.id
        JOIN public.place p ON p.id = m."placeId"
        JOIN public.country country ON country.id = p."countryId"
        LEFT JOIN public.city city ON city.id = p."cityId"
      )
      SELECT s.id, s.name, COUNT(m."placeId")::int AS "totalCount",
        COUNT(*) FILTER (WHERE m.visited)::int AS "visitedCount",
        COALESCE(json_agg(
          json_build_object('placeId', m."placeId", 'name', m.name, 'country', m.country,
            'countryIso2', m."countryIso2", 'city', m.city, 'visited', m.visited)
          ORDER BY lower(m.name), m."placeId"
        ) FILTER (WHERE ${details}::boolean AND m."placeId" IS NOT NULL), '[]'::json)::text AS members
      FROM selected s LEFT JOIN members m ON m."collectionId" = s.id
      GROUP BY s.id, s.name, s."createdAt"
      ORDER BY s."createdAt" DESC, s.id DESC
    `.returnsRow({
      id: 'pg/text@1', name: 'pg/text@1', totalCount: 'pg/int4@1',
      visitedCount: 'pg/int4@1', members: 'pg/text@1',
    }).build();
    const rows: Array<Omit<IPersonalCollectionDetail, 'members'> & { members: string }> = [];
    for await (const row of reader.query(plan)) {
      rows.push({ ...row, completed: row.totalCount > 0 && row.totalCount === row.visitedCount });
    }
    return rows;
  }
}
