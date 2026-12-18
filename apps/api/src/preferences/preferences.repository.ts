import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import { nextUtcDayStart, utcToday } from '../trips/travel-date.js';
import type { TPreferenceKind, TPreferenceMutation, TPreferencePatch, TPreferences, IPreferenceState } from './preferences.types.js';

type TPreferenceTransaction = Parameters<Parameters<DatabaseService['client']['transaction']>[0]>[0];

@Injectable()
export class PreferencesRepository {
  constructor(private readonly database: DatabaseService) {}

  patch(owner: string, kind: TPreferenceKind, entityId: string, patch: TPreferencePatch, today = utcToday()): Promise<TPreferenceMutation> {
    const before = nextUtcDayStart(today);
    const key = JSON.stringify(['tripdex.preferences', owner, kind, entityId]);
    const lock = this.database.client.raw.sql`
      SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))
    `.returnsRow({ locked: 'pg/int4@1' }).build();
    return this.database.client.transaction(async (tx) => {
      // Lock before reading, including when the preference row does not yet exist.
      for await (const row of tx.query(lock)) { void row; }
      switch (kind) {
        case 'countries': return this.patchCountry(tx, owner, entityId, patch, before);
        case 'cities': return this.patchCity(tx, owner, entityId, patch, before);
        case 'places': return this.patchPlace(tx, owner, entityId, patch, before);
      }
    });
  }

  async forOwner(owner: string): Promise<TPreferences> {
    const plan = this.database.client.raw.sql`
      SELECT 'countries' AS kind, c.id AS "entityId", c.name, c.slug AS "countrySlug",
             c.iso2 AS "countryIso2", NULL::text AS city, p.favorite, p."wantToGo"
      FROM public."userCountryPreference" p JOIN public.country c ON c.id = p."countryId"
      WHERE p."userId" = ${owner}
      UNION ALL
      SELECT 'cities', ct.id, ct.name, c.slug, c.iso2, ct.name, p.favorite, p."wantToGo"
      FROM public."userCityPreference" p JOIN public.city ct ON ct.id = p."cityId"
      JOIN public.country c ON c.id = ct."countryId" WHERE p."userId" = ${owner}
      UNION ALL
      SELECT 'places', pl.id, pl.name, c.slug, c.iso2, ct.name, p.favorite, p."wantToGo"
      FROM public."userPlacePreference" p JOIN public.place pl ON pl.id = p."placeId"
      JOIN public.country c ON c.id = pl."countryId"
      LEFT JOIN public.city ct ON ct.id = pl."cityId" WHERE p."userId" = ${owner}
      ORDER BY name, "entityId"
    `.returnsRow({
      kind: 'pg/text@1', entityId: 'pg/text@1', name: 'pg/text@1', countrySlug: 'pg/text@1',
      countryIso2: 'pg/text@1', city: { codecId: 'pg/text@1', nullable: true },
      favorite: 'pg/bool@1', wantToGo: 'pg/bool@1',
    }).build();
    const result: TPreferences = { countries: [], cities: [], places: [] };
    for await (const { kind, ...entry } of this.database.client.runtime().query(plan)) {
      if (kind === 'countries' || kind === 'cities' || kind === 'places') result[kind].push(entry);
    }
    return result;
  }

  private async hasRow(rows: AsyncIterable<object>): Promise<boolean> {
    for await (const row of rows) { void row; return true; }
    return false;
  }

  private merge(current: IPreferenceState | null, patch: TPreferencePatch): IPreferenceState {
    return {
      favorite: patch.favorite ?? current?.favorite ?? false,
      wantToGo: patch.wantToGo ?? current?.wantToGo ?? false,
    };
  }

