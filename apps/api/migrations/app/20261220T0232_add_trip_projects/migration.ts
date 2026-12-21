#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/06ee514e7095b417c0eba03cfb94e5d61772f328cc84b6b03d27117db7fe61f2/contract';
import endContract from '../../snapshots/06ee514e7095b417c0eba03cfb94e5d61772f328cc84b6b03d27117db7fe61f2/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e66716fdb0c2095251d6b2fa4138f5d3e4ba0861e6ced00fefc85433dcc7ba6d/contract';
import startContract from '../../snapshots/e66716fdb0c2095251d6b2fa4138f5d3e4ba0861e6ced00fefc85433dcc7ba6d/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'tripProject',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('destinationLabel', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('plannedEndDate', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('plannedStartDate', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'tripProjectCountry',
        columns: [
          col('countryId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('projectId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['projectId', 'countryId'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tripProject',
        index: 'tripProject_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tripProject',
        index: 'tripProject_userId_updatedAt_id_idx_24e48dc2',
        columns: ['userId', 'updatedAt', 'id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tripProjectCountry',
        index: 'tripProjectCountry_countryId_idx_27b43b27',
        columns: ['countryId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tripProjectCountry',
        index: 'tripProjectCountry_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'tripProject',
        foreignKey: {
          name: 'tripProject_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'tripProjectCountry',
        foreignKey: {
          name: 'tripProjectCountry_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'public', table: 'tripProject', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'tripProjectCountry',
        foreignKey: {
          name: 'tripProjectCountry_countryId_fkey',
          columns: ['countryId'],
          references: { schema: 'public', table: 'country', columns: ['id'] },
        },
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'tripProject' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'tripProjectCountry' }),
      rawSql({
        id: 'protect_trip_projects',
        label: 'Revoke direct client access to trip projects',
        operationClass: 'additive',
        target: { id: 'postgres', details: { schema: 'public', objectType: 'table', name: 'tripProject' } },
        precheck: [],
        postcheck: [],
        execute: [{
          description: 'Revoke direct client access to project and country selection tables',
          params: [],
          sql: 'REVOKE ALL ON public."tripProject", public."tripProjectCountry" FROM PUBLIC, anon, authenticated',
        }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
