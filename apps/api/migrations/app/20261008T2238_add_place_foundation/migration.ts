#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1273dac3f4a52ea218b71d2d1995c8b4e8d9ed6df2297b8252ec6e2413da52a9/contract';
import startContract from '../../snapshots/1273dac3f4a52ea218b71d2d1995c8b4e8d9ed6df2297b8252ec6e2413da52a9/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/18790acf8b492746e4692c438a1d5230ea36153f2c4183a4416b633252aea77f/contract';
import endContract from '../../snapshots/18790acf8b492746e4692c438a1d5230ea36153f2c4183a4416b633252aea77f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'place',
        columns: [
          col('cityId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('countryId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('latitude', 'float8', { notNull: true, codecRef: { codecId: 'pg/float8@1' } }),
          col('longitude', 'float8', { notNull: true, codecRef: { codecId: 'pg/float8@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'placeProviderMapping',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('externalId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('placeId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('provider', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['provider', 'externalId'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'tripPlace',
        columns: [
          col('placeId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('tripId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['tripId', 'placeId'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'city',
        constraint: 'city_id_countryId_key',
        columns: ['id', 'countryId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'place',
        index: 'place_cityId_countryId_idx_a1aec5d7',
        columns: ['cityId', 'countryId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'place',
        index: 'place_cityId_idx_1ab1b247',
        columns: ['cityId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'place',
        index: 'place_countryId_idx_27b43b27',
        columns: ['countryId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'placeProviderMapping',
        index: 'placeProviderMapping_placeId_idx_918e92e1',
        columns: ['placeId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tripPlace',
        index: 'tripPlace_placeId_idx_918e92e1',
        columns: ['placeId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tripPlace',
        index: 'tripPlace_tripId_idx_75da6d97',
        columns: ['tripId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'place',
        foreignKey: {
          name: 'place_countryId_fkey',
          columns: ['countryId'],
          references: { schema: 'public', table: 'country', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'place',
        foreignKey: {
          name: 'place_cityId_countryId_fkey',
          columns: ['cityId', 'countryId'],
          references: { schema: 'public', table: 'city', columns: ['id', 'countryId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'placeProviderMapping',
        foreignKey: {
          name: 'placeProviderMapping_placeId_fkey',
          columns: ['placeId'],
          references: { schema: 'public', table: 'place', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'tripPlace',
        foreignKey: {
          name: 'tripPlace_tripId_fkey',
          columns: ['tripId'],
          references: { schema: 'public', table: 'trip', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'tripPlace',
        foreignKey: {
          name: 'tripPlace_placeId_fkey',
          columns: ['placeId'],
          references: { schema: 'public', table: 'place', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