  private async patchCountry(tx: TPreferenceTransaction, owner: string, entityId: string, patch: TPreferencePatch, before: string) {
    const { Country, UserCountryPreference } = tx.orm.public;
    if (!await Country.where({ id: entityId }).select('id').first()) return 'missing';
    const key = { userId: owner, countryId: entityId };
    const current = await UserCountryPreference.where(key).select('favorite', 'wantToGo').first();
    if (patch.favorite === true && !current?.favorite) {
      const proof = this.database.client.raw.sql`
        SELECT 1 AS found FROM public."tripCountry" r JOIN public.trip t ON t.id = r."tripId"
        WHERE r."countryId" = ${entityId} AND t."userId" = ${owner} AND t."startDate" < ${before}
        LIMIT 1
      `.returnsRow({ found: 'pg/int4@1' }).build();
      if (!await this.hasRow(tx.query(proof))) return 'visit-required';
    }
    const state = this.merge(current, patch);
    if (state.favorite || state.wantToGo) {
      await UserCountryPreference.upsert({ conflictOn: key, create: { ...key, ...state }, update: state });
    } else if (current) {
      const remove = this.database.client.raw.sql`
        DELETE FROM public."userCountryPreference" WHERE "userId" = ${owner} AND "countryId" = ${entityId}
      `.affectedCount().build();
      await tx.execute(remove);
    }
    return state;
  }

  private async patchCity(tx: TPreferenceTransaction, owner: string, entityId: string, patch: TPreferencePatch, before: string) {
    const { City, UserCityPreference } = tx.orm.public;
    if (!await City.where({ id: entityId }).select('id').first()) return 'missing';
    const key = { userId: owner, cityId: entityId };
    const current = await UserCityPreference.where(key).select('favorite', 'wantToGo').first();
    if (patch.favorite === true && !current?.favorite) {
      const proof = this.database.client.raw.sql`
        SELECT 1 AS found FROM public."tripCity" r JOIN public.trip t ON t.id = r."tripId"
        WHERE r."cityId" = ${entityId} AND t."userId" = ${owner} AND t."startDate" < ${before}
        LIMIT 1
      `.returnsRow({ found: 'pg/int4@1' }).build();
      if (!await this.hasRow(tx.query(proof))) return 'visit-required';
    }
    const state = this.merge(current, patch);
    if (state.favorite || state.wantToGo) {
      await UserCityPreference.upsert({ conflictOn: key, create: { ...key, ...state }, update: state });
    } else if (current) {
      const remove = this.database.client.raw.sql`
        DELETE FROM public."userCityPreference" WHERE "userId" = ${owner} AND "cityId" = ${entityId}
      `.affectedCount().build();
      await tx.execute(remove);
    }
    return state;
  }

  private async patchPlace(tx: TPreferenceTransaction, owner: string, entityId: string, patch: TPreferencePatch, before: string) {
    const { Place, UserPlacePreference } = tx.orm.public;
    if (!await Place.where({ id: entityId }).select('id').first()) return 'missing';
    const key = { userId: owner, placeId: entityId };
    const current = await UserPlacePreference.where(key).select('favorite', 'wantToGo').first();
    if (patch.favorite === true && !current?.favorite) {
      const proof = this.database.client.raw.sql`
        SELECT 1 AS found FROM public."tripPlace" r JOIN public.trip t ON t.id = r."tripId"
        WHERE r."placeId" = ${entityId} AND t."userId" = ${owner} AND t."startDate" < ${before}
        LIMIT 1
      `.returnsRow({ found: 'pg/int4@1' }).build();
      if (!await this.hasRow(tx.query(proof))) return 'visit-required';
    }
    const state = this.merge(current, patch);
    if (state.favorite || state.wantToGo) {
      await UserPlacePreference.upsert({ conflictOn: key, create: { ...key, ...state }, update: state });
    } else if (current) {
      const remove = this.database.client.raw.sql`
        DELETE FROM public."userPlacePreference" WHERE "userId" = ${owner} AND "placeId" = ${entityId}
      `.affectedCount().build();
      await tx.execute(remove);
    }
    return state;
  }

}
