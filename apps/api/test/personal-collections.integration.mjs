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
const { DexModule } = await import('../dist/dex/dex.module.js');
const { PersonalCollectionRepository } = await import('../dist/dex/personal-collection.repository.js');
const { SupabaseAuthService } = await import('../dist/auth/supabase-auth.service.js');
const { UsersService } = await import('../dist/users/users.service.js');

const route = '/me/dex/personal-collections';
const owner = randomUUID();
const friend = randomUUID();
const withSession = (req, user = owner) => req.set('Authorization', 'Bearer ' + user);
const ownerDb = db.orm.public;
let api, app, repository, park, museum;

before(async () => {
  for (const id of [owner, friend]) {
    await ownerDb.User.create({ id, email: id + '@tripdex.invalid', username: id, profileVisibility: 'PUBLIC' });
  }
  const [firstUserId, secondUserId] = [owner, friend].sort();
  await ownerDb.Relationship.create({ firstUserId, secondUserId, requesterId: owner, status: 'ACCEPTED' });
  const country = await ownerDb.Country.create({
    iso2: 'IE', iso3: 'IRL', name: 'Ireland', slug: 'ireland', continentCode: 'EU',
  });
  park = await ownerDb.Place.create({ name: 'Parc de Dublin', countryId: country.id, latitude: 53.35, longitude: -6.26 });
  museum = await ownerDb.Place.create({ name: 'Musée de Dublin', countryId: country.id, latitude: 53.34, longitude: -6.27 });
  const module = await Test.createTestingModule({ imports: [DatabaseModule, DexModule] })
    .overrideProvider(SupabaseAuthService)
    .useValue({ verifyAccessToken: async id => ({ supabaseAuthId: id }) })
    .overrideProvider(UsersService)
    .useValue({ resolveOrCreateUser: async ({ supabaseAuthId: id }) => ({ id }) })
    .compile();
  repository = module.get(PersonalCollectionRepository);
  app = module.createNestApplication();
  await app.init();
  api = request(app.getHttpServer());
});

after(async () => {
  if (app) await app.close();
  else await db.close();
});

test('associates a canonical unvisited place without creating a visit', async () => {
  const { body: collection } = await withSession(api.post(route)).send({ name: 'À découvrir' }).expect(201);
  const path = route + '/' + collection.id;
  const membership = path + '/places/' + park.id;
  const { body: found } = await withSession(api.get(route + '/places')).query({ q: 'Parc de Dublin' }).expect(200);
  assert(found.places.some(place => place.placeId === park.id));

  await Promise.all([
    withSession(api.put(membership)).expect(204),
    withSession(api.put(membership)).expect(204),
  ]);

  const { body } = await withSession(api.get(path)).expect(200).expect('Cache-Control', 'private, no-store');
  assert.equal(body.totalCount, 1);
  assert.equal(body.visitedCount, 0);
  assert.equal(body.completed, false);
  assert.deepEqual(body.members.map(({ placeId, visited }) => ({ placeId, visited })), [{ placeId: park.id, visited: false }]);
  assert.deepEqual(await ownerDb.TripPlace.where({ placeId: park.id }).all(), []);
});

test('rejects a place outside the canonical catalogue without changing membership', async () => {
  const { body: collection } = await withSession(api.post(route)).send({ name: 'Catalogue' }).expect(201);
  const path = route + '/' + collection.id;

  await withSession(api.put(path + '/places/' + randomUUID())).expect(404);

  await withSession(api.get(path)).expect(200, { ...collection, members: [] });
});

test('keeps a collection private even from an accepted friend', async () => {
  const { body: collection } = await withSession(api.post(route)).send({ name: 'Privée' }).expect(201);
  const path = route + '/' + collection.id;
  const membership = path + '/places/' + park.id;

  await api.get(path).expect(401);
  await withSession(api.get(route), friend).expect(200, { collections: [], nextOffset: null });
  await withSession(api.get(path), friend).expect(404);
  await withSession(api.patch(path), friend).send({ name: 'Non autorisé' }).expect(404);
  await withSession(api.put(membership), friend).expect(404);
  await withSession(api.delete(membership), friend).expect(404);
  await withSession(api.delete(path), friend).expect(404);

  await withSession(api.get(path)).expect(200, { ...collection, members: [] });
});

test('counts distinct explicit owner visits through the current UTC day independently of visibility', async () => {
  const collection = await repository.create(owner, 'Carnet');
  await repository.updateMember(owner, collection.id, park.id, true);
  await repository.updateMember(owner, collection.id, museum.id, true);
  const trips = [
    { userId: owner, startDate: '2000-01-01T00:00:00.000Z', visibility: 'private', placeId: park.id },
    { userId: owner, startDate: '2000-01-02T00:00:00.000Z', visibility: 'friends', placeId: park.id },
    { userId: owner, startDate: '2000-01-03T00:00:00.000Z', visibility: 'public', placeId: museum.id },
    { userId: friend, startDate: '2000-01-01T00:00:00.000Z', visibility: 'public', placeId: museum.id },
  ];
  const ids = [];
  for (const { placeId, ...trip } of trips) {
    const { id } = await ownerDb.Trip.create({ ...trip, title: 'Voyage' });
    ids.push(id);
    await ownerDb.TripPlace.create({ tripId: id, placeId });
  }

  const before = await repository.detail(owner, '2000-01-02', collection.id);
  const started = await repository.detail(owner, '2000-01-03', collection.id);

  assert.equal(before.visitedCount, 1);
  assert.equal(before.totalCount, 2);
  assert.equal(before.completed, false);
  assert.equal(started.visitedCount, 2);
  assert.equal(started.completed, true);
  await ownerDb.TripPlace.where({ tripId: ids[2], placeId: museum.id }).delete();
  assert.equal((await repository.detail(owner, '2000-01-03', collection.id)).visitedCount, 1);
});

test('renames, removes and deletes independently of the catalogue', async () => {
  const { body: collection } = await withSession(api.post(route)).send({ name: 'Avant' }).expect(201);
  const path = route + '/' + collection.id;
  const membership = path + '/places/' + museum.id;
  await withSession(api.put(membership)).expect(204);

  await withSession(api.patch(path)).send({ name: ' Après ' }).expect(200)
    .expect(({ body }) => assert.equal(body.name, 'Après'));
  await withSession(api.delete(membership)).expect(204);
  await withSession(api.delete(membership)).expect(204);
  await withSession(api.get(path)).expect(200, { ...collection, name: 'Après', members: [] });
  await withSession(api.put(membership)).expect(204);
  await withSession(api.delete(path)).expect(204);

  await withSession(api.get(path)).expect(404);
  assert.deepEqual(await ownerDb.PersonalCollectionMember.where({ collectionId: collection.id }).all(), []);
  assert(await ownerDb.Place.where({ id: museum.id }).first());
});
