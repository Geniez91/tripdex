import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import type { ITripProjectDto, ITripProjectInput } from './trip-project.dto.js';

type TTransaction = Parameters<Parameters<DatabaseService['client']['transaction']>[0]>[0];
type TProjectDetails = Omit<ITripProjectInput, 'countryIds'>;

@Injectable()
export class TripProjectRepository {
  constructor(private readonly database: DatabaseService) {}

  async list(userId: string, projectId: string | null = null): Promise<ITripProjectDto[]> {
    const db = this.database.client;
    const nullableText = { codecId: 'pg/text@1', nullable: true } as const;
    const query = db.raw.sql`
      SELECT p.id, p.title, p."destinationLabel", p."plannedStartDate", p."plannedEndDate",
        p."createdAt", p."updatedAt",
        coalesce((SELECT json_agg(c."countryId" ORDER BY c."countryId")
          FROM public."tripProjectCountry" c WHERE c."projectId" = p.id), '[]'::json)::text AS "countryIds"
      FROM public."tripProject" p
      WHERE p."userId" = ${userId} AND (${projectId === null}::boolean OR p.id = ${projectId ?? ''})
      ORDER BY p."updatedAt" DESC, p.id DESC
    `.returnsRow({
      id: 'pg/text@1', title: 'pg/text@1', destinationLabel: nullableText,
      plannedStartDate: nullableText, plannedEndDate: nullableText,
      createdAt: 'pg/timestamptz-string@1', updatedAt: 'pg/timestamptz-string@1', countryIds: 'pg/text@1',
    }).build();
    const projects: ITripProjectDto[] = [];
    for await (const row of db.runtime().query(query)) {
      projects.push({ ...row, countryIds: JSON.parse(row.countryIds) as string[] });
    }
    return projects;
  }

  async create(userId: string, input: ITripProjectInput): Promise<ITripProjectDto | 'invalid-countries'> {
    const { countryIds, ...details } = input;
    return this.database.client.transaction(async (tx) => {
      if (!(await this.hasCountries(tx, countryIds))) return 'invalid-countries';
      const { userId: _owner, ...project } = await tx.orm.public.TripProject.create({ userId, ...details });
      await this.replaceCountries(tx, project.id, countryIds);
      return { ...project, countryIds: [...countryIds].sort() };
    });
  }

  async update(
    userId: string,
    projectId: string,
    countryIds: string[] | undefined,
    applyChanges: (existing: TProjectDetails) => TProjectDetails,
  ): Promise<ITripProjectDto | 'invalid-countries' | null> {
    const db = this.database.client;
    return db.transaction(async (tx) => {
      const lock = db.raw.sql`
        SELECT id FROM public."tripProject" WHERE id = ${projectId} AND "userId" = ${userId} FOR UPDATE
      `.returnsRow({ id: 'pg/text@1' }).build();
      const owned = { id: projectId, userId };
      let found = false;
      for await (const _row of tx.query(lock)) found = true;
      if (!found) return null;

      const existing = await tx.orm.public.TripProject.where(owned).first();
      if (!existing) return null;
      const details = applyChanges(existing);
      if (countryIds && !(await this.hasCountries(tx, countryIds))) return 'invalid-countries';
      const updated = await tx.orm.public.TripProject.where(owned).update(details);
      if (!updated) return null;
      const { userId: _owner, ...project } = updated;
      if (countryIds) {
        await this.replaceCountries(tx, projectId, countryIds);
        return { ...project, countryIds: [...countryIds].sort() };
      }
      const links = await tx.orm.public.TripProjectCountry.where({ projectId }).select('countryId').all();
      return { ...project, countryIds: links.map((link) => link.countryId).sort() };
    });
  }

  async delete(userId: string, projectId: string): Promise<boolean> {
    const db = this.database.client;
    const query = db.raw.sql`
      DELETE FROM public."tripProject" WHERE id = ${projectId} AND "userId" = ${userId} RETURNING id
    `.returnsRow({ id: 'pg/text@1' }).build();
    let deleted = false;
    for await (const _row of db.runtime().query(query)) deleted = true;
    return deleted;
  }

  private async hasCountries(tx: TTransaction, ids: string[]): Promise<boolean> {
    if (!ids.length) return true;
    const query = this.database.client.raw.sql`
      SELECT id FROM public.country
      WHERE id IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))
      ORDER BY id FOR KEY SHARE
    `.returnsRow({ id: 'pg/text@1' }).build();
    let matched = 0;
    for await (const _row of tx.query(query)) matched++;
    return matched === ids.length;
  }

  private async replaceCountries(tx: TTransaction, projectId: string, ids: string[]): Promise<void> {
    const db = this.database.client;
    await tx.execute(db.raw.sql`
      DELETE FROM public."tripProjectCountry" WHERE "projectId" = ${projectId}
    `.affectedCount().build());
    if (!ids.length) return;
    await tx.execute(db.raw.sql`
      INSERT INTO public."tripProjectCountry" ("projectId", "countryId")
      SELECT ${projectId}, jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)
    `.affectedCount().build());
  }
}
