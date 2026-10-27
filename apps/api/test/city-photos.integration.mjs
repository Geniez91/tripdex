import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { db } from '../dist/prisma/db.js';
import { DatabaseService } from '../dist/prisma/database.service.js';
import { TripRepository } from '../dist/trips/repositories/trip.repository.js';

test('visited city aggregate joins persisted canonical QIDs without changing owner TripCity facts', async (context) => {
  try {
    const scope = await Array.fromAsync(db.runtime().query(db.raw.sql`
      SELECT trip."userId", city."countryId"
      FROM public."tripCity" trip_city
      INNER JOIN public.trip trip ON trip.id = trip_city."tripId"
      INNER JOIN public.city city ON city.id = trip_city."cityId"
      LIMIT 1
    `.returnsRow({ userId: 'pg/text@1', countryId: 'pg/text@1' }).build()));
    if (!scope.length) {
      context.skip('No existing TripCity facts in this database; no travel data fabricated.');
      return;
    }
    const { userId, countryId } = scope[0];
    const repository = new TripRepository(new DatabaseService());
    const records = await repository.findVisitedCities(userId, countryId);
    const expected = await Array.fromAsync(db.runtime().query(db.raw.sql`
      SELECT trip_city."cityId", COUNT(DISTINCT trip.id) AS "visitCount"
      FROM public."tripCity" trip_city
      INNER JOIN public.trip trip ON trip.id = trip_city."tripId"
      INNER JOIN public.city city ON city.id = trip_city."cityId"
      WHERE trip."userId" = ${userId} AND city."countryId" = ${countryId}
      GROUP BY trip_city."cityId" ORDER BY trip_city."cityId"
    `.returnsRow({ cityId: 'pg/text@1', visitCount: 'pg/int8number@1' }).build()));
    assert.deepEqual(records.map(({ cityId, visitCount }) => ({ cityId, visitCount })), expected);
    const cities = await db.orm.public.City.where({ countryId })
      .select('id', 'countryId', 'name', 'slug', 'latitude', 'longitude', 'wikidataId').all();
    const canonical = new Map(cities.map((city) => [city.id, city]));
    for (const { cityId, visitCount: _visitCount, ...city } of records) {
      assert.deepEqual(city, canonical.get(cityId));
    }
    assert.deepEqual(await repository.findVisitedCities(randomUUID(), countryId), []);
  } finally {
    await db.close();
  }
});
