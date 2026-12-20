import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Test } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import request from 'supertest';
import { db } from '../dist/prisma/db.js';
import { DatabaseService } from '../dist/prisma/database.service.js';
import { PhotoContestController } from '../dist/community/photo-contests/photo-contest.controller.js';
import { PhotoContestService, PhotoContestClock } from '../dist/community/photo-contests/photo-contest.service.js';
import { PhotoContestRepository } from '../dist/community/photo-contests/photo-contest.repository.js';
import { ActivityRepository } from '../dist/activity/activity.repository.js';
import { NotebookController } from '../dist/activity/notebook.controller.js';
import { AchievementsService } from '../dist/achievements/achievements.service.js';
import { DexRepository } from '../dist/dex/dex.repository.js';
import { CommunityController, FeaturedContestController } from '../dist/community/community.controller.js';
import { CommunityCountryExplorerService } from '../dist/community/community-country-explorer.service.js';
import { CommunityService } from '../dist/community/community.service.js';
import { CommunityActivityService } from '../dist/community/community-activity.service.js';
import { CommunityActivityRepository } from '../dist/community/repositories/community-activity.repository.js';
import { TripCoversService } from '../dist/trips/trip-covers.service.js';
import { TripCoversRepository } from '../dist/trips/repositories/trip-covers.repository.js';
import { TripRepository } from '../dist/trips/repositories/trip.repository.js';
import { CoverStorageService } from '../dist/trips/cover-storage.service.js';
import { AuthGuard } from '../dist/auth/guards/auth.guard.js';
import { authenticatedUser } from '../dist/auth/auth-request.js';

