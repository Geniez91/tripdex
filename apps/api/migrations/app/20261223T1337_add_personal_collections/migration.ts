#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/06ee514e7095b417c0eba03cfb94e5d61772f328cc84b6b03d27117db7fe61f2/contract';
import startContract from '../../snapshots/06ee514e7095b417c0eba03cfb94e5d61772f328cc84b6b03d27117db7fe61f2/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/7bcae93e2fadd1b1a49b4162a9f9bd398cc45a041747c28519e97b0e8135ab83/contract';
import endContract from '../../snapshots/7bcae93e2fadd1b1a49b4162a9f9bd398cc45a041747c28519e97b0e8135ab83/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'personalCollection',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'personalCollectionMember',
        columns: [
          col('collectionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('placeId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['collectionId', 'placeId'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'personalCollection',
        index: 'personalCollection_userId_createdAt_id_idx_786b3fe4',
        columns: ['userId', 'createdAt', 'id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'personalCollection',
        index: 'personalCollection_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'personalCollectionMember',
        index: 'personalCollectionMember_collectionId_idx_b344fc1a',
        columns: ['collectionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'personalCollectionMember',
        index: 'personalCollectionMember_placeId_idx_918e92e1',
        columns: ['placeId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'personalCollection',
        foreignKey: {
          name: 'personalCollection_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'personalCollectionMember',
        foreignKey: {
          name: 'personalCollectionMember_collectionId_fkey',
          columns: ['collectionId'],
          references: { schema: 'public', table: 'personalCollection', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'personalCollectionMember',
        foreignKey: {
          name: 'personalCollectionMember_placeId_fkey',
          columns: ['placeId'],
          references: { schema: 'public', table: 'place', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'personalCollection' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'personalCollectionMember' }),
      rawSql({
        id: 'protect_personal_collections',
        label: 'Revoke direct client access to personal collections',
        operationClass: 'additive',
        target: { id: 'postgres', details: { schema: 'public', objectType: 'table', name: 'personalCollection' } },
        precheck: [],
        postcheck: [],
        execute: [{
          description: 'Revoke direct client access to collections and members',
          params: [],
          sql: 'REVOKE ALL ON public."personalCollection", public."personalCollectionMember" FROM PUBLIC, anon, authenticated',
        }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
