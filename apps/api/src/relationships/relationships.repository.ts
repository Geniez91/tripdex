import { lockPair, isBlocked } from './pair-authorization.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import { canReadSocialTrip } from '../privacy/social-visibility.js';
import type { TProfileVisibility } from '../privacy/social-visibility.types.js';
import { utcToday } from '../trips/travel-date.js';
import type { IConnections, TConnectionAction } from './relationships.types.js';

@Injectable()
export class RelationshipsRepository {
  constructor(private readonly database: DatabaseService) {}

  async search(viewer: string, prefix: string, after: string) {
    const db = this.database.client;
    // Usernames are normalized on provisioning. starts_with treats "_" literally.
    const plan = db.raw.sql`
      SELECT u.username, u."avatarUrl" FROM public."user" u
      WHERE u."profileVisibility" = 'PUBLIC' AND u.id <> ${viewer}
        AND starts_with(u.username, ${prefix}) AND u.username > ${after}
        AND NOT EXISTS (
          SELECT 1 FROM public."userBlock" b
          WHERE (b."blockerId", b."blockedId") IN ((${viewer}, u.id), (u.id, ${viewer}))
        )
      ORDER BY u.username LIMIT 11
    `.returnsRow({
      username: 'pg/text@1',
      avatarUrl: { codecId: 'pg/text@1', nullable: true },
    }).build();
    const rows = [];
    for await (const row of db.runtime().query(plan)) rows.push(row);
    const items = rows.slice(0, 10);
    return { items, nextAfter: rows.length > 10 ? items[9].username : null };
  }

  async list(owner: string): Promise<IConnections> {
    const db = this.database.client;
    const query = db.raw.sql`
      SELECT u.username, r.status, r."requesterId" FROM public.relationship r
      JOIN public."user" u ON u.id = CASE WHEN r."firstUserId" = ${owner} THEN r."secondUserId" ELSE r."firstUserId" END
      WHERE ${owner} IN (r."firstUserId",r."secondUserId") ORDER BY u.username
    `
      .returnsRow({
        username: 'pg/text@1',
        status: 'pg/text@1',
        requesterId: 'pg/text@1',
      })
      .build();
    const result: IConnections = { incoming: [], outgoing: [], friends: [] };
    for await (const row of db.runtime().query(query)) {
      const group =
        row.status === 'ACCEPTED'
          ? 'friends'
          : row.requesterId === owner
            ? 'outgoing'
            : 'incoming';
      result[group].push(row.username);
    }
    return result;
  }

  async blocks(owner: string) {
    const db = this.database.client;
    const plan = db.raw
      .sql`SELECT u.username FROM public."userBlock" b JOIN public."user" u ON u.id=b."blockedId"
      WHERE b."blockerId"=${owner} ORDER BY u.username`
      .returnsRow({ username: 'pg/text@1' })
      .build();
    const usernames: string[] = [];
    for await (const row of db.runtime().query(plan))
      usernames.push(row.username);
    return usernames;
  }

  async change(owner: string, username: string, action: TConnectionAction) {
    const db = this.database.client;
    await db.transaction(async (tx) => {
      const users = tx.orm.public.User;
      const peer = await users
        .where({ username: username.trim().toLowerCase() })
        .select('id')
        .first();
      if (!peer) throw new NotFoundException('Compte indisponible.');
      if (peer.id === owner)
        throw new BadRequestException('Choisissez un autre compte.');
      const [first, second] =
        owner < peer.id ? [owner, peer.id] : [peer.id, owner];
      // All writers acquire the same transaction-scoped lock, including when neither table has a row yet.
      await lockPair(db, tx, first, second);
      const remove = db.raw
        .sql`DELETE FROM public.relationship WHERE "firstUserId"=${first} AND "secondUserId"=${second}`
        .affectedCount()
        .build();
      if (action === 'unblock') {
        await tx.execute(
          db.raw
            .sql`DELETE FROM public."userBlock" WHERE "blockerId"=${owner} AND "blockedId"=${peer.id}`
            .affectedCount()
            .build(),
        );
        return;
      }
      if (action === 'block') {
        await tx.execute(
          db.raw
            .sql`INSERT INTO public."userBlock" ("blockerId","blockedId") VALUES (${owner},${peer.id}) ON CONFLICT DO NOTHING`
            .affectedCount()
            .build(),
        );
        await tx.execute(remove);
        return;
      }
      const blocked = await isBlocked(tx, owner, peer.id);
      if (blocked) throw new NotFoundException('Compte indisponible.');
      const pair = { firstUserId: first, secondUserId: second };
      const existing = await tx.orm.public.Relationship.where(pair).first();
      if (action === 'remove') {
        await tx.execute(remove);
      } else if (action === 'request') {
        if (existing) throw new ConflictException('Relation déjà existante.');
        await tx.orm.public.Relationship.create({
          ...pair,
          requesterId: owner,
          status: 'PENDING',
        });
      } else {
        if (!existing || existing.status !== 'PENDING')
          throw new ConflictException('Demande indisponible.');
        if (existing.requesterId === owner)
          throw new ForbiddenException('Action réservée au destinataire.');
        await tx.orm.public.Relationship.where(pair).update({
          status: 'ACCEPTED',
        });
      }
    });
  }

  // Resolve the subject and viewer context in one database snapshot; never accept relationship state from HTTP.
  async mayReadTrip(viewer: string, tripId: string, today = utcToday()) {
    const db = this.database.client;
    const plan = db.raw
      .sql`SELECT t."userId", t."startDate", t.visibility, u."profileVisibility",
      EXISTS (SELECT 1 FROM public."userBlock" b WHERE (b."blockerId",b."blockedId") IN ((${viewer},u.id),(u.id,${viewer}))) AS blocked,
      EXISTS (SELECT 1 FROM public.relationship r WHERE r."firstUserId"=LEAST(u.id,${viewer})
        AND r."secondUserId"=GREATEST(u.id,${viewer}) AND r.status='ACCEPTED') AS friends
      FROM public.trip t JOIN public."user" u ON u.id=t."userId" WHERE t.id=${tripId}`
      .returnsRow({
        userId: 'pg/text@1',
        startDate: 'pg/timestamptz-string@1',
        visibility: 'pg/text@1',
        profileVisibility: 'pg/text@1',
        blocked: 'pg/bool@1',
        friends: 'pg/bool@1',
      })
      .build();
    for await (const row of db.runtime().query(plan)) {
      if (
        row.visibility !== 'friends' &&
        row.visibility !== 'private' &&
        row.visibility !== 'public'
      )
        return false;
      if (
        row.profileVisibility !== 'FRIENDS' &&
        row.profileVisibility !== 'PRIVATE' &&
        row.profileVisibility !== 'PUBLIC'
      )
        return false;
      return canReadSocialTrip(
        {
          ownerId: row.userId,
          tripVisibility: row.visibility,
          profileVisibility: row.profileVisibility,
          startDate: row.startDate,
        },
        viewer,
        today,
        row.blocked ? 'BLOCKED' : row.friends ? 'ACCEPTED' : 'NONE',
      );
    }
    return false;
  }

  async privacy(owner: string) {
    return this.database.client.orm.public.User.where({ id: owner })
      .select('profileVisibility')
      .first();
  }
  async setPrivacy(owner: string, profileVisibility: TProfileVisibility) {
    await this.database.client.orm.public.User.where({ id: owner }).update({
      profileVisibility,
    });
  }
}
