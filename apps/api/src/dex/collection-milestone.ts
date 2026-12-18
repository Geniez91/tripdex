import type { DatabaseService } from '../prisma/database.service.js';
import { nextUtcDayStart } from '../trips/travel-date.js';

type TClient = DatabaseService['client'];

export function milestoneOwnerLock(db: TClient, userId: string) {
  return db.raw.sql`SELECT id FROM public."user" WHERE id=${userId} FOR NO KEY UPDATE`.returnsRow({id:'pg/text@1'}).build();
}

export function pruneInvalidMilestones(db: TClient, userId: string, today: string) {
  return db.raw.sql`DELETE FROM public."collectionMilestone" m WHERE m."userId"=${userId}
        AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(m."memberIds"::jsonb) old(id)
          WHERE NOT EXISTS (SELECT 1 FROM public."tripPlace" tp JOIN public.trip t ON t.id=tp."tripId"
            WHERE tp."placeId"=old.id AND t."userId"=m."userId" AND t."startDate"<${nextUtcDayStart(today)}))`.affectedCount().build();
}
