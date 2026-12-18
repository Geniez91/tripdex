import type { RawRowQuery } from '@prisma/orm-family-sql/relational-core';
import type { DatabaseService } from '../prisma/database.service.js';
import { nextUtcDayStart } from '../trips/travel-date.js';

export const friendTripColumns = {
  id: 'pg/text@1',
  title: 'pg/text@1',
  date: 'pg/timestamptz-string@1',
  endDate: { codecId: 'pg/timestamptz-string@1', nullable: true },
  username: 'pg/text@1',
  userId: 'pg/text@1',
  coverStoragePath: { codecId: 'pg/text@1', nullable: true },
} as const;

type TClient = DatabaseService['client'];

export function acceptedPeers(db: TClient, viewer: string): RawRowQuery {
  return db.raw.sql`
    SELECT u.id, u.username, u."profileVisibility" FROM public.relationship r
    JOIN public."user" u ON u.id = CASE WHEN r."firstUserId"=${viewer} THEN r."secondUserId" ELSE r."firstUserId" END
    WHERE ${viewer} IN (r."firstUserId",r."secondUserId") AND r.status='ACCEPTED'
      AND NOT EXISTS (SELECT 1 FROM public."userBlock" b
        WHERE (b."blockerId",b."blockedId") IN ((u.id,${viewer}),(${viewer},u.id)))
  `.returnsRow({
    id: 'pg/text@1',
    username: 'pg/text@1',
    profileVisibility: 'pg/text@1',
  });
}

export function visibleFriendTrips(
  db: TClient,
  viewer: string,
  today: string,
): RawRowQuery {
  return db.raw.sql`
    SELECT t.id,t.title,t."startDate" AS date,t."endDate",u.username,t."userId",t."coverStoragePath"
    FROM (${acceptedPeers(db, viewer)}) u JOIN public.trip t ON t."userId"=u.id
    WHERE u."profileVisibility" IN ('FRIENDS','PUBLIC') AND t.visibility IN ('friends','public')
      AND t."startDate"<${nextUtcDayStart(today)}
  `.returnsRow(friendTripColumns);
}
