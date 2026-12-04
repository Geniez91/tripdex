import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

// Lot 5 must qualify an isolated PostgreSQL target before enabling this test.
// No application/DB import occurs unless both explicit opt-in flags are present.
test('photo contest votes serialize with privacy revocation and pair blocks', {
  skip: process.env.RUN_PHOTO_CONTEST_CONCURRENCY !== 'true' ||
    process.env.TRIPDEX_TEST_DATABASE_ISOLATED !== 'true',
  timeout: 90_000,
}, async t => {
  await import('reflect-metadata');
  const { db } = await import('../dist/prisma/db.js');
  const { PhotoContestRepository } = await import('../dist/community/photo-contests/photo-contest.repository.js');
  const { PhotoContestService } = await import('../dist/community/photo-contests/photo-contest.service.js');
  const { RelationshipsRepository } = await import('../dist/relationships/relationships.repository.js');
  const { BadRequestException } = await import('@nestjs/common');
  const author = randomUUID(), voter = randomUUID(), previousAuthor = randomUUID();
  const users = [author, voter, previousAuthor];
  const contests = [randomUUID(), randomUUID()];
  const trips = [randomUUID(), randomUUID()];
  const candidates = contests.map(() => [randomUUID(), randomUUID()]);
  const now = new Date();

  function barrier() {
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    return { promise, release };
  }

  async function rows(context, query) {
    const result = [];
    for await (const row of context.query(query)) result.push(row);
    return result;
  }

  async function reached(signal, outcome) {
    return Promise.race([signal.promise, outcome.then(error => {
      throw error ?? new Error('Transaction finished before reaching its synchronization barrier');
    })]);
  }

  async function transaction(operation) {
    return db.transaction(async tx => {
      // Exercise the common READ COMMITTED case explicitly, without changing
      // the application or claiming knowledge of the configured server default.
      await tx.execute(db.raw.sql`SET TRANSACTION ISOLATION LEVEL READ COMMITTED`.affectedCount().build());
      await tx.execute(db.raw.sql`SET LOCAL lock_timeout = '10s'`.affectedCount().build());
      await tx.execute(db.raw.sql`SET LOCAL statement_timeout = '15s'`.affectedCount().build());
      return operation(tx);
    });
  }

  function scopedDatabase(tx) {
    return { client: { raw: db.raw, orm: tx.orm, transaction: operation => operation(tx) } };
  }

  function service(beforeVote = async () => {}, afterVote = async () => {}) {
    class GatedRepository extends PhotoContestRepository {
      withContest(id, operation) {
        return transaction(tx => new PhotoContestRepository(scopedDatabase(tx)).withContest(id, context =>
          operation({ ...context, vote: async (...args) => {
            await beforeVote();
            await context.vote(...args);
            await afterVote();
          } })));
      }
    }
    return new PhotoContestService(new GatedRepository({ client: db }), {}, { now: () => now });
  }

  async function waitForLock(pid) {
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      // This observer uses an autocommit read, outside the two contending transactions.
      const [state] = await rows(db.runtime(), db.raw.sql`
        SELECT cardinality(pg_blocking_pids(${pid}::int)) > 0 AS blocked
      `.returnsRow({ blocked: 'pg/bool@1' }).build());
      if (state.blocked) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('Expected a PostgreSQL lock wait before releasing the vote transaction');
  }

  async function persistedVote(contestId = contests[0], userId = voter) {
    return db.orm.public.PhotoContestVote.where({ contestId, userId }).first();
  }

  async function reset() {
    for (const id of users) await db.orm.public.User.where({ id }).update({ profileVisibility: 'PUBLIC' });
    await db.orm.public.Trip.where({ id: trips[0] }).update({ visibility: 'public' });
    await db.transaction(tx => tx.execute(db.raw.sql`
      DELETE FROM public."userBlock" WHERE "blockerId" IN (${author},${voter})
        AND "blockedId" IN (${author},${voter})
    `.affectedCount().build()));
    for (const [index, contestId] of contests.entries())
      await db.orm.public.PhotoContestVote.where({ contestId, userId: voter })
        .update({ submissionId: candidates[index][1] });
  }

  const revocations = [
    ['profile PRIVATE', tx => new RelationshipsRepository(scopedDatabase(tx)).setPrivacy(author, 'PRIVATE')],
    // Trip visibility has no application update endpoint today. Exercise its
    // row update directly to protect the same persisted authorization boundary.
    ['Trip private', tx => tx.orm.public.Trip.where({ id: trips[0] }).update({ visibility: 'private' })],
    ['voter blocks author', tx => new RelationshipsRepository(scopedDatabase(tx)).change(voter, author, 'block')],
    ['author blocks voter', tx => new RelationshipsRepository(scopedDatabase(tx)).change(author, voter, 'block')],
  ];

  try {
    const country = await db.orm.public.Country.select('id').first();
    assert.ok(country, 'The qualified isolated fixture database needs a canonical country');
    for (const id of users)
      await db.orm.public.User.create({ id, username: id, email: `${id}@example.invalid`, profileVisibility: 'PUBLIC' });
    for (const [index, userId] of [author, previousAuthor].entries()) {
      await db.orm.public.Trip.create({ id: trips[index], userId, title: 'Concurrency fixture',
        visibility: 'public', startDate: '2001-01-01T00:00:00.000Z' });
      await db.orm.public.TripCountry.create({ tripId: trips[index], countryId: country.id, position: 0 });
    }
    for (const [index, id] of contests.entries()) {
      await db.orm.public.PhotoContest.create({ id, countryId: country.id,
        startsAt: new Date(now.getTime() - 86_400_000).toISOString(),
        endsAt: new Date(now.getTime() + 86_400_000).toISOString() });
      for (const [position, userId] of [author, previousAuthor].entries())
        await db.orm.public.PhotoContestSubmission.create({ id: candidates[index][position], contestId: id,
          userId, tripId: trips[position], coverStoragePath: 'unused-concurrency-fixture' });
      await db.orm.public.PhotoContestVote.create({ contestId: id, userId: voter, submissionId: candidates[index][1] });
    }

    for (const [name, revoke] of revocations) {
      await t.test(`${name} commits after candidate selection: reject and preserve the previous vote`, async () => {
        await reset();
        const selected = barrier(), resume = barrier();
        const voting = service(async () => { selected.release(); await resume.promise; })
          .vote(contests[0], voter, candidates[0][0]);
        // Observe rejection immediately to avoid an unhandled promise while the writer runs.
        const result = voting.then(() => null, error => error);
        try {
          await reached(selected, result);
          await transaction(revoke);
        } finally { resume.release(); await result; }
        assert.ok(await result instanceof BadRequestException);
        assert.equal((await persistedVote()).submissionId, candidates[0][1]);
      });

      await t.test(`vote holds authorization first: ${name} waits and preserves the historical vote`, async () => {
        await reset();
        const voted = barrier(), commitVote = barrier(), writerPid = barrier();
        const voting = service(undefined, async () => { voted.release(); await commitVote.promise; })
          .vote(contests[0], voter, candidates[0][0]);
        const voteResult = voting.then(() => null, error => error);
        let writing;
        try {
          await reached(voted, voteResult);
          writing = transaction(async tx => {
            const [backend] = await rows(tx, db.raw.sql`SELECT pg_backend_pid() AS pid`
              .returnsRow({ pid: 'pg/int4@1' }).build());
            writerPid.release(backend.pid);
            await revoke(tx);
          }).then(() => null, error => error);
          await waitForLock(await reached(writerPid, writing));
        } finally {
          commitVote.release();
          await Promise.all([voteResult, writing]);
        }
        assert.equal(await voteResult, null);
        assert.equal(await writing, null);
        assert.equal((await persistedVote()).submissionId, candidates[0][0]);
        await assert.rejects(service().vote(contests[0], voter, candidates[0][0]), BadRequestException);
        assert.equal((await persistedVote()).submissionId, candidates[0][0]);
      });
    }

    await t.test('legitimate opposite pair votes in different contests finish without deadlock', async () => {
      await reset();
      await Promise.all([
        service().vote(contests[0], previousAuthor, candidates[0][0]),
        service().vote(contests[1], author, candidates[1][1]),
      ]);
      assert.equal((await persistedVote(contests[0], previousAuthor)).submissionId, candidates[0][0]);
      assert.equal((await persistedVote(contests[1], author)).submissionId, candidates[1][1]);
    });
  } finally {
    try {
      await transaction(async tx => {
        await tx.execute(db.raw.sql`DELETE FROM public."photoContestVote" WHERE "contestId" IN (${contests[0]},${contests[1]})`
          .affectedCount().build());
        await tx.execute(db.raw.sql`DELETE FROM public."photoContestSubmission" WHERE "contestId" IN (${contests[0]},${contests[1]})`
          .affectedCount().build());
        await tx.execute(db.raw.sql`DELETE FROM public."photoContest" WHERE id IN (${contests[0]},${contests[1]})`
          .affectedCount().build());
        await tx.execute(db.raw.sql`DELETE FROM public."tripCountry" WHERE "tripId" IN (${trips[0]},${trips[1]})`
          .affectedCount().build());
        await tx.execute(db.raw.sql`DELETE FROM public.trip WHERE id IN (${trips[0]},${trips[1]})`
          .affectedCount().build());
        for (const id of users) {
          await tx.execute(db.raw.sql`DELETE FROM public."userBlock" WHERE "blockerId"=${id} OR "blockedId"=${id}`
            .affectedCount().build());
          await tx.execute(db.raw.sql`DELETE FROM public.relationship WHERE "firstUserId"=${id} OR "secondUserId"=${id}`
            .affectedCount().build());
          await tx.execute(db.raw.sql`DELETE FROM public."user" WHERE id=${id}`.affectedCount().build());
        }
      });
    } finally { await db.close(); }
  }
});
