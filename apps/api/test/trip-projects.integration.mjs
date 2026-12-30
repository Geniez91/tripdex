import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Test } from '@nestjs/testing';
import request from 'supertest';

const databaseUrl = new URL(process.env.DATABASE_URL ?? 'https://invalid');
assert.equal(databaseUrl.protocol, 'postgresql:');
assert.equal(databaseUrl.hostname, '127.0.0.1');
assert.equal(databaseUrl.username, 'td4_test');
assert.equal(databaseUrl.pathname, '/tripdex_td4_ephemeral');

const { db } = await import('../dist/prisma/db.js');
const { DatabaseModule } = await import('../dist/prisma/database.module.js');
const { TripProjectModule } = await import('../dist/trip-projects/trip-project.module.js');
const { SupabaseAuthService } = await import('../dist/auth/supabase-auth.service.js');
const { UsersService } = await import('../dist/users/users.service.js');
const { ProgressionRepository } = await import('../dist/trips/progression/progression.repository.js');

const ownerId = randomUUID();
const otherId = randomUUID();
const route = '/me/trip-projects';
let app;
let http;
let progression;
let countryIds;

const asOwner = (req) => req.set('Authorization', 'Bearer ' + ownerId);
const asOther = (req) => req.set('Authorization', 'Bearer ' + otherId);

before(async () => {
  for (const id of [ownerId, otherId]) {
    await db.orm.public.User.create({ id, email: id + '@tripdex.invalid', username: id, profileVisibility: 'PUBLIC' });
  }
  const japan = await db.orm.public.Country.create({
    iso2: 'JP', iso3: 'JPN', name: 'Japan', slug: 'japan', continentCode: 'AS',
  });
  const france = await db.orm.public.Country.create({
    iso2: 'FR', iso3: 'FRA', name: 'France', slug: 'france', continentCode: 'EU',
  });
  countryIds = [japan.id, france.id].sort();
  await db.orm.public.Relationship.create({
    firstUserId: [ownerId, otherId].sort()[0],
    secondUserId: [ownerId, otherId].sort()[1],
    requesterId: ownerId,
    status: 'ACCEPTED',
  });
  const module = await Test.createTestingModule({
    imports: [DatabaseModule, TripProjectModule],
    providers: [ProgressionRepository],
  })
    .overrideProvider(SupabaseAuthService)
    .useValue({ verifyAccessToken: async (id) => ({ supabaseAuthId: id }) })
    .overrideProvider(UsersService)
    .useValue({ resolveOrCreateUser: async ({ supabaseAuthId: id }) => ({ id }) })
    .compile();
  progression = module.get(ProgressionRepository);
  app = module.createNestApplication();
  await app.init();
  http = request(app.getHttpServer());
});

after(async () => {
  if (app) await app.close();
  else await db.close();
});

test('requires a session and scopes every project route to its owner including for accepted friends', async () => {
  const { body: project } = await asOwner(http.post(route)).send({ title: 'Private idea' }).expect(201);
  const detail = route + '/' + project.id;

  await http.get(route).expect(401);
  await http.get(detail).expect(401);
  await http.post(route).send({ title: 'Anonymous' }).expect(401);
  await http.patch(detail).send({ title: 'Anonymous' }).expect(401);
  await http.delete(detail).expect(401);
  await asOther(http.get(route)).expect(200, []);
  await asOther(http.get(detail)).expect(404);
  await asOther(http.patch(detail)).send({ title: 'Other edit' }).expect(404);
  await asOther(http.delete(detail)).expect(404);
  await asOwner(http.get(detail)).expect(200, project).expect('Cache-Control', 'private, no-store');
});

test('keeps planner activities private, movable and separate from visits for undated projects', async () => {
  const { body: project } = await asOwner(http.post(route)).send({ title: 'Undated itinerary' }).expect(201);
  const path = route + '/' + project.id + '/activities';
  const place = await db.orm.public.Place.create({
    name: 'Planning only', countryId: countryIds[0], latitude: 0, longitude: 0,
  });
  const input = { title: 'Museum', day: 1, position: 0, timeZone: 'Europe/Paris', placeId: place.id };
  const { body: [activity] } = await asOwner(http.post(path)).send(input).expect(201);

  await http.get(path).expect(401);
  await asOther(http.get(path)).expect(404);
  await asOther(http.post(path)).send(input).expect(404);
  await asOther(http.patch(path + '/' + activity.id)).send(input).expect(404);
  await asOther(http.delete(path + '/' + activity.id)).expect(404);
  await asOwner(http.post(path)).send({ ...input, startTime: '15:00', endTime: '14:00' }).expect(400);
  await asOwner(http.patch(path + '/' + activity.id)).send({ ...input, day: 2 }).expect(200);
  await asOwner(http.get(path)).expect(200, [{ ...activity, day: 2 }]);
  assert.equal(activity.startTime, null);
  assert.deepEqual(await db.orm.public.TripPlace.where({ placeId: place.id }).all(), []);
  await asOwner(http.delete(path + '/' + activity.id)).expect(200, []);
});

