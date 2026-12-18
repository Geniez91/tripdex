#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/a64a4992105bbbe301079b9ed15f6fcba5a879b0ea5a11fb07acde45de2c3054/contract';
import endContract from '../../snapshots/a64a4992105bbbe301079b9ed15f6fcba5a879b0ea5a11fb07acde45de2c3054/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/bce6c24eeff84086f36a92a5c5e0c21d29cf9a5c61adcff3ff1b7b242d9d3ffb/contract';
import startContract from '../../snapshots/bce6c24eeff84086f36a92a5c5e0c21d29cf9a5c61adcff3ff1b7b242d9d3ffb/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  rawSql,
  checkExpression,
  col,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'trip',
        constraint: 'trip_visibility_check_b9e4faaa',
      }),
      this.createTable({
        schema: 'public',
        table: 'relationship',
        columns: [
          col('firstUserId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('requesterId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('secondUserId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['firstUserId', 'secondUserId']),
          checkExpression('relationship_order_03b121be', '"firstUserId" < "secondUserId"'),
          checkExpression(
            'relationship_participant_f6c2c9b3',
            '"requesterId" IN ("firstUserId", "secondUserId")',
          ),
          checkExpression('relationship_state_02257746', "status IN ('PENDING', 'ACCEPTED')"),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'userBlock',
        columns: [
          col('blockedId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('blockerId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['blockerId', 'blockedId']),
          checkExpression('block_distinct_users_e7eef63a', '"blockerId" <> "blockedId"'),
        ],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'trip',
        constraint: 'trip_visibility_check_ab42b6c1',
        expression: "\"visibility\" IN ('friends', 'public', 'private')",
      }),
      this.createIndex({
        schema: 'public',
        table: 'relationship',
        index: 'relationship_firstUserId_idx_90524cce',
        columns: ['firstUserId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'relationship',
        index: 'relationship_secondUserId_idx_c5def0f1',
        columns: ['secondUserId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'userBlock',
        index: 'userBlock_blockedId_idx_e3047657',
        columns: ['blockedId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'userBlock',
        index: 'userBlock_blockerId_idx_a25bd35c',
        columns: ['blockerId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'relationship',
        foreignKey: {
          name: 'relationship_firstUserId_fkey',
          columns: ['firstUserId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'relationship',
        foreignKey: {
          name: 'relationship_secondUserId_fkey',
          columns: ['secondUserId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'userBlock',
        foreignKey: {
          name: 'userBlock_blockerId_fkey',
          columns: ['blockerId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'userBlock',
        foreignKey: {
          name: 'userBlock_blockedId_fkey',
          columns: ['blockedId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'relationship' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'userBlock' }),
      rawSql({
        id: 'revoke_social_client_grants', label: 'Require backend access for social relationships',
        operationClass: 'additive',
        target: { id: 'postgres', details: { schema: 'public', objectType: 'table', name: 'relationship' } },
        precheck: [], postcheck: [],
        execute: [{ description: 'Revoke direct client privileges', params: [],
          sql: 'REVOKE ALL PRIVILEGES ON TABLE public.relationship, public."userBlock" FROM PUBLIC, anon, authenticated' }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
