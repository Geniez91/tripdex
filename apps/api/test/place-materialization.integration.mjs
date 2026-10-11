import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { db } from '../dist/prisma/db.js';
import { PlaceMaterializationConflictError } from '../dist/places/place-materialization-conflict.error.js';
import { PlaceMaterializationRepository } from '../dist/places/place-materialization.repository.js';

after(() => db.close());

async function removeFixture(provider, externalIds, placeIds) {
  await db.transaction(async (tx) => {
    for (const externalId of externalIds) {
      const removeMapping = db.raw.sql`
        DELETE FROM public."placeProviderMapping"
        WHERE provider = ${provider} AND "externalId" = ${externalId}
        RETURNING "placeId"
      `.returnsRow({ placeId: 'pg/text@1' }).build();
      for await (const row of tx.query(removeMapping)) { void row; }
    }

    for (const placeId of placeIds) {
      const removePlace = db.raw.sql`
        DELETE FROM public.place
        WHERE id = ${placeId}
        RETURNING id
      `.returnsRow({ id: 'pg/text@1' }).build();
      for await (const row of tx.query(removePlace)) { void row; }
    }
  });
}

test('Place materialization persists null City and rolls back a losing real mapping-PK conflict', async () => {
  const country = await db.orm.public.Country.where({ iso2: 'ES' }).select('id').first();
  assert.ok(country, 'Run npm run db:seed first');

  const provider = 'geoapify';
  const suffix = randomUUID();
  const createdExternalId = `materialization-created-${suffix}`;
  const winnerExternalId = `materialization-race-${suffix}`;
  const createdName = `materialization-created-${suffix}`;
  const loserName = `materialization-loser-${suffix}`;
  const winnerName = `materialization-winner-${suffix}`;
  const repository = new PlaceMaterializationRepository({ client: db });
  let createdPlaceId;
  let winnerPlaceId;

  try {
    const created = await repository.createWithMapping({
      provider,
      externalId: createdExternalId,
      countryId: country.id,
      name: createdName,
      latitude: 41.4,
      longitude: 2.1,
    });
    createdPlaceId = created.placeId;
    const persisted = await db.orm.public.Place.where({ id: created.placeId })
      .select('id', 'cityId')
      .first();
    assert.deepEqual(persisted, { id: created.placeId, cityId: null });

    const winner = await db.orm.public.Place.create({
      countryId: country.id,
      cityId: null,
      name: winnerName,
      latitude: 41.5,
      longitude: 2.2,
    });
    winnerPlaceId = winner.id;
    await db.orm.public.PlaceProviderMapping.create({
      provider,
      externalId: winnerExternalId,
      placeId: winner.id,
    });

    const conflictRepository = new PlaceMaterializationRepository({
      client: {
        transaction: (operation) => db.transaction(async (tx) => {
          let initialMappingCheck = true;
          return operation({
            orm: {
              public: {
                Place: tx.orm.public.Place,
                PlaceProviderMapping: {
                  where: (filter) => {
                    if (initialMappingCheck) {
                      initialMappingCheck = false;
                      return { select: () => ({ first: async () => null }) };
                    }
                    return tx.orm.public.PlaceProviderMapping.where(filter);
                  },
                  create: (input) => tx.orm.public.PlaceProviderMapping.create(input),
                },
              },
            },
          });
        }),
      },
    });

    await assert.rejects(
      conflictRepository.createWithMapping({
        provider,
        externalId: winnerExternalId,
        countryId: country.id,
        name: loserName,
        latitude: 41.6,
        longitude: 2.3,
      }),
      (error) => error instanceof PlaceMaterializationConflictError,
    );

    const winnerMapping = await db.orm.public.PlaceProviderMapping.where({
      provider,
      externalId: winnerExternalId,
    }).first();
    assert.equal(winnerMapping?.placeId, winner.id);
    assert.equal(await db.orm.public.Place.where({ name: loserName }).first(), null);
  } finally {
    await removeFixture(provider, [createdExternalId, winnerExternalId], [createdPlaceId, winnerPlaceId].filter(Boolean));
  }
});
