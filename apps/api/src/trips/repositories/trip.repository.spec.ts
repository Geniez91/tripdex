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
});
