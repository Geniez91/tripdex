#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7bcae93e2fadd1b1a49b4162a9f9bd398cc45a041747c28519e97b0e8135ab83/contract';
import startContract from '../../snapshots/7bcae93e2fadd1b1a49b4162a9f9bd398cc45a041747c28519e97b0e8135ab83/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c3f65c5ba6e246eef49eea83293eac908491580f6c1e6a2f139572b4591fe0d5/contract';
import endContract from '../../snapshots/c3f65c5ba6e246eef49eea83293eac908491580f6c1e6a2f139572b4591fe0d5/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'tripProjectActivity',
        columns: [
          col('day', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('endTime', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('imageUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('location', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('placeId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('projectId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('startTime', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('timeZone', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tripProjectActivity',
        index: 'tripProjectActivity_placeId_idx_918e92e1',
        columns: ['placeId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tripProjectActivity',
        index: 'tripProjectActivity_projectId_day_position_idx_17c48427',
        columns: ['projectId', 'day', 'position'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tripProjectActivity',
        index: 'tripProjectActivity_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'tripProjectActivity',
        foreignKey: {
          name: 'tripProjectActivity_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'public', table: 'tripProject', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'tripProjectActivity',
        foreignKey: {
          name: 'tripProjectActivity_placeId_fkey',
          columns: ['placeId'],
          references: { schema: 'public', table: 'place', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'tripProjectActivity' }),
      rawSql({
        id: 'protect_trip_project_activities',
        label: 'Revoke direct client access to trip project activities',
        operationClass: 'additive',
        target: { id: 'postgres', details: { schema: 'public', objectType: 'table', name: 'tripProjectActivity' } },
        precheck: [],
        postcheck: [],
        execute: [{
          description: 'Revoke client privileges',
          params: [],
          sql: 'REVOKE ALL ON public."tripProjectActivity" FROM PUBLIC, anon, authenticated',
        }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
