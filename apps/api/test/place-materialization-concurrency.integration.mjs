import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

// Requires a target qualified as isolated in lot 5. No DB/application imports
// occur before both opt-ins. Provider details are local fixtures, never HTTP.
test('materialization reconciles provider and Wikidata uniqueness races after rollback', {
  skip: process.env.RUN_PLACE_MATERIALIZATION_CONCURRENCY !== 'true' ||
    process.env.TRIPDEX_TEST_DATABASE_ISOLATED !== 'true',
  timeout: 60_000,
}, async t => {
  await import('reflect-metadata');
  const { db } = await import('../dist/prisma/db.js');
  const { PlaceMaterializationRepository } = await import('../dist/places/place-materialization.repository.js');
  const { PlacesService } = await import('../dist/places/places.service.js');
  const { ConflictException } = await import('@nestjs/common');
  const suffix = randomUUID();
  const names = [0, 1].map(index => `materialization-concurrency-${suffix}-${index}`);
  const externalIds = names.flatMap(name => [`${name}-winner`, `${name}-loser`]);
  const qids = names.map(() => `Q${BigInt('0x' + randomUUID().replaceAll('-', '')).toString()}`);

  function barrier() {
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    return { promise, release };
  }
  const outcome = promise => promise.then(value => ({ value }), error => ({ error }));
  const reached = (signal, pending) => Promise.race([signal.promise, pending.then(result => {
    throw result.error ?? new Error('Transaction finished before reaching its barrier');
  })]);

  async function rows(context, query) {
    const result = [];
    for await (const row of context.query(query)) result.push(row);
    return result;
  }

  async function waitForLock(pid, blocker) {
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      // Autocommit observer, separate from the two contending transactions.
      const [row] = await rows(db.runtime(), db.raw.sql`
        SELECT ${blocker}::int = ANY(pg_blocking_pids(${pid}::int)) AS blocked, pg_backend_pid() AS observer
      `.returnsRow({ blocked: 'pg/bool@1', observer: 'pg/int4@1' }).build());
      assert.equal(new Set([pid, blocker, row.observer]).size, 3);
      if (row.blocked) return row.observer;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('Expected the losing identity insert to wait for the winner');
  }

  function service(country, name, qid, afterInsert, started = () => {}) {
    const repository = new PlaceMaterializationRepository({ client: {
      orm: db.orm,
      transaction: operation => db.transaction(async tx => {
        await tx.execute(db.raw.sql`SET TRANSACTION ISOLATION LEVEL READ COMMITTED`.affectedCount().build());
        await tx.execute(db.raw.sql`SET LOCAL lock_timeout = '10s'`.affectedCount().build());
        await tx.execute(db.raw.sql`SET LOCAL statement_timeout = '15s'`.affectedCount().build());
        const [backend] = await rows(tx, db.raw.sql`SELECT pg_backend_pid() AS pid,
          current_setting('transaction_isolation') AS isolation, current_database()::text AS database,
          current_user::text AS role, session_user::text AS login`
          .returnsRow({ pid: 'pg/int4@1', isolation: 'pg/text@1', database: 'pg/text@1', role: 'pg/text@1', login: 'pg/text@1' }).build());
        assert.equal(backend.isolation, 'read committed');
        assert.equal(backend.database, 'tripdex_fresh');
        assert.equal(backend.role, 'td2_owner');
        assert.equal(backend.login, 'td2_migrator');
        started(backend.pid);
        return operation({ orm: { public: {
          Place: tx.orm.public.Place,
          PlaceProviderMapping: {
            where: filter => tx.orm.public.PlaceProviderMapping.where(filter),
            create: async input => {
              const mapping = await tx.orm.public.PlaceProviderMapping.create(input);
              await afterInsert(input);
              return mapping;
            },
          },
        } } });
      }),
    } });
    return new PlacesService({}, { details: async () => ({ name, countryIso2: country.iso2,
      latitude: 41.4, longitude: 2.1, wikidataQid: qid }) }, repository, {});
  }

  try {
    const country = await db.orm.public.Country.select('id', 'iso2').first();
    assert.ok(country, 'The qualified isolated fixture database needs a canonical country');
    for (const [index, sameProvider] of [true, false].entries()) {
      await t.test(sameProvider ? 'same Geoapify identity returns one canonical Place' :
        'different Geoapify identities sharing a QID return 409 without a merge', async scenario => {
        const inserted = barrier(), commitWinner = barrier(), loserPid = barrier();
        const winnerId = externalIds[index * 2];
        const loserId = sameProvider ? winnerId : externalIds[index * 2 + 1];
        const qid = qids[index];
        const name = names[index];
        let winnerPid;
        const winningService = service(country, name, qid, async mapping => {
          if (mapping.provider === (sameProvider ? 'geoapify' : 'wikidata')) {
            inserted.release();
            await commitWinner.promise;
          }
        }, pid => { winnerPid = pid; });
        const winning = outcome(winningService.materialize({ provider: 'geoapify', externalId: winnerId, expectedCountryId: country.id }));
        let losing;
        try {
          await reached(inserted, winning);
          const losingService = service(country, name, qid, async () => {}, pid => loserPid.release(pid));
          losing = outcome(losingService.materialize({ provider: 'geoapify', externalId: loserId, expectedCountryId: country.id }));
          const loser = await reached(loserPid, losing);
          const observer = await waitForLock(loser, winnerPid);
          scenario.diagnostic(`READ COMMITTED: loser pid=${loser} blocked by winner pid=${winnerPid}; observer pid=${observer}`);
        } finally {
          commitWinner.release();
          await Promise.all([winning, losing]);
        }
        const winner = await winning, loser = await losing;
        assert.equal(winner.error, undefined);
        if (sameProvider) assert.deepEqual(loser.value, winner.value);
        else {
          assert.ok(loser.error instanceof ConflictException);
          assert.equal(loser.error.getStatus(), 409);
          assert.equal(await db.orm.public.PlaceProviderMapping.where({ provider: 'geoapify', externalId: loserId }).first(), null);
        }
        const places = await db.orm.public.Place.where({ name }).select('id', 'cityId').all();
        assert.deepEqual(places, [{ id: winner.value.placeId, cityId: null }]);
        const mapping = await db.orm.public.PlaceProviderMapping.where({ provider: 'wikidata', externalId: qid }).first();
        assert.equal(mapping.placeId, winner.value.placeId);
      });
    }
  } finally {
    try {
      await db.transaction(async tx => {
        for (const externalId of externalIds)
          await tx.execute(db.raw.sql`DELETE FROM public."placeProviderMapping" WHERE provider='geoapify' AND "externalId"=${externalId}`
            .affectedCount().build());
        for (const externalId of qids)
          await tx.execute(db.raw.sql`DELETE FROM public."placeProviderMapping" WHERE provider='wikidata' AND "externalId"=${externalId}`
            .affectedCount().build());
        for (const name of names)
          await tx.execute(db.raw.sql`DELETE FROM public.place WHERE name=${name}`.affectedCount().build());
      });
    } finally { await db.close(); }
  }
});
