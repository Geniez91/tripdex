import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { db } from '../dist/prisma/db.js';
import { TripsService } from '../dist/trips/trips.service.js';
import { TripRepository } from '../dist/trips/repositories/trip.repository.js';
import { WikimediaPhotoResolver } from '../dist/places/wikimedia-photo.resolver.js';

const rollback = new Error('Rollback Place integration fixtures');

async function geography() {
  const spain = await db.orm.public.Country.where({ iso3: 'ESP' }).first();
  const japan = await db.orm.public.Country.where({ iso3: 'JPN' }).first();
  const iceland = await db.orm.public.Country.where({ iso3: 'ISL' }).first();
  assert.ok(spain && japan && iceland, 'Run npm run db:seed first');
  const barcelona = await db.orm.public.City.where({ countryId: spain.id, slug: 'barcelona' }).first();
  const tokyo = await db.orm.public.City.where({ countryId: japan.id, slug: 'tokyo' }).first();
  assert.ok(barcelona && tokyo, 'Expected seeded Barcelona and Tokyo');
  return { spain, iceland, barcelona, tokyo };
}

test('Place and TripPlace preserve explicit travel facts and geographic integrity', async () => {
  try {
    const { spain, iceland, barcelona, tokyo } = await geography();
    await assert.rejects(db.transaction((tx) => tx.orm.public.Place.create({ name: 'Missing country', latitude: 0, longitude: 0 })));
    await assert.rejects(db.transaction((tx) => tx.orm.public.Place.create({ countryId: spain.id, cityId: tokyo.id, name: 'Invalid cross-country Place', latitude: 41.4, longitude: 2.1 })));
    await assert.rejects(db.transaction(async (tx) => {
      const firstPlace = await tx.orm.public.Place.create({ countryId: spain.id, cityId: barcelona.id, name: 'First mapping Place', latitude: 41.4, longitude: 2.1 });
      const secondPlace = await tx.orm.public.Place.create({ countryId: iceland.id, cityId: null, name: 'Second mapping Place', latitude: 64.3271, longitude: -20.1199 });
      await tx.orm.public.PlaceProviderMapping.create({ provider: 'geoapify', externalId: 'geoapify-sagrada', placeId: firstPlace.id });
      await tx.orm.public.PlaceProviderMapping.create({ provider: 'second-test-provider', externalId: 'second-provider-sagrada', placeId: firstPlace.id });
      const firstPlaceMappings = await tx.orm.public.PlaceProviderMapping.where({ placeId: firstPlace.id }).all();
      assert.equal(firstPlaceMappings.length, 2);
      return tx.orm.public.PlaceProviderMapping.create({ provider: 'geoapify', externalId: 'geoapify-sagrada', placeId: secondPlace.id });
    }));
    await assert.rejects(db.transaction(async (tx) => {
      const place = await tx.orm.public.Place.create({ countryId: spain.id, cityId: barcelona.id, name: 'Duplicate TripPlace Place', latitude: 41.4036, longitude: 2.1744 });
      const userId = randomUUID();
      await tx.orm.public.User.create({ id: userId, email: `${userId}@tripdex.invalid`, username: userId });
      const trip = await tx.orm.public.Trip.create({ userId, title: 'Duplicate TripPlace Trip', startDate: '2026-04-01T00:00:00.000Z', visibility: 'private' });
      await tx.orm.public.TripPlace.create({ tripId: trip.id, placeId: place.id });
      return tx.orm.public.TripPlace.create({ tripId: trip.id, placeId: place.id });
    }));
    await assert.rejects(db.transaction(async (tx) => {
      const ruralPlace = await tx.orm.public.Place.create({ countryId: iceland.id, cityId: null, name: 'Rural waterfall', latitude: 64.3271, longitude: -20.1199 });
      assert.equal(ruralPlace.cityId, null);
      const sagrada = await tx.orm.public.Place.create({ countryId: spain.id, cityId: barcelona.id, name: 'Sagrada Familia', latitude: 41.4036, longitude: 2.1744 });
      const userId = randomUUID();
      await tx.orm.public.User.create({ id: userId, email: `${userId}@tripdex.invalid`, username: userId });
      const database = {
        client: { orm: tx.orm, raw: db.raw, transaction: (fn) => fn(tx) },
      };
      const service = new TripsService(new TripRepository(database), { readUrl: async () => null }, new WikimediaPhotoResolver());
      const trip = await service.create(userId, { title: 'Spain Place journal', startDate: '2026-04-01T00:00:00.000Z', endDate: null, countryIds: [spain.id], cityIds: [], placeIds: [sagrada.id], rating: null, review: null, visibility: 'private' });
      assert.deepEqual(trip.cities, []);
      assert.deepEqual(trip.places, [{ id: sagrada.id, countryId: spain.id, cityId: barcelona.id, name: 'Sagrada Familia', latitude: 41.4036, longitude: 2.1744 }]);
      assert.equal((await tx.orm.public.TripCity.where({ tripId: trip.id }).all()).length, 0);
      assert.equal((await tx.orm.public.TripPlace.where({ tripId: trip.id }).all()).length, 1);
      assert.deepEqual((await service.detail(userId, trip.id)).places, trip.places);
      throw rollback;
    }), (error) => error === rollback);
  } finally {
    await db.close();
  }
});