test('Photo contests: real PostgreSQL and HTTP contracts (fixtures roll back)', async t => {
  const rollback = new Error('rollback photo contest fixtures');
  try {
    await assert.rejects(db.transaction(async tx => {
      const database = { client: { orm: tx.orm, raw: db.raw,
        runtime: () => ({ query: plan => tx.query(plan) }), transaction: operation => operation(tx) } };
      const users = [randomUUID(), randomUUID(), randomUUID()];
      for (const id of users) await tx.orm.public.User.create({ profileVisibility: 'PUBLIC', id, username: id, email: `${id}@tripdex.invalid` });
      const country = await tx.orm.public.Country.create({ iso2: 'XZ', iso3: 'XZQ', name: 'Contest fixture', slug: randomUUID(), continentCode: 'AS' });
      const otherCountry = await tx.orm.public.Country.create({ iso2: 'XY', iso3: 'XYQ', name: 'Other fixture', slug: randomUUID(), continentCode: 'AS' });
      let now = new Date('2042-01-04T00:00:00.000Z');
      const signedPaths = [];
      const cleanedPaths = [];
      const module = await Test.createTestingModule({
        controllers: [PhotoContestController, CommunityController, FeaturedContestController, NotebookController],
        providers: [ActivityRepository, { provide: AuthGuard, useValue: {} },
          { provide: AchievementsService, useValue: {} }, { provide: DexRepository, useValue: {} },
          PhotoContestService, PhotoContestRepository, CommunityActivityService, CommunityActivityRepository,
          TripCoversService, TripCoversRepository,
          { provide: DatabaseService, useValue: database },
          { provide: CommunityCountryExplorerService, useValue: {} },
          { provide: CommunityService, useValue: {} },
          { provide: PhotoContestClock, useValue: { now: () => now } },
          { provide: CoverStorageService, useValue: {
            signedUrl: async path => { signedPaths.push(path); return `https://photos.test/${path.split('/').at(-1)}?signature=test`; },
            upload: async () => {}, cleanup: async path => { cleanedPaths.push(path); return true; },
          } },
        ],
      }).overrideGuard(AuthGuard).useValue({ canActivate(context) {
        const req = context.switchToHttp().getRequest();
        const id = req.headers.authorization?.replace('Bearer ', '');
        if (!users.includes(id)) throw new UnauthorizedException();
        req[authenticatedUser] = { id, username: id };
        return true;
      } }).compile();
      const app = module.createNestApplication();
      await app.init();
      const http = request(app.getHttpServer());
      const service = module.get(PhotoContestService);
      const repository = module.get(PhotoContestRepository);
      const createTrip = async (userId, visibility, countryId = country.id, cover = true) => {
        const id = randomUUID();
        const trip = await tx.orm.public.Trip.create({ id, userId, visibility, title: `Souvenir ${id}`,
          startDate: '2001-12-01T00:00:00.000Z', createdAt: '2042-01-01T00:00:00.000Z',
          coverStoragePath: cover ? `users/${userId}/trips/${id}/cover/${randomUUID()}.png` : null });
        await tx.orm.public.TripCountry.create({ tripId: id, countryId, position: 0 });
        return trip;
      };
      const privateTrip = await createTrip(users[0], 'private');
      let own, other, contest, candidateA, candidateB;
      try {
        await t.test('PRIVATE-only country is ineligible; first PUBLIC enables eligibility without creating a contest', async () => {
          // Arrange
          assert.equal(await repository.eligibleCountry(country.id), false);
          // Act
          own = await createTrip(users[0], 'public');
          other = await createTrip(users[1], 'public');
          // Assert
          assert.equal(await repository.eligibleCountry(country.id), true);
          assert.equal((await tx.orm.public.PhotoContest.where({ countryId: country.id }).all()).length, 0);
        });
        await t.test('public read and no memory before a real winner', async () => {
          // Arrange
          contest = await service.create(country.id, '2042-01-01T00:00:00.000Z', '2042-01-08T00:00:00.000Z');
          // Act
          const response = await http.get(`/community/photo-contests/${contest.id}`).expect(200);
          // Assert
          assert.equal(response.body.status, 'OPEN');
          assert.equal(response.body.submissions.length, 0);
          const memory = await http.get(`/community/countries/${country.iso3}/memory`).expect(200);
          assert.ok(!memory.body || Object.keys(memory.body).length === 0);
          assert.equal((await service.memories(country.iso3)).length, 0);
          await http.post('/community/photo-contests').send({ countryId: country.id }).expect(404);
          await http.post(`/community/photo-contests/${contest.id}/close`).expect(404);
        });
        await t.test('submission and vote require authentication', async () => {
          // Arrange
          const path = `/community/photo-contests/${contest.id}`;
          // Act / Assert
          await http.post(`${path}/submissions`).send({ tripId: own.id }).expect(401);
          await http.put(`${path}/vote`).send({ submissionId: 'none' }).expect(401);
          await http.get(`${path}/participation`).expect(401);
        });
        await t.test('rejects PRIVATE, other owner, wrong country, missing cover and arbitrary URL', async () => {
          // Arrange
          const wrongCountry = await createTrip(users[0], 'public', otherCountry.id);
          const noCover = await createTrip(users[0], 'public', country.id, false);
          const path = `/community/photo-contests/${contest.id}/submissions`;
          // Act / Assert
          for (const [tripId, status] of [[privateTrip.id, 400], [other.id, 403], [wrongCountry.id, 400], [noCover.id, 400]]) {
            await http.post(path).set('Authorization', `Bearer ${users[0]}`).send({ tripId }).expect(status);
          }
          await http.post(path).set('Authorization', `Bearer ${users[0]}`).send({ tripId: own.id, imageUrl: 'https://arbitrary.test/photo' }).expect(400);
        });
        await t.test('owner list and transactional admission share the public UTC boundary', async () => {
          const owner = users[2];
          const isolated = await repository.create(country.id, contest.startsAt, contest.endsAt);
          const todayTrip = await createTrip(owner, 'public');
          const tomorrowTrip = await createTrip(owner, 'public');
          const hidden = await createTrip(owner, 'private');
          const friendsOnly = await createTrip(owner, 'friends');
          await tx.orm.public.Trip.where({ id: todayTrip.id }).update({ startDate: '2042-01-04T00:00:00Z' });
          await tx.orm.public.Trip.where({ id: tomorrowTrip.id }).update({ startDate: '2042-01-05T00:00:00Z' });
          const path = '/community/photo-contests/' + isolated.id;
          const token = 'Bearer ' + owner;
          const submit = id => http.post(path + '/submissions').set('Authorization', token).send({ tripId: id });
          for (const profileVisibility of ['PRIVATE', 'FRIENDS', 'PUBLIC']) {
            await tx.orm.public.User.where({ id: owner }).update({ profileVisibility });
            const { body } = await http.get(path + '/participation').set('Authorization', token).expect(200);
            assert.deepEqual(body.eligibleTrips.map(trip => trip.id), profileVisibility === 'PUBLIC' ? [todayTrip.id] : []);
            for (const trip of profileVisibility === 'PUBLIC' ? [hidden, friendsOnly, tomorrowTrip] : [todayTrip]) {
              await submit(trip.id).expect(400);
              assert.equal(await tx.orm.public.PhotoContestSubmission.where({ contestId: isolated.id, userId: owner }).first(), null);
            }
          }
          await submit(todayTrip.id).expect(204);
          const detail = await http.get(path).expect(200);
          assert.equal(detail.body.submissions[0].trip.id, todayTrip.id);
        });
        await t.test('eligible PUBLIC covers accepted; one submission per user/contest', async () => {
          // Arrange
          const path = `/community/photo-contests/${contest.id}/submissions`;
          // Act
          await http.post(path).set('Authorization', `Bearer ${users[0]}`).send({ tripId: own.id }).expect(204);
          await http.post(path).set('Authorization', `Bearer ${users[1]}`).send({ tripId: other.id }).expect(204);
          await http.post(path).set('Authorization', `Bearer ${users[0]}`).send({ tripId: own.id }).expect(409);
          const result = await service.detail(contest.id);
          candidateA = result.submissions.find(s => s.trip.id === own.id);
          candidateB = result.submissions.find(s => s.trip.id === other.id);
          // Assert
          assert.equal(result.submissions.length, 2);
          assert.ok(result.submissions.every(s => s.imageUrl.startsWith('https://photos.test/')));
          assert.doesNotMatch(JSON.stringify(result), /coverStoragePath|userId|email|supabaseAuthId|authMetadata/);
        });
        await t.test('different countries can have simultaneous OPEN contests', async () => {
          // Arrange
          const otherContest = await service.create(otherCountry.id, contest.startsAt, contest.endsAt);
          // Act
          const first = await service.detail(contest.id);
          const second = await service.detail(otherContest.id);
          // Assert
          assert.equal(first.acceptsEntries, true);
          assert.equal(second.acceptsEntries, true);
          assert.notEqual(first.country.id, second.country.id);
        });
        await t.test('authenticated self vote and change A to B keep one vote', async () => {
          // Arrange
          const path = `/community/photo-contests/${contest.id}/vote`;
          // Act
          await http.put(path).set('Authorization', `Bearer ${users[0]}`).send({ submissionId: candidateA.id }).expect(204);
          let result = await service.detail(contest.id);
          assert.equal(result.submissions.find(s => s.id === candidateA.id).votes, 1);
          await http.put(path).set('Authorization', `Bearer ${users[0]}`).send({ submissionId: candidateB.id }).expect(204);
          result = await service.detail(contest.id);
          // Assert
          assert.equal(result.totalVotes, 1);
          assert.equal(result.submissions.find(s => s.id === candidateA.id).votes, 0);
          assert.equal(result.submissions.find(s => s.id === candidateB.id).votes, 1);
          assert.equal((await tx.orm.public.PhotoContestVote.where({ contestId: contest.id, userId: users[0] }).all()).length, 1);
          const participation = await http.get(`/community/photo-contests/${contest.id}/participation`).set('Authorization', `Bearer ${users[0]}`).expect(200);
          assert.equal(participation.body.votedSubmissionId, candidateB.id);
        });
        await t.test('either block direction hides a historical vote and prevents voting for its author', async () => {
          const voter = users[0];
          const author = users[1];
          const base = '/community/photo-contests/' + contest.id;
          const vote = id => http.put(base + '/vote').set('Authorization', 'Bearer ' + voter).send({submissionId:id});
          const participation = () => http.get(base + '/participation').set('Authorization', 'Bearer ' + voter).expect(200);
          const before = (await participation()).body;
          assert.equal(before.votedSubmissionId, candidateB.id);
          for (const [blockerId, blockedId] of [[voter,author],[author,voter]]) {
            await tx.orm.public.UserBlock.create({blockerId,blockedId});
            const beforeSigning = signedPaths.length;
            const visibleContest = await service.detail(contest.id, voter);
            assert.deepEqual(visibleContest.submissions.map(s=>s.id),[candidateA.id]);
            assert.ok(!signedPaths.slice(beforeSigning).includes(other.coverStoragePath));
            assert.deepEqual((await participation()).body, {...before,votedSubmissionId:null});
            await vote(candidateB.id).expect(400);
            assert.equal((await service.detail(contest.id)).submissions.find(s=>s.id===candidateB.id).votes,1);
            await vote(candidateA.id).expect(204);
            await vote(candidateB.id).expect(400);
            assert.equal((await participation()).body.votedSubmissionId,candidateA.id);
            await tx.execute(db.raw.sql`DELETE FROM public."userBlock" WHERE "blockerId"=${blockerId} AND "blockedId"=${blockedId}`.affectedCount().build());
            await vote(candidateB.id).expect(204);
          }
        });
        await t.test('restricting an owned trip hides its entry and vote reference while preserving the original records', async () => {
          const trips = new TripRepository(database);
          const [voter, author] = users;
          const base = '/community/photo-contests/' + contest.id;
          const participation = id => http.get(base + '/participation')
            .set('Authorization', 'Bearer ' + id).expect(200);
          const historicalVote = () => tx.orm.public.PhotoContestVote
            .where({ contestId: contest.id, userId: voter }).first();
          const before = await historicalVote();
          const originalTrip = await trips.findOwned(author, other.id);
          const countries = await trips.findCountryLinks(other.id);
          assert.equal(before.submissionId, candidateB.id);
          assert.equal(await trips.updateVisibility(voter, other.id, 'private'), false);
          assert.deepEqual(await trips.findOwned(author, other.id), originalTrip);

          assert.equal(await trips.updateVisibility(author, other.id, 'private'), true);

          assert.deepEqual(await trips.findOwned(author, other.id), { ...originalTrip, visibility: 'private' });
          assert.deepEqual(await trips.findCountryLinks(other.id), countries);
          assert.equal((await participation(voter)).body.votedSubmissionId, null);
          assert.equal((await participation(author)).body.ownSubmissionId, candidateB.id);
          const beforeSigning = signedPaths.length;
          for (const detail of [await service.detail(contest.id), await service.detail(contest.id, voter)]) {
            assert.ok(detail.submissions.every(submission => submission.id !== candidateB.id));
          }
          assert.ok(!signedPaths.slice(beforeSigning).includes(other.coverStoragePath));
          assert.deepEqual(await historicalVote(), before);

          assert.equal(await trips.updateVisibility(author, other.id, 'public'), true);
          assert.equal((await participation(voter)).body.votedSubmissionId, candidateB.id);
          assert.deepEqual(await historicalVote(), before);
        });
        await t.test('feed contains real contest and PUBLIC trips, excludes PRIVATE, and paginates without repeats', async () => {
          // Arrange
          let cursor = null;
          const entries = [];
          // Act
          for (let i = 0; i < 6; i++) {
            const response = await http.get('/community/activity').query({ limit: 2, ...(cursor ? { cursor } : {}) }).expect(200);
            entries.push(...response.body.activities);
            cursor = response.body.nextCursor;
            if (!cursor) break;
          }
          // Assert
          assert.ok(entries.some(a => a.type === 'PHOTO_CONTEST_OPENED' && a.contest.id === contest.id));
          assert.ok(entries.some(a => a.type === 'TRIP_LOGGED' && a.trip.id === own.id));
          assert.ok(!entries.some(a => a.type === 'TRIP_LOGGED' && a.trip.id === privateTrip.id));
          const keys = entries.map(a => `${a.type}:${a.trip?.id ?? a.contest.id}`);
          assert.equal(new Set(keys).size, keys.length);
          assert.doesNotMatch(JSON.stringify(entries), /coverStoragePath|supabaseAuthId|email/);
        });
        await t.test('current OPEN contest is available ahead of a newer trip without changing chronological pagination', async () => {
          // Arrange
          const newer = await createTrip(users[0], 'public');
          await tx.orm.public.Trip.where({ id: newer.id }).update({ createdAt: '2042-01-03T12:00:00.000Z' });
          // Act
          const first = await http.get('/community/activity').query({ limit: 1 }).expect(200);
          const next = await http.get('/community/activity').query({ limit: 1, cursor: first.body.nextCursor }).expect(200);
          // Assert
          assert.equal(first.body.activities[0].type, 'TRIP_LOGGED');
          assert.equal(first.body.activities[0].trip.id, newer.id);
          assert.equal(first.body.openContest.type, 'PHOTO_CONTEST_OPENED');
          assert.equal(first.body.openContest.contest.status, 'OPEN');
          assert.ok(first.body.nextCursor);
          assert.equal(next.body.activities.length, 1);
          assert.notEqual(next.body.activities[0].trip?.id, newer.id);
          assert.equal(next.body.openContest, undefined);
        });
        await t.test('closure chooses most votes and blocks all subsequent mutations', async () => {
          // Arrange
          now = new Date('2042-01-08T00:00:00.000Z');
          // Act
          await service.close(contest.id);
          const result = await service.detail(contest.id);
          // Assert
          assert.equal(result.status, 'CLOSED');
          assert.equal(result.winnerSubmissionId, candidateB.id);
          await http.put(`/community/photo-contests/${contest.id}/vote`).set('Authorization', `Bearer ${users[0]}`).send({ submissionId: candidateA.id }).expect(409);
          await http.post(`/community/photo-contests/${contest.id}/submissions`).set('Authorization', `Bearer ${users[2]}`).send({ tripId: own.id }).expect(409);
          const memory = await http.get(`/community/countries/${country.iso3}/memory`).expect(200);
          assert.equal(memory.body.winnerSubmissionId, candidateB.id);
          assert.equal(memory.body.imageUrl, result.submissions.find(s => s.id === candidateB.id).imageUrl);
          assert.doesNotMatch(JSON.stringify(memory.body), /coverStoragePath|userId|email|supabaseAuthId/);
        });
        await t.test('new OPEN contest and CLOSED empty contest preserve the previous winner', async () => {
          // Arrange
          const next = await service.create(country.id, '2042-01-08T00:00:00.000Z', '2042-01-15T00:00:00.000Z');
          // Act / Assert
          assert.equal((await service.memories(country.iso3))[0].winnerSubmissionId, candidateB.id);
          await service.close(next.id);
          assert.equal((await service.detail(next.id)).winnerSubmissionId, null);
          assert.equal((await service.memories(country.iso3))[0].winnerSubmissionId, candidateB.id);
        });
        await t.test('a newer real winner replaces the memory; zero votes ties use earliest then id', async () => {
          // Arrange
          now = new Date('2042-01-16T00:00:00.000Z');
          const next = await service.create(country.id, '2042-01-15T00:00:00.000Z', '2042-01-22T00:00:00.000Z');
          await service.submit(next.id, users[0], own.id);
          await service.submit(next.id, users[1], other.id);
          const candidates = await tx.orm.public.PhotoContestSubmission.where({ contestId: next.id }).all();
          for (const candidate of candidates) await tx.orm.public.PhotoContestSubmission.where({ id: candidate.id }).update({ createdAt: '2042-01-16T00:00:00.000Z' });
          // Act
          await service.close(next.id);
          // Assert
          assert.equal((await service.memories(country.iso3))[0].winnerSubmissionId, candidates.map(s => s.id).sort()[0]);
          assert.equal((await service.memories(country.iso3))[0].contestId, next.id);
        });
        await t.test('replacing a submitted cover retains the original candidate file and history', async () => {
          // Arrange
          const covers = module.get(TripCoversService);
          const bytes = Buffer.from('89504e470d0a1a0a00000000', 'hex');
          // Act
          await covers.replace(users[1], other.id, { buffer: bytes, size: bytes.length, mimetype: 'image/png' });
          await service.detail(contest.id);
          // Assert
          assert.ok(signedPaths.includes(other.coverStoragePath));
          assert.ok(!cleanedPaths.includes(other.coverStoragePath));
          assert.equal(await module.get(TripCoversRepository).isSubmitted(other.id, other.coverStoragePath), true);
        });
        await t.test('OPEN without history and CLOSED empty without history never yield a memory', async () => {
          // Arrange
          const empty = await service.create(otherCountry.id, '2042-01-15T00:00:00.000Z', '2042-01-22T00:00:00.000Z');
          // Act / Assert
          assert.equal((await service.memories(otherCountry.iso3)).length, 0);
          await service.close(empty.id);
          assert.equal((await service.memories(otherCountry.iso3)).length, 0);
          const response = await http.get('/community/memories').expect(200);
          assert.ok(!response.body.some(m => m.countryCode === otherCountry.iso3));
        });
        await t.test('notebook paginates every eligible contest except the one displayed in the featured slot', async () => {
          now = new Date('2015-04-15T12:00:00Z');
          const createContest = (countryId, startsAt, endsAt) =>
            tx.orm.public.PhotoContest.create({countryId, startsAt, endsAt});
          const a = await createContest(country.id, '2015-04-14T00:00:00Z', '2099-04-20T00:00:00Z');
          const b = await createContest(otherCountry.id, '2015-04-13T00:00:00Z', '2099-04-20T00:00:00Z');
          const archived = [];
          for (let day = 12; day > 0; day--) {
            const start = '2015-04-' + String(day).padStart(2,'0') + 'T00:00:00Z';
            archived.push((await createContest(country.id, start, '2015-04-13T00:00:00Z')).id);
          }
          const expected = [a.id,b.id,...archived];
          const chronology = async featuredContestId => {
            const ids = [], cursors = new Set();
            let cursor;
            do {
              const {body} = await http.get('/community/notebook').query({
                filter:'all', ...(featuredContestId && {featuredContestId}), ...(cursor && {cursor})
              }).expect(200);
              ids.push(...body.items.filter(x => x.kind==='PHOTO_CONTEST_OPENED' && expected.includes(x.id)).map(x => x.id));
              cursor = body.nextCursor;
              if (cursor) {
                assert.equal(body.items.length,12);
                assert.ok(!cursors.has(cursor));
                cursors.add(cursor);
              }
            } while (cursor);
            assert.ok(cursors.size > 0);
            return ids;
          };
          const featured = await http.get('/community/open-contest').expect(200);
          assert.equal(featured.body.contest.id,a.id);
          assert.deepEqual(await chronology(featured.body.contest.id),[b.id,...archived]);
          const link = await http.get('/community/photo-contests/'+b.id).expect(200);
          assert.equal(link.body.id,b.id);
          now = new Date('2100-04-21T00:00:00Z');
          const empty = await http.get('/community/open-contest').expect(200);
          assert.equal(empty.text,'');
          assert.deepEqual(await chronology(),expected);
        });
        for (const invariant of ['period', 'submission', 'vote', 'vote-contest']) {
          await t.test(`PostgreSQL enforces ${invariant} independently of service validation`, async () => {
            // Arrange
            const expectedCode = invariant === 'period' ? '23514' : invariant === 'vote-contest' ? '23503' : '23505';
            // Act / Assert
            await assert.rejects(db.transaction(async checkTx => {
              const destination = await checkTx.orm.public.Country.where({ iso3: 'JPN' }).first();
              const id = randomUUID();
              await checkTx.orm.public.User.create({ profileVisibility: 'PUBLIC', id, username: id, email: `${id}@tripdex.invalid` });
              const trip = await checkTx.orm.public.Trip.create({ userId: id, title: 'Constraint fixture', startDate: '2042-01-01T00:00:00.000Z' });
              const checkContest = await checkTx.orm.public.PhotoContest.create({ countryId: destination.id,
                startsAt: '2042-01-01T00:00:00.000Z', endsAt: invariant === 'period' ? '2042-01-01T00:00:00.000Z' : '2042-01-08T00:00:00.000Z' });
              const submission = await checkTx.orm.public.PhotoContestSubmission.create({ contestId: checkContest.id, userId: id, tripId: trip.id, coverStoragePath: 'internal-fixture' });
              if (invariant === 'submission') {
                await checkTx.orm.public.PhotoContestSubmission.create({ contestId: checkContest.id, userId: id, tripId: trip.id, coverStoragePath: 'internal-fixture' });
              } else if (invariant === 'vote') {
                await checkTx.orm.public.PhotoContestVote.create({ contestId: checkContest.id, userId: id, submissionId: submission.id });
                await checkTx.orm.public.PhotoContestVote.create({ contestId: checkContest.id, userId: id, submissionId: submission.id });
              } else if (invariant === 'vote-contest') {
                const other = await checkTx.orm.public.PhotoContest.create({ countryId: destination.id, startsAt: checkContest.startsAt, endsAt: checkContest.endsAt });
                await checkTx.orm.public.PhotoContestVote.create({ contestId: other.id, userId: id, submissionId: submission.id });
              }
              throw new Error('Expected database constraint was not enforced');
            }), error => {
              for (let cause = error; cause; cause = cause.cause) if (cause.code === expectedCode) return true;
              return false;
            });
          });
        }
      } finally { await app.close(); }
      throw rollback;
    }), error => error === rollback);
  } finally { await db.close(); }
});
