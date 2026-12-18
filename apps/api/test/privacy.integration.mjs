import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';
import { db } from '../dist/prisma/db.js';
import { CommunityActivityRepository } from '../dist/community/repositories/community-activity.repository.js';
import { CommunityCountryExplorerRepository } from '../dist/community/repositories/community-country-explorer.repository.js';
import { CommunityActivityService } from '../dist/community/community-activity.service.js';
import { CommunityCountryExplorerService } from '../dist/community/community-country-explorer.service.js';
import { PhotoContestRepository } from '../dist/community/photo-contests/photo-contest.repository.js';
import { PhotoContestService } from '../dist/community/photo-contests/photo-contest.service.js';
import { TripRepository } from '../dist/trips/repositories/trip.repository.js';

const today = '2045-05-20';

test('client roles cannot read personal tables; profile migration defaults existing and new rows to PRIVATE', async () => {
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await sql.connect();
  try {
    const tables = ['relationship', 'userBlock', 'user', 'trip', 'tripCountry', 'tripCity', 'tripPlace', 'photoContestSubmission', 'photoContestVote', 'userCountryPreference', 'userCityPreference', 'userPlacePreference'];
    for (const table of tables) {
      const relation = 'public."' + table + '"';
      const { rows: [state] } = await sql.query('SELECT relrowsecurity AS rls FROM pg_class WHERE oid=$1::regclass', [relation]);
      assert.equal(state.rls, true, table);
      for (const role of ['anon', 'authenticated']) {
        await sql.query('BEGIN');
        try {
          await sql.query('SET LOCAL ROLE ' + role);
          await assert.rejects(sql.query('SELECT * FROM ' + relation + ' LIMIT 0'), { code: '42501' }, role + ' denied ' + table);
        } finally { await sql.query('ROLLBACK'); }
      }
    }
    await sql.query('BEGIN');
    try {
      // Apply the actual emitted column/constraint operations to pre-existing rows.
      await sql.query('CREATE TEMP TABLE privacy_migration_user (id text, "publicTrip" boolean)');
      await sql.query("INSERT INTO privacy_migration_user VALUES ('existing',true)");
      const ops = JSON.parse(readFileSync(new URL('../migrations/app/20261120T1625_privacy_foundation/ops.json', import.meta.url)));
      for (const operation of ops.filter(op => op.id.startsWith('column.public.user.profileVisibility') || op.id.startsWith('checkConstraint.user.'))) {
        for (const step of operation.execute) await sql.query(step.sql.replaceAll('"public"."user"', 'pg_temp.privacy_migration_user'), step.params);
      }
      await sql.query("INSERT INTO privacy_migration_user (id) VALUES ('new')");
      const { rows } = await sql.query('SELECT "profileVisibility" FROM privacy_migration_user');
      assert.deepEqual(rows.map(row => row.profileVisibility), ['PRIVATE', 'PRIVATE']);
      for (const visibility of ['PRIVATE','FRIENDS','PUBLIC']) await sql.query('UPDATE privacy_migration_user SET "profileVisibility"=$1',[visibility]);
    } finally { await sql.query('ROLLBACK'); }
  } finally { await sql.end(); }
});

test('real public projections enforce profile, Trip and UTC privacy before signing; owner reads remain intact', async () => {
  const rollback = new Error('rollback privacy fixtures');
  try {
    await assert.rejects(db.transaction(async tx => {
      const database = { client: { orm: tx.orm, raw: db.raw, runtime: () => tx, transaction: fn => fn(tx) } };
      const feed = new CommunityActivityRepository(database);
      const countries = new CommunityCountryExplorerRepository(database);
      const owner = new TripRepository(database);
      const contests = new PhotoContestRepository(database);
      const countryId = randomUUID();
      await tx.orm.public.Country.create({ id: countryId, iso2: 'XQ', iso3: 'XQQ', name: 'Privacy fixture', slug: countryId, continentCode: 'EU' });
      const contest = await tx.orm.public.PhotoContest.create({ countryId, startsAt: '2045-05-01T00:00:00Z', endsAt: '2045-06-01T00:00:00Z' });
      const allowed = [];
      const subjects = [];
      for (const profileVisibility of ['PRIVATE','FRIENDS','PUBLIC']) {
        const user = await tx.orm.public.User.create({ email: randomUUID()+'@example.invalid', username: randomUUID(), ...(profileVisibility === 'PRIVATE' ? {} : { profileVisibility }) });
        assert.equal(user.profileVisibility, profileVisibility);
        for (const visibility of ['private','friends','public']) {
          for (const day of ['19','20','21']) {
            const trip = await tx.orm.public.Trip.create({ userId: user.id, title: 'Privacy matrix', visibility, startDate: '2045-05-'+day+'T00:00:00Z', createdAt: '2099-01-'+day+'T00:00:00Z', coverStoragePath: 'fixture' });
            await tx.orm.public.TripCountry.create({ tripId: trip.id, countryId, position: 0 });
            subjects.push({ trip, user });
            if (profileVisibility === 'PUBLIC' && visibility === 'public' && day !== '21') allowed.push(trip.id);
          }
        }
        // One captured entry per user, independent of whether it may now be shown.
        const trip = subjects.find(s => s.user.id === user.id && s.trip.visibility === 'public' && s.trip.startDate.startsWith('2045-05-20')).trip;
        await tx.orm.public.PhotoContestSubmission.create({ contestId: contest.id, userId: user.id, tripId: trip.id, coverStoragePath: 'fixture' });
      }
      const visible = (await feed.list(100, null, today)).filter(row => row.countryId === countryId);
      assert.deepEqual([...new Set(visible.map(row => row.tripId))].sort(), allowed.sort());
      const recent = await countries.detail('XQQ', today);
      assert.deepEqual([...new Set(recent.map(row => row.tripId))].sort(), allowed.sort());
      assert.equal(recent[0].travelers, 3, 'private factual travelers still contribute to anonymous aggregates');
      const signed = [];
      const covers = { readUrl: async (_user, tripId) => { signed.push(tripId); return 'https://example.invalid/cover'; } };
      const clock = { now: () => new Date(today+'T23:59:59Z') };
      const detail = await new PhotoContestService(contests, covers, clock).detail(contest.id);
      assert.equal(detail.submissions.length, 1);
      assert.ok(allowed.includes(detail.submissions[0].trip.id));
      assert.deepEqual(signed, [detail.submissions[0].trip.id]);
      signed.length = 0;
      await new CommunityActivityService(feed, covers, { opened: async () => [], currentOpen: async () => null }, {}, clock).list({limit:100,cursor:null});
      assert.deepEqual(signed.filter(id => subjects.some(s => s.trip.id === id)).sort(), allowed.sort());
      signed.length = 0;
      const countryService = new CommunityCountryExplorerService(countries, covers, { memories: async () => [] }, { today: () => today });
      // Country service clock uses its existing injected clock; validate signing through the public service.
      await countryService.detail('XQQ');
      assert.deepEqual(signed.sort(), allowed.sort());
      for (const { trip, user } of subjects) {
        assert.equal((await owner.findOwned(user.id, trip.id)).id, trip.id);
        assert.equal(await owner.findOwned(randomUUID(), trip.id), null);
        assert.ok((await owner.listByUser(user.id)).some(row => row.id === trip.id));
      }
      throw rollback;
    }), error => error === rollback);
  } finally { await db.close(); }
});
