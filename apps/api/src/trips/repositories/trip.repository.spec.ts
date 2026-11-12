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

describe('TripRepository adding a visited City', () => {
  it('scopes the write to an owned Trip and one of its Countries and tolerates retries', async () => {
    const city = { id: 'city-a', countryId: 'country-a' };
    const links = new Set<string>();
    const execute = jest.fn(async (values: unknown[]) => { links.add(values.join('/')); });
    const select = <T>(row: T | null) => ({ select: () => ({ first: async () => row }) });
    const tx = {
      execute,
      orm: { public: {
        Trip: { where: ({ id, userId }: { id: string; userId: string }) =>
          select(id === 'trip-a' && userId === 'owner' ? { id } : null) },
        City: { where: ({ id }: { id: string }) =>
          select(id === city.id ? city : id === 'city-b' ? { id, countryId: 'country-b' } : null) },
        TripCountry: { where: ({ tripId, countryId }: { tripId: string; countryId: string }) =>
          select(tripId === 'trip-a' && countryId === 'country-a' ? { countryId } : null) },
      } },
    };
    const sql = (strings: TemplateStringsArray, ...values: unknown[]) => {
      expect(strings.join('')).toContain('ON CONFLICT ("tripId", "cityId") DO NOTHING');
      return { affectedCount: () => ({ build: () => values }) };
    };
    const module = await Test.createTestingModule({
      providers: [TripRepository, {
        provide: DatabaseService,
        useValue: { client: { raw: { sql }, transaction: (operation: (context: typeof tx) => unknown) => operation(tx) } },
      }],
    }).compile();
    const repository = module.get(TripRepository);
    try {
      await expect(repository.addCity('other', 'trip-a', city.id)).resolves.toBe('trip-not-found');
      await expect(repository.addCity('owner', 'trip-a', 'unknown')).resolves.toBe('city-not-found');
      await expect(repository.addCity('owner', 'trip-a', 'city-b')).resolves.toBe('outside-trip');
      expect(execute).not.toHaveBeenCalled();

      const results = await Promise.all([
        repository.addCity('owner', 'trip-a', city.id),
        repository.addCity('owner', 'trip-a', city.id),
      ]);
      expect(results).toEqual([city, city]);
      expect([...links]).toEqual(['trip-a/city-a']);
    } finally {
      await module.close();
    }
  });
});
