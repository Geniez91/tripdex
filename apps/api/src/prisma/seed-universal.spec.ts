import { expect, it, jest } from '@jest/globals';

it('rejects a reviewed Wikidata identity owned by a different Place without changing history', async () => {
  const expectedPlaceId = 'e7968c3d-1116-43c8-a139-d37a93cd0c88';
  const otherPlaceId = 'another-canonical-place';
  const places = [{ id: expectedPlaceId }, { id: otherPlaceId }];
  const mappings = [{ provider: 'wikidata', externalId: 'Q1880820', placeId: otherPlaceId }, { provider: 'wikidata', externalId: 'Q181185', placeId: otherPlaceId }];
  const tripPlaces = [{ tripId: 'historical-trip', placeId: expectedPlaceId }];
  const snapshot = structuredClone({ places, mappings, tripPlaces });
  const createPlace = jest.fn();
  const createMapping = jest.fn();
  const createMember = jest.fn();
  const updateMapping = jest.fn();
  const deletePlace = jest.fn();
  const changeTripPlace = jest.fn();
  const findMapping = jest.fn(({ provider, externalId }: { provider: string; externalId: string }) => ({
    select: () => ({
      first: async () => mappings.find((row) => row.provider === provider && row.externalId === externalId),
    }),
  }));
  const tx = { orm: { public: {
    Collection: { upsert: async () => ({ id: 'universal' }) },
    Country: { where: () => ({ select: () => ({ first: async () => ({ id: 'us' }) }) }) },
    Place: { create: createPlace, delete: deletePlace, where: () => ({
      select: () => ({ first: async () => ({ id: otherPlaceId, countryId: 'us', latitude: 0, longitude: 0 }) }),
    }) },
    PlaceProviderMapping: { where: findMapping, create: createMapping, update: updateMapping },
    TripPlace: { update: changeTripPlace },
    CollectionMember: { create: createMember },
  } } };
  jest.unstable_mockModule('../src/prisma/db.ts', () => ({
    db: { transaction: (apply: (transaction: typeof tx) => Promise<void>) => apply(tx) },
  }));
  const { seedUniversal } = await import('./seed-universal.js');

  await expect(seedUniversal()).rejects.toThrow(
    'Conflicting Wikidata identity for Universal park: Universal Studios Florida',
  );
  expect(findMapping).toHaveBeenCalledWith({ provider: 'wikidata', externalId: 'Q1880820' });
  for (const write of [createPlace, deletePlace, createMapping, updateMapping, changeTripPlace, createMember]) {
    expect(write).not.toHaveBeenCalled();
  }
  const { seedCollection } = await import('./seed-collection.js');
  const { default: disney } = await import('./data/disney-parks.json', { with: { type: 'json' } });
  await expect(seedCollection(disney)).rejects.toThrow(
    'Conflicting coordinates for curated park: Disneyland Park (Anaheim)',
  );
  for (const write of [createPlace, createMapping, createMember]) expect(write).not.toHaveBeenCalled();
  expect({ places, mappings, tripPlaces }).toEqual(snapshot);
});
