import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import { profileAudience } from '../privacy/profile-access.js';
import { anonymousTripScope } from '../privacy/social-visibility.js';
import { utcToday } from '../trips/travel-date.js';
import { isBlocked } from './pair-authorization.js';

@Injectable()
export class TravelerProfileRepository {
  constructor(private readonly database: DatabaseService) {}
  read(username: string, viewer: string | undefined, offset: number) {
    const db = this.database.client;
    return db.transaction(async (tx) => {
      await tx.execute(
        db.raw.sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`
          .affectedCount()
          .build(),
      );
      const owner = await tx.orm.public.User.where({
        username: username.toLowerCase(),
      })
        .select('id', 'username', 'profileVisibility')
        .first();
      if (!owner) throw new NotFoundException('Profil indisponible.');
      const self = viewer === owner.id;
      const pair =
        viewer && !self
          ? await tx.orm.public.Relationship.where({
              firstUserId: viewer < owner.id ? viewer : owner.id,
              secondUserId: viewer < owner.id ? owner.id : viewer,
            }).first()
          : null;
      const blocked =
        viewer && !self ? await isBlocked(tx, viewer, owner.id) : false;
      const audience = profileAudience(
        owner.profileVisibility,
        self,
        pair?.status === 'ACCEPTED',
        blocked,
      );
      if (!audience) throw new NotFoundException('Profil indisponible.');
      const relationship = !viewer
        ? null
        : self
          ? 'owner'
          : !pair
            ? 'none'
            : pair.status === 'ACCEPTED'
              ? 'friends'
              : pair.requesterId === viewer
                ? 'outgoing'
                : 'incoming';
      const scope = anonymousTripScope(utcToday());
      const plan = db.raw
        .sql`SELECT id,title,"startDate","endDate","coverStoragePath" FROM public.trip
        WHERE "userId"=${owner.id} AND (${self} OR ("startDate"<${scope.before} AND
        (visibility=${scope.tripVisibility} OR (${audience === 'friend'} AND visibility='friends'))))
        ORDER BY "startDate" DESC,id LIMIT 13 OFFSET ${offset}`
        .returnsRow({
          id: 'pg/text@1',
          title: 'pg/text@1',
          startDate: 'pg/timestamptz-string@1',
          endDate: { codecId: 'pg/timestamptz-string@1', nullable: true },
          coverStoragePath: { codecId: 'pg/text@1', nullable: true },
        })
        .build();
      const trips = [];
      for await (const row of tx.query(plan)) trips.push(row);
      return { owner, relationship, trips };
    });
  }
}
