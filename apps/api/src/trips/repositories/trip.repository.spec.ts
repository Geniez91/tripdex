import { jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import { DatabaseService } from '../../prisma/database.service.js';
import { TripRepository } from './trip.repository.js';

describe('TripRepository visited cities', () => {
  it('uses one owner-and-country scoped TripCity aggregate without visibility, residence, or TripCountry inference', async () => {
    const query = jest.fn(async function* () {
      yield { cityId: 'city-tokyo', visitCount: 2 };
    });
    const values: unknown[] = [];
    const sql = (strings: TemplateStringsArray, ...parameters: unknown[]) => {
      values.push(...parameters);
      const statement = strings.join('');
      expect(statement).toContain('COUNT(DISTINCT trip.id)');
      expect(statement).toContain('public."tripCity"');
      expect(statement).toContain('trip."userId"');
      expect(statement).toContain('city."countryId"');
      expect(statement).toContain('city."wikidataId"');
      expect(statement).toContain('GROUP BY city."id"');
      expect(statement).not.toContain('trip.visibility');
      expect(statement).not.toContain('"tripCountry"');
      expect(statement).not.toContain('residence');
      return { returnsRow: () => ({ build: () => 'visited-cities' }) };
    };
    const module = await Test.createTestingModule({
      providers: [
        TripRepository,
        {
          provide: DatabaseService,
          useValue: { client: { raw: { sql }, runtime: () => ({ query }) } },
        },
      ],
    }).compile();
    const repository = module.get(TripRepository);

    await expect(repository.findVisitedCities('owner', 'country-jp')).resolves.toEqual([
      { cityId: 'city-tokyo', visitCount: 2 },
    ]);
    expect(values).toEqual(['owner', 'country-jp']);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('uses composite-key conflict suppression for add and targets only one TripPlace for remove', async () => {
    const statements: Array<{ text: string; values: unknown[] }> = [];
    const execute = jest.fn().mockResolvedValue(undefined);
    const sql = (strings: TemplateStringsArray, ...values: unknown[]) => {
      const statement = { text: strings.join(' ? '), values };
      statements.push(statement);
      return { affectedCount: () => ({ build: () => statement }) };
    };
    const module = await Test.createTestingModule({
      providers: [
        TripRepository,
        {
          provide: DatabaseService,
          useValue: {
            client: {
              raw: { sql },
              transaction: (operation: (tx: { execute: typeof execute }) => Promise<void>) =>
                operation({ execute }),
            },
          },
        },
      ],
    }).compile();
    const repository = module.get(TripRepository);

    await repository.addPlace('trip-a', 'place-a');
    await repository.removePlace('trip-a', 'place-a');

    expect(execute).toHaveBeenCalledTimes(2);
    expect(statements[0]).toMatchObject({ values: ['trip-a', 'place-a'] });
    expect(statements[0]?.text).toContain('ON CONFLICT ("tripId", "placeId") DO NOTHING');
    expect(statements[1]).toMatchObject({ values: ['trip-a', 'place-a'] });
    expect(statements[1]?.text).toContain('DELETE FROM "tripPlace"');
    await module.close();
  });
});