test('persists independent optional countries, free label and dates, then cascades project links on deletion', async () => {
  const { body: project } = await asOwner(http.post(route)).send({ title: 'A project' })
    .expect(201).expect('Cache-Control', 'private, no-store');
  const detail = route + '/' + project.id;
  assert.deepEqual(project.countryIds, []);
  assert.equal(project.destinationLabel, null);
  assert.equal(project.plannedStartDate, null);
  assert.equal(project.plannedEndDate, null);

  const { body: selected } = await asOwner(http.patch(detail))
    .send({ countryIds, destinationLabel: 'A loose idea', plannedStartDate: '2000-02-29', plannedEndDate: '2000-03-05' })
    .expect(200);
  assert.deepEqual(selected.countryIds, countryIds);
  assert.notEqual(selected.updatedAt, project.updatedAt);
  assert.equal(selected.plannedStartDate, '2000-02-29');
  assert.equal((await asOwner(http.get(route)).expect(200)).body[0].id, project.id);

  await asOwner(http.patch(detail)).send({ countryIds: [] }).expect(200)
    .expect(({ body }) => assert.deepEqual(body, { ...selected, countryIds: [], updatedAt: body.updatedAt }));
  await asOwner(http.patch(detail)).send({ countryIds, destinationLabel: null, plannedEndDate: null }).expect(200)
    .expect(({ body }) => {
      assert.deepEqual(body.countryIds, countryIds);
      assert.equal(body.destinationLabel, null);
      assert.equal(body.plannedStartDate, '2000-02-29');
      assert.equal(body.plannedEndDate, null);
    });
  await asOwner(http.patch(detail)).send({ plannedStartDate: null }).expect(200)
    .expect(({ body }) => assert.equal(body.plannedStartDate, null));
  await asOwner(http.delete(detail)).expect(204).expect('Cache-Control', 'private, no-store');
  await asOwner(http.get(detail)).expect(404);
  assert.deepEqual(await db.orm.public.TripProjectCountry.where({ projectId: project.id }).all(), []);
});

test('rejects invalid countries and periods without persisting any part of the change', async () => {
  const { body: project } = await asOwner(http.post(route))
    .send({ title: 'Dated project', countryIds, plannedStartDate: '2031-02-01', plannedEndDate: '2031-02-02' })
    .expect(201);
  const detail = route + '/' + project.id;

  await asOwner(http.post(route)).send({ title: 'Unknown country', countryIds: [randomUUID()] }).expect(400);
  for (const invalid of [
    { countryIds: [randomUUID()] }, { countryIds: [countryIds[0], countryIds[0]] }, { countryIds: null },
    { plannedStartDate: null }, { plannedStartDate: '2031-02-03' }, { plannedEndDate: '2031-02-30' },
  ]) {
    await asOwner(http.patch(detail)).send({ title: 'Invalid partial change', ...invalid }).expect(400);
    await asOwner(http.get(detail)).expect(200, project);
  }
});

test('serializes two updates whose combined dates would be invalid', async () => {
  const { body: project } = await asOwner(http.post(route))
    .send({ title: 'Concurrent dates', plannedStartDate: '2031-02-01', plannedEndDate: '2031-02-20' })
    .expect(201);
  const detail = route + '/' + project.id;

  const responses = await Promise.all([
    asOwner(http.patch(detail)).send({ plannedStartDate: '2031-02-15' }),
    asOwner(http.patch(detail)).send({ plannedEndDate: '2031-02-05' }),
  ]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 400]);
  const winner = responses.find(({ status }) => status === 200);
  await asOwner(http.get(detail)).expect(200, winner.body);
});

test('project tables enforce RLS and deny privileges granted to anonymous and authenticated clients by default', async () => {
  const query = db.raw.sql`
    SELECT c.relname AS "name", c.relrowsecurity AS "rls",
      has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE') AS "anonymous",
      has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE') AS "authenticated"
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname IN ('tripProject', 'tripProjectActivity', 'tripProjectCountry')
    ORDER BY c.relname
  `.returnsRow({
    name: 'pg/text@1', rls: 'pg/bool@1', anonymous: 'pg/bool@1', authenticated: 'pg/bool@1',
  }).build();
  const rows = [];
  for await (const row of db.runtime().query(query)) rows.push(row);
  assert.deepEqual(rows, [
    { name: 'tripProject', rls: true, anonymous: false, authenticated: false },
    { name: 'tripProjectActivity', rls: true, anonymous: false, authenticated: false },
    { name: 'tripProjectCountry', rls: true, anonymous: false, authenticated: false },
  ]);
});

test('planned countries, including a recorded country, never add travel facts or change progression', async () => {
  const trip = await db.orm.public.Trip.create({ userId: ownerId, title: 'Recorded trip', startDate: '2000-01-01T00:00:00Z' });
  await db.orm.public.TripCountry.create({ tripId: trip.id, countryId: countryIds[0], position: 0 });
  const before = await progression.snapshot(ownerId);
  const { body: project } = await asOwner(http.post(route))
    .send({ title: 'Revisit idea', countryIds, plannedStartDate: '2001-01-01' }).expect(201);
  const detail = route + '/' + project.id;

  for (const mutation of [
    () => asOwner(http.patch(detail)).send({ countryIds: [countryIds[1]] }).expect(200),
    () => asOwner(http.delete(detail)).expect(204),
  ]) {
    assert.deepEqual(await progression.snapshot(ownerId), before);
    await mutation();
  }
  assert.deepEqual(await progression.snapshot(ownerId), before);
  assert.equal((await db.orm.public.Trip.where({ userId: ownerId }).all()).length, 1);
  assert.equal((await db.orm.public.TripCountry.where({ tripId: trip.id }).all()).length, 1);
  assert.deepEqual(await db.orm.public.TripCity.all(), []);
  assert.deepEqual(await db.orm.public.TripPlace.all(), []);
});
