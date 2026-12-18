#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/6c5f4b3bd814e8fff291b9d56373e7d2911a37d711e566ba98fc996dc7af8a12/contract';
import endContract from '../../snapshots/6c5f4b3bd814e8fff291b9d56373e7d2911a37d711e566ba98fc996dc7af8a12/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/722bff79f2123e7fee0f60dabf2b090ce083097993441dd90ce4433e47a3191b/contract';
import startContract from '../../snapshots/722bff79f2123e7fee0f60dabf2b090ce083097993441dd90ce4433e47a3191b/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'userCityPreference',
        columns: [
          col('cityId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('favorite', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('wantToGo', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
        ],
        constraints: [
          primaryKey(['userId', 'cityId']),
          checkExpression('user_city_preference_enabled_2a53d294', 'favorite OR "wantToGo"'),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'userCountryPreference',
        columns: [
          col('countryId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('favorite', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('wantToGo', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
        ],
        constraints: [
          primaryKey(['userId', 'countryId']),
          checkExpression('user_country_preference_enabled_2a53d294', 'favorite OR "wantToGo"'),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'userPlacePreference',
        columns: [
          col('favorite', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('placeId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('wantToGo', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
        ],
        constraints: [
          primaryKey(['userId', 'placeId']),
          checkExpression('user_place_preference_enabled_2a53d294', 'favorite OR "wantToGo"'),
        ],
      }),
      this.createIndex({
        schema: 'public',
        table: 'userCityPreference',
        index: 'userCityPreference_cityId_idx_1ab1b247',
        columns: ['cityId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'userCityPreference',
        index: 'userCityPreference_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'userCountryPreference',
        index: 'userCountryPreference_countryId_idx_27b43b27',
        columns: ['countryId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'userCountryPreference',
        index: 'userCountryPreference_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'userPlacePreference',
        index: 'userPlacePreference_placeId_idx_918e92e1',
        columns: ['placeId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'userPlacePreference',
        index: 'userPlacePreference_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'userCityPreference',
        foreignKey: {
          name: 'userCityPreference_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'userCityPreference',
        foreignKey: {
          name: 'userCityPreference_cityId_fkey',
          columns: ['cityId'],
          references: { schema: 'public', table: 'city', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'userCountryPreference',
        foreignKey: {
          name: 'userCountryPreference_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'userCountryPreference',
        foreignKey: {
          name: 'userCountryPreference_countryId_fkey',
          columns: ['countryId'],
          references: { schema: 'public', table: 'country', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'userPlacePreference',
        foreignKey: {
          name: 'userPlacePreference_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'userPlacePreference',
        foreignKey: {
          name: 'userPlacePreference_placeId_fkey',
          columns: ['placeId'],
          references: { schema: 'public', table: 'place', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
