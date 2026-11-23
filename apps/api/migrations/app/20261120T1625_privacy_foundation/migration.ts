#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/113c1695fbf73cd02f5690ef45a8b58fbcafb32b3443df38af7a1bf3f89e8b46/contract';
import startContract from '../../snapshots/113c1695fbf73cd02f5690ef45a8b58fbcafb32b3443df38af7a1bf3f89e8b46/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/bce6c24eeff84086f36a92a5c5e0c21d29cf9a5c61adcff3ff1b7b242d9d3ffb/contract';
import endContract from '../../snapshots/bce6c24eeff84086f36a92a5c5e0c21d29cf9a5c61adcff3ff1b7b242d9d3ffb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'user',
        column: col('profileVisibility', 'text', {
          notNull: true,
          default: lit('PRIVATE'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'user',
        constraint: 'user_profileVisibility_check_1abe19dd',
        expression: "\"profileVisibility\" IN ('PRIVATE', 'FRIENDS', 'PUBLIC')",
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'photoContestSubmission' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'photoContestVote' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'trip' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'tripCity' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'tripCountry' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'tripPlace' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'user' }),
      rawSql({
        id: 'revoke_personal_client_grants',
        label: 'Require backend access for personal travel and contest records',
        operationClass: 'additive',
        target: { id: 'postgres', details: { schema: 'public', objectType: 'table', name: 'user' } },
        precheck: [],
        execute: [{
          description: 'Revoke direct access from Supabase client roles',
          sql: 'REVOKE ALL PRIVILEGES ON TABLE public."user", public.trip, public."tripCountry", public."tripCity", public."tripPlace", public."photoContestSubmission", public."photoContestVote" FROM PUBLIC, anon, authenticated',
          params: [],
        }],
        postcheck: [],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
