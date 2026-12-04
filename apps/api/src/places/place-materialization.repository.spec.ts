import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { SqlQueryError } from '@prisma/orm-family-sql/errors';
import { DatabaseService } from '../prisma/database.service.js';
import { PlaceMaterializationRepository } from './place-materialization.repository.js';
import { PlaceIdentityConflictError } from './place-identity-conflict.error.js';
import { PlaceMaterializationConflictError } from './place-materialization-conflict.error.js';
import type { IPlaceMaterializationCreateInput } from './types/place-materialization.js';

describe('Place materialization conflict reconciliation', () => {
  const input: IPlaceMaterializationCreateInput = {
    provider: 'geoapify', externalId: 'submitted', countryId: 'es',
    name: 'Place', latitude: 41.4, longitude: 2.1, wikidataQid: 'Q48435',
  };

  async function setup(error: Error, mappings: ReadonlyMap<string, string>) {
    const events: string[] = [];
    const transaction = jest.fn<() => Promise<never>>().mockImplementation(async () => {
      events.push('rollback completed');
      throw error;
    });
    const module = await Test.createTestingModule({ providers: [
      PlaceMaterializationRepository,
      { provide: DatabaseService, useValue: { client: { transaction, orm: { public: {
        PlaceProviderMapping: { where: (filter: { provider: string; externalId: string }) => ({
          select: () => ({ first: async () => {
            const key = `${filter.provider}:${filter.externalId}`;
            events.push(key);
            const placeId = mappings.get(key);
            return placeId ? { placeId } : null;
          } }),
        }) },
        Place: { where: (filter: { id: string }) => ({ select: () => ({
          first: async () => ({ id: filter.id, countryId: 'es' }),
        }) }) },
      } } } } },
    ] }).compile();
    return { repository: module.get(PlaceMaterializationRepository), events, module };
  }

  it('classifies a committed QID winner after rollback using the Prisma 8 SQL error shape', async () => {
    const sql = new SqlQueryError('unique constraint', { sqlState: '23505', constraint: 'placeProviderMapping_pkey' });
    const h = await setup(new Error('wrapped query failure', { cause: sql }), new Map([['wikidata:Q48435', 'other-place']]));
    try {
      await expect(h.repository.createWithMapping(input)).rejects.toBeInstanceOf(PlaceIdentityConflictError);
      expect(h.events).toEqual(['rollback completed', 'geoapify:submitted', 'wikidata:Q48435']);
    } finally { await h.module.close(); }
  });

  it('gives the submitted Geoapify winner priority without merging a different QID Place', async () => {
    const sql = new SqlQueryError('unique constraint', { sqlState: '23505', constraint: 'placeProviderMapping_pkey' });
    const h = await setup(sql, new Map([['geoapify:submitted', 'same-provider-winner'], ['wikidata:Q48435', 'other-place']]));
    try {
      await expect(h.repository.createWithMapping(input)).rejects.toBeInstanceOf(PlaceMaterializationConflictError);
      expect(h.events).toEqual(['rollback completed', 'geoapify:submitted']);
    } finally { await h.module.close(); }
  });

  it('keeps an unresolved known constraint collision as an error', async () => {
    const sql = new SqlQueryError('unique constraint', { sqlState: '23505', constraint: 'placeProviderMapping_pkey' });
    const h = await setup(sql, new Map());
    try {
      await expect(h.repository.createWithMapping(input)).rejects.toBeInstanceOf(PlaceMaterializationConflictError);
      expect(h.events).toEqual(['rollback completed', 'geoapify:submitted', 'wikidata:Q48435']);
    } finally { await h.module.close(); }
  });

  it.each([
    new SqlQueryError('unrelated unique', { sqlState: '23505', constraint: 'place_pkey' }),
    new SqlQueryError('foreign key', { sqlState: '23503', constraint: 'placeProviderMapping_pkey' }),
    Object.assign(new Error('legacy Prisma failure'), { code: 'P2002' }),
  ])('propagates unrelated or unrecognized database errors unchanged: $message', async error => {
    const h = await setup(error, new Map([['wikidata:Q48435', 'other-place']]));
    try {
      await expect(h.repository.createWithMapping(input)).rejects.toBe(error);
      expect(h.events).toEqual(['rollback completed']);
    } finally { await h.module.close(); }
  });
});
