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

  async function backend(tx) {
    const [row] = await rows(tx, db.raw.sql`SELECT pg_backend_pid() AS pid,
      current_setting('transaction_isolation') AS isolation, current_database()::text AS database,
      current_user::text AS role, session_user::text AS login`
      .returnsRow({ pid: 'pg/int4@1', isolation: 'pg/text@1', database: 'pg/text@1', role: 'pg/text@1', login: 'pg/text@1' }).build());
    assert.equal(row.isolation, 'read committed');
    assert.equal(row.database, 'tripdex_fresh');
    assert.equal(row.role, 'td2_owner');
    assert.equal(row.login, 'td2_migrator');
    return row.pid;
  }

  function scopedDatabase(tx) {
    return { client: { raw: db.raw, orm: tx.orm, transaction: operation => operation(tx) } };
  }

  function service(beforeVote = async () => {}, afterVote = async () => {}) {
    class GatedRepository extends PhotoContestRepository {
      withContest(id, operation) {
        return transaction(tx => new PhotoContestRepository(scopedDatabase(tx)).withContest(id, context =>
          operation({ ...context, vote: async (...args) => {
            await beforeVote(tx);
            await context.vote(...args);
            await afterVote(tx);
          } })));
      }
    }
    return new PhotoContestService(new GatedRepository({ client: db }), {}, { now: () => now });
  }

  async function waitForLock(pid, blocker) {
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      // This observer uses an autocommit read, outside the two contending transactions.
      const [state] = await rows(db.runtime(), db.raw.sql`
        SELECT ${blocker}::int = ANY(pg_blocking_pids(${pid}::int)) AS blocked, pg_backend_pid() AS observer
      `.returnsRow({ blocked: 'pg/bool@1', observer: 'pg/int4@1' }).build());
      assert.equal(new Set([pid, blocker, state.observer]).size, 3);
      if (state.blocked) return state.observer;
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
      await t.test(`${name} commits after candidate selection: reject and preserve the previous vote`, async scenario => {
        await reset();
        const selected = barrier(), resume = barrier();
        const voting = service(async tx => { selected.release(await backend(tx)); await resume.promise; })
          .vote(contests[0], voter, candidates[0][0]);
        // Observe rejection immediately to avoid an unhandled promise while the writer runs.
        const result = voting.then(() => null, error => error);
        try {
          const voterPid = await reached(selected, result);
          await transaction(async tx => {
            const writerPid = await backend(tx);
            assert.notEqual(writerPid, voterPid);
            await revoke(tx);
            scenario.diagnostic(`READ COMMITTED: voter pid=${voterPid}, revoker pid=${writerPid}`);
          });
        } finally { resume.release(); await result; }
        assert.ok(await result instanceof BadRequestException);
        assert.equal((await persistedVote()).submissionId, candidates[0][1]);
      });

      await t.test(`vote holds authorization first: ${name} waits and preserves the historical vote`, async scenario => {
        await reset();
        const voted = barrier(), commitVote = barrier(), writerPid = barrier();
        const voting = service(undefined, async tx => { voted.release(await backend(tx)); await commitVote.promise; })
          .vote(contests[0], voter, candidates[0][0]);
        const voteResult = voting.then(() => null, error => error);
        let writing;
        try {
          const voterPid = await reached(voted, voteResult);
          writing = transaction(async tx => {
            writerPid.release(await backend(tx));
            await revoke(tx);
          }).then(() => null, error => error);
          const writer = await reached(writerPid, writing);
          const observer = await waitForLock(writer, voterPid);
          scenario.diagnostic(`READ COMMITTED: revoker pid=${writer} blocked by voter pid=${voterPid}; observer pid=${observer}`);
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

    await t.test('legitimate opposite pair votes in different contests finish without deadlock', async scenario => {
      await reset();
      const selected = [barrier(), barrier()], resume = barrier();
      const votes = [previousAuthor, author].map((id, index) => service(async tx => {
        selected[index].release(await backend(tx));
        await resume.promise;
      }).vote(contests[index], id, candidates[index][index]).then(() => null, error => error));
      try {
        const pids = await Promise.all(votes.map((vote, index) => reached(selected[index], vote)));
        assert.notEqual(...pids);
        scenario.diagnostic(`READ COMMITTED: opposite votes overlapped on pids ${pids.join(' and ')}`);
      } finally { resume.release(); await Promise.all(votes); }
      assert.deepEqual(await Promise.all(votes), [null, null]);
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
