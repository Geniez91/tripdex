#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/113c1695fbf73cd02f5690ef45a8b58fbcafb32b3443df38af7a1bf3f89e8b46/contract';
import endContract from '../../snapshots/113c1695fbf73cd02f5690ef45a8b58fbcafb32b3443df38af7a1bf3f89e8b46/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/6c5f4b3bd814e8fff291b9d56373e7d2911a37d711e566ba98fc996dc7af8a12/contract';
import startContract from '../../snapshots/6c5f4b3bd814e8fff291b9d56373e7d2911a37d711e566ba98fc996dc7af8a12/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.enableRowLevelSecurity({ schema: 'public', table: 'userCityPreference' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'userCountryPreference' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'userPlacePreference' }),
      rawSql({
        id: 'revoke_preference_client_grants',
        label: 'Revoke direct access to personal preferences',
        operationClass: 'additive',
        target: { id: 'postgres', details: { schema: 'public', objectType: 'table', name: 'userCityPreference' } },
        precheck: [],
        execute: [{
          description: 'Revoke all table privileges from public and Supabase client roles',
          sql: 'REVOKE ALL PRIVILEGES ON TABLE public."userCityPreference", public."userCountryPreference", public."userPlacePreference" FROM PUBLIC, anon, authenticated',
          params: [],
        }],
        postcheck: [],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
