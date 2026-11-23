import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import { nextUtcDayStart } from '../trips/travel-date.js';
import { achievementDefinitions } from '../achievements/achievement-definitions.js';

@Injectable()
export class ActivityRepository {
  constructor(private readonly database: DatabaseService) {}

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
      SELECT 'ACHIEVEMENT_UNLOCKED',code,code,"observedAt" FROM public."achievementObservation"
      WHERE "userId"=${owner} AND "observedAt" IS NOT NULL AND code IN (SELECT jsonb_array_elements_text(${JSON.stringify(unlocked)}::jsonb))
      UNION ALL
      SELECT 'COLLECTION_COMPLETED',"collectionId" || ':' || version,name || ' · ' || jsonb_array_length("memberIds"::jsonb) || ' lieux',"observedAt"
      FROM public."collectionMilestone" m WHERE "userId"=${owner} AND "observedAt" IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(m."memberIds"::jsonb) required(id)
          WHERE NOT EXISTS (SELECT 1 FROM public."tripPlace" p JOIN public.trip t ON t.id=p."tripId"
            WHERE p."placeId"=required.id AND t."userId"=m."userId" AND t."startDate"<${nextUtcDayStart(today)}))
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

  async friends(
    viewer: string,
    today: string,
    offset: number,
    tripId: string | null = null,
  ) {
    const db = this.database.client;
    const plan = db.raw
      .sql`SELECT t.id,t.title,t."startDate" AS date,t."endDate",u.username,t."userId",t."coverStoragePath"
      FROM public.relationship r JOIN public."user" u ON u.id = CASE WHEN r."firstUserId"=${viewer} THEN r."secondUserId" ELSE r."firstUserId" END
      JOIN public.trip t ON t."userId"=u.id
      WHERE ${viewer} IN (r."firstUserId",r."secondUserId") AND r.status='ACCEPTED'
        AND u."profileVisibility" IN ('FRIENDS','PUBLIC') AND t.visibility IN ('friends','public')
        AND t."startDate"<${nextUtcDayStart(today)}
        AND NOT EXISTS (SELECT 1 FROM public."userBlock" b WHERE (b."blockerId",b."blockedId") IN ((u.id,${viewer}),(${viewer},u.id)))
        AND (${tripId === null} OR t.id=${tripId ?? ''})
      ORDER BY t."startDate" DESC,t.id LIMIT 13 OFFSET ${offset}`
      .returnsRow({
        id: 'pg/text@1',
        title: 'pg/text@1',
        date: 'pg/timestamptz-string@1',
        endDate: { codecId: 'pg/timestamptz-string@1', nullable: true },
        username: 'pg/text@1',
        userId: 'pg/text@1',
        coverStoragePath: { codecId: 'pg/text@1', nullable: true },
      })
      .build();
    const rows = [];
    for await (const row of db.runtime().query(plan)) rows.push(row);
    return rows;
  }
}
