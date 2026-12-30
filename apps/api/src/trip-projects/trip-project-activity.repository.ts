import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import type { ITripProjectActivityInput } from './trip-project-activity.dto.js';

@Injectable()
export class TripProjectActivityRepository {
  constructor(private readonly database: DatabaseService) {}

  list(owner: string, projectId: string) {
    return this.owned(owner, projectId, undefined, undefined);
  }

  save(owner: string, projectId: string, id: string | undefined, input: ITripProjectActivityInput) {
    return this.owned(owner, projectId, id, input);
  }

  remove(owner: string, projectId: string, id: string) {
    return this.owned(owner, projectId, id, undefined);
  }

  private owned(owner: string, projectId: string, id: string | undefined, input: ITripProjectActivityInput | undefined) {
    const db = this.database.client;
    return db.transaction(async tx => {
      const lock = db.raw.sql`
        SELECT id FROM public."tripProject" WHERE id = ${projectId} AND "userId" = ${owner} FOR UPDATE
      `.returnsRow({ id: 'pg/text@1' }).build();
      let found = false;
      for await (const _row of tx.query(lock)) found = true;
      if (!found) throw new NotFoundException('Project not found.');

      const activities = tx.orm.public.TripProjectActivity;
      if (id && !await activities.where({ id, projectId }).first()) {
        throw new NotFoundException('Activity not found.');
      }
      if (input) {
        if (input.placeId) {
          const place = db.raw.sql`
            SELECT id FROM public.place WHERE id = ${input.placeId} FOR KEY SHARE
          `.returnsRow({ id: 'pg/text@1' }).build();
          let known = false;
          for await (const _row of tx.query(place)) known = true;
          if (!known) throw new BadRequestException('Place not found in the catalogue.');
        }
        const shift = db.raw.sql`
          UPDATE public."tripProjectActivity" SET position = position + 1
          WHERE "projectId" = ${projectId} AND day = ${input.day}
            AND position >= ${input.position} AND id <> ${id ?? ''}
        `.affectedCount().build();
        await tx.execute(shift);
        if (id) await activities.where({ id, projectId }).update(input);
        else await activities.create({ ...input, projectId });
      } else if (id) {
        await activities.where({ id, projectId }).delete();
      }
      if (id || input) {
        await tx.execute(db.raw.sql`
          WITH ordered AS (
            SELECT id, (row_number() OVER (PARTITION BY day ORDER BY position, id) - 1)::int AS position
            FROM public."tripProjectActivity" WHERE "projectId" = ${projectId}
          )
          UPDATE public."tripProjectActivity" activity SET position = ordered.position
          FROM ordered WHERE activity.id = ordered.id AND activity.position <> ordered.position
        `.affectedCount().build());
      }
      const rows = await activities.where({ projectId }).all();
      return rows.sort((a, b) => a.day - b.day || a.position - b.position || a.id.localeCompare(b.id))
        .map(({ projectId: _project, ...activity }) => activity);
    });
  }
}
