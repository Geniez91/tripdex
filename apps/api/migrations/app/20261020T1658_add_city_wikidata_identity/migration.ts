#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/18790acf8b492746e4692c438a1d5230ea36153f2c4183a4416b633252aea77f/contract';
import startContract from '../../snapshots/18790acf8b492746e4692c438a1d5230ea36153f2c4183a4416b633252aea77f/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/8389cf35be3192cdf30ed265fcd787ee6cd50584d8b09fe913536ede89cb9f65/contract';
import endContract from '../../snapshots/8389cf35be3192cdf30ed265fcd787ee6cd50584d8b09fe913536ede89cb9f65/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'city',
        column: col('wikidataId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'city',
        constraint: 'city_wikidata_id_format_b0648086',
        expression: '"wikidataId" IS NULL OR "wikidataId" ~ \'^Q[0-9]+$\'',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
