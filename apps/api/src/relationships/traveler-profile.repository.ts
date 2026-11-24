import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import { profileAudience } from '../privacy/profile-access.js';
import { anonymousTripScope } from '../privacy/social-visibility.js';
import { utcToday } from '../trips/travel-date.js';
import { isBlocked } from './pair-authorization.js';

type TTransaction = Parameters<
  Parameters<DatabaseService['client']['transaction']>[0]
>[0];

@Injectable()
export class TravelerProfileRepository {
  constructor(private readonly database: DatabaseService) {}
  read(username: string, viewer: string | undefined, offset: number) {
    const db = this.database.client;
    return db.transaction(async (tx) => {
      const { owner, self, relationship, scope, secondVisibility } =
        await this.context(tx, username, viewer);
      const plan = db.raw
        .sql`SELECT id,title,
          to_char("startDate" AT TIME ZONE 'UTC','YYYY-MM-DD') AS "startDate",
          to_char("endDate" AT TIME ZONE 'UTC','YYYY-MM-DD') AS "endDate","coverStoragePath" FROM public.trip
        WHERE "userId"=${owner.id} AND (${self} OR ("startDate"<${scope.before} AND
        visibility IN (${scope.tripVisibility}, ${secondVisibility})))
        ORDER BY trip."startDate" DESC,id LIMIT 13 OFFSET ${offset}`
        .returnsRow({
          id: 'pg/text@1',
          title: 'pg/text@1',
          startDate: 'pg/text@1',
          endDate: { codecId: 'pg/text@1', nullable: true },
          coverStoragePath: { codecId: 'pg/text@1', nullable: true },
        })
        .build();
      const trips = [];
      for await (const row of tx.query(plan)) trips.push(row);
      return { owner, relationship, trips };
    });
  }

  private async context(
    tx: TTransaction,
    username: string,
    viewer: string | undefined,
  ) {
    const db = this.database.client;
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
    return {
      owner,
      self,
      relationship,
      scope,
      secondVisibility:
        audience === 'friend' ? 'friends' : scope.tripVisibility,
    };
  }

  compare(username: string, viewer: string) {
    const db = this.database.client;
    return db.transaction(async (tx) => {
      const { owner, self, scope, secondVisibility } = await this.context(
        tx,
        username,
        viewer,
      );
      if (self) throw new BadRequestException('Choisissez un autre voyageur.');
      const plan = db.raw.sql`WITH eligible AS (
        SELECT id, "userId" = ${viewer} AS mine FROM public.trip
        WHERE "startDate" < ${scope.before} AND ("userId" = ${viewer} OR
          ("userId" = ${owner.id} AND visibility IN (${scope.tripVisibility}, ${secondVisibility})))
      ), destinations AS (
        SELECT 'countries' AS kind, d.id, d.name, e.mine, NULL::text AS qid FROM eligible e
        JOIN public."tripCountry" l ON l."tripId"=e.id JOIN public.country d ON d.id=l."countryId"
        UNION ALL
        SELECT 'cities' AS kind, d.id, d.name, e.mine, d."wikidataId" AS qid FROM eligible e
        JOIN public."tripCity" l ON l."tripId"=e.id JOIN public.city d ON d.id=l."cityId"
        UNION ALL
        SELECT 'places' AS kind, d.id, d.name, e.mine,
          (SELECT min(m."externalId") FROM public."placeProviderMapping" m WHERE m."placeId"=d.id AND m.provider='wikidata' HAVING count(*)=1) AS qid FROM eligible e
        JOIN public."tripPlace" l ON l."tripId"=e.id JOIN public.place d ON d.id=l."placeId"
      ) SELECT kind,id,name,min(qid) AS qid,bool_or(mine) AS mine,bool_or(NOT mine) AS theirs
        FROM destinations GROUP BY kind,id,name ORDER BY name,id`
        .returnsRow({
          kind: 'pg/text@1',
          qid: { codecId:'pg/text@1', nullable:true },
          id: 'pg/text@1',
          name: 'pg/text@1',
          mine: 'pg/bool@1',
          theirs: 'pg/bool@1',
        })
        .build();
      const result = {
        countries: comparisonGroups(),
        cities: comparisonGroups(),
        places: comparisonGroups(),
      };
      const identities = new Map<string,string>();
      for await (const row of tx.query(plan)) {
        const kind = row.kind;
        if (kind !== 'countries' && kind !== 'cities' && kind !== 'places')
          throw new Error('Unknown destination category');
        const group =
          result[kind][
            row.mine && row.theirs ? 'common' : row.mine ? 'mine' : 'theirs'
          ];
        if (row.qid) identities.set(kind + ':' + row.id,row.qid);
        group.items.push({ id: row.id, name: row.name });
        group.count = group.items.length;
      }
      const members = db.raw.sql`
        SELECT c.slug,c.name,m."placeId"
        FROM public.collection c JOIN public."collectionMember" m ON m."collectionId"=c.id
        ORDER BY c.slug,m.position
      `.returnsRow({slug:'pg/text@1',name:'pg/text@1',placeId:'pg/text@1'}).build();
      const mine = new Set([...result.places.common.items, ...result.places.mine.items].map(p => p.id));
      const theirs = new Set([...result.places.common.items, ...result.places.theirs.items].map(p => p.id));
      const collections = new Map<string, {name:string; slug:string; total:number; mine:number; theirs:number}>();
      for await (const member of tx.query(members)) {
        const collection = collections.get(member.slug) ?? {name:member.name,slug:member.slug,total:0,mine:0,theirs:0};
        collection.total++;
        if (mine.has(member.placeId)) collection.mine++;
        if (theirs.has(member.placeId)) collection.theirs++;
        collections.set(member.slug, collection);
      }
      return { result: { ...result, collections: [...collections.values()] }, identities };
    });
  }
}

function comparisonGroups() {
  const group = () => ({
    items: [] as { id: string; name: string }[],
    count: 0,
  });
  return { common: group(), mine: group(), theirs: group() };
}
