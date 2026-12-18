#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/722bff79f2123e7fee0f60dabf2b090ce083097993441dd90ce4433e47a3191b/contract';
import endContract from '../../snapshots/722bff79f2123e7fee0f60dabf2b090ce083097993441dd90ce4433e47a3191b/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/8389cf35be3192cdf30ed265fcd787ee6cd50584d8b09fe913536ede89cb9f65/contract';
import startContract from '../../snapshots/8389cf35be3192cdf30ed265fcd787ee6cd50584d8b09fe913536ede89cb9f65/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'collection',
        columns: [
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('inclusionRule', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'collectionMember',
        columns: [
          col('collectionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('placeId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['collectionId', 'placeId'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'collection',
        constraint: 'collection_slug_key',
        columns: ['slug'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'collectionMember',
        constraint: 'collectionMember_collectionId_position_key',
        columns: ['collectionId', 'position'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'collectionMember',
        index: 'collectionMember_collectionId_idx_b344fc1a',
        columns: ['collectionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'collectionMember',
        index: 'collectionMember_placeId_idx_918e92e1',
        columns: ['placeId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'collectionMember',
        foreignKey: {
          name: 'collectionMember_collectionId_fkey',
          columns: ['collectionId'],
          references: { schema: 'public', table: 'collection', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'collectionMember',
        foreignKey: {
          name: 'collectionMember_placeId_fkey',
          columns: ['placeId'],
          references: { schema: 'public', table: 'place', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
