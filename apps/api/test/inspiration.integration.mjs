import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import pg from 'pg';
import { db } from '../dist/prisma/db.js';
import { WikimediaPhotoResolver } from '../dist/places/wikimedia-photo.resolver.js';
import { ActivityModule } from '../dist/activity/activity.module.js';
import { PreferencesModule } from '../dist/preferences/preferences.module.js';
import { SupabaseAuthService } from '../dist/auth/supabase-auth.service.js';
import { UsersService } from '../dist/users/users.service.js';
import { TripCoversService } from '../dist/trips/trip-covers.service.js';

test('friend evidence is authorized before destination aggregation, paging and detail', async () => {
  const users = Array.from({ length: 3 }, () => randomUUID());
  const [me, first, second] = users;
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
  const signed = [];
  const image = { thumbnailUrl: '/test.jpg', attributionUrl: '/source', attributionText: 'Test' };
  const placeId = randomUUID();
  const app = (
    await Test.createTestingModule({
      imports: [ActivityModule, PreferencesModule],
    })
      .overrideProvider(WikimediaPhotoResolver)
      .useValue({ resolve: async qids => new Map(qids.map(qid => [qid, image])) })
      .overrideProvider(SupabaseAuthService)
      .useValue({ verifyAccessToken: async (id) => ({ id }) })
      .overrideProvider(UsersService)
      .useValue({ resolveOrCreateUser: async (identity) => identity })
      .overrideProvider(TripCoversService)
      .useValue({
        readUrl: async (_, id) => {
          signed.push(id);
          return null;
        },
      })
      .compile()
  ).createNestApplication();
  await sql.connect();
  try {
    await app.init();
    const http = request(app.getHttpServer());
    const auth = { Authorization: 'Bearer ' + me };
    const get = (path) => http.get(path).set(auth);
    const suggestions = async (kind, offset = 0) =>
      (
        await get('/me/activity/inspiration/' + kind + '?offset=' + offset)
          .expect('Cache-Control', 'private, no-store')
          .expect(200)
      ).body;
    const sources = async (kind, id) =>
      (
        await get('/me/activity/inspiration/' + kind + '/' + id + '/trips')
          .expect('Cache-Control', 'private, no-store')
          .expect(200)
      ).body.items;
    await http.get('/me/activity/inspiration/countries').expect(401);
    for (const id of users)
      await db.orm.public.User.create({
        id,
        username: id,
        email: id + '@example.invalid',
        profileVisibility: 'FRIENDS',
      });
    await get('/me/activity/inspiration/other').expect(400);
    await get('/me/activity/inspiration/cities?offset=-1').expect(400);
    const pair = (id) => {
      const [firstUserId, secondUserId] = [id, me].sort();
      return { firstUserId, secondUserId };
    };
    for (const id of [first, second])
      await db.orm.public.Relationship.create({
        ...pair(id),
        requesterId: id,
        status: 'PENDING',
      });
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    const trip = (userId, visibility, delta, title) =>
      db.orm.public.Trip.create({
        userId,
        visibility,
        title,
        startDate: new Date(+day + delta * 86400000).toISOString(),
      });
    const visible = await trip(first, 'friends', 0, 'Visible');
    const repeat = await trip(first, 'public', -1, 'Revisite');
    const another = await trip(second, 'friends', 0, 'Deuxième ami');
    const future = await trip(first, 'public', 1, 'Demain');
    const privateTrip = await trip(first, 'private', -1, 'Privé');
    const own = await trip(me, 'private', 0, 'Personnel');
    const ownFuture = await trip(me, 'private', 1, 'Futur personnel');
    const {
      rows: [city],
    } = await sql.query(
      'SELECT id,"countryId" FROM public.city WHERE "wikidataId" IS NOT NULL ORDER BY id LIMIT 1',
    );
    const place = {
      id: placeId,
      name: 'Lieu témoin',
      cityId: city.id,
      countryId: city.countryId,
    };
    await db.orm.public.Place.create({ ...place, latitude: 0, longitude: 0 });
    const { rows: countries } = await sql.query(
      'SELECT id,name FROM public.country WHERE id<>$1 ORDER BY name,id LIMIT 9',
      [place.countryId],
    );
    const link = (tripId, countryId, position = 0) =>
      db.orm.public.TripCountry.create({ tripId, countryId, position });
    for (const [n, c] of countries.entries()) await link(visible.id, c.id, n);
    const shared = countries[6],
      visited = countries[8];
    for (const t of [repeat, another, ownFuture]) await link(t.id, shared.id);
    await link(own.id, visited.id);
    for (const t of [future, privateTrip]) await link(t.id, place.countryId);
    await db.orm.public.TripPlace.create({
      tripId: visible.id,
      placeId: place.id,
    });
    assert.deepEqual(await suggestions('countries'), {
      hasFriends: false,
      items: [],
      nextOffset: null,
    });
    for (const id of [first, second])
      await db.orm.public.Relationship.where(pair(id)).update({
        status: 'ACCEPTED',
      });
    const page = await suggestions('countries');
    const next = await suggestions('countries', page.nextOffset);
    assert.equal(page.nextOffset, 6);
    assert.equal(next.nextOffset, null);
    assert.deepEqual(
      [...page.items, ...next.items],
      [
        shared,
        ...countries.filter((c) => c.id !== shared.id && c.id !== visited.id),
      ].map((c) => ({ ...c, friendCount: c.id === shared.id ? 2 : 1 })),
    );
    assert.deepEqual(await suggestions('countries'), page);
    assert.deepEqual(await suggestions('cities'), {
      hasFriends: true,
      items: [],
      nextOffset: null,
    });
    assert.deepEqual((await suggestions('places')).items, [
      { id: place.id, name: place.name, countryId: city.countryId, friendCount: 1 },
    ]);
    await db.orm.public.TripCity.create({
      tripId: another.id,
      cityId: place.cityId,
    });
    assert.deepEqual(
      (await suggestions('cities')).items.map((c) => [c.id, c.friendCount, c.countryId, c.image]),
      [[place.cityId, 1, city.countryId, image]],
    );
    const evidence = await sources('countries', shared.id);
    assert.deepEqual(
      evidence.map((t) => t.id).sort(),
      [visible.id, another.id, repeat.id].sort(),
    );
    assert.deepEqual(Object.keys(evidence[0]).sort(), [
      'id',
      'title',
      'username',
    ]);
    assert.deepEqual(await sources('countries', place.countryId), []);
    assert.deepEqual(signed, []);
    const detail = () => get('/me/activity/friends/' + visible.id);
    await detail().expect(200);
    assert.deepEqual(signed, [visible.id]);
    await http
      .patch('/me/preferences/places/' + place.id)
      .set(auth)
      .send({ wantToGo: true })
      .expect(200);
    assert.equal((await suggestions('places')).items[0].id, place.id);
    assert.equal(
      (
        await sql.query(
          'SELECT 1 FROM public."tripPlace" l JOIN public.trip t ON t.id=l."tripId" WHERE t."userId"=$1',
          [me],
        )
      ).rowCount,
      0,
    );
    for (const [blockerId, blockedId] of [
      [me, first],
      [first, me],
    ]) {
      await db.orm.public.UserBlock.create({ blockerId, blockedId });
      assert.deepEqual((await suggestions('countries')).items, [
        { ...shared, friendCount: 1 },
      ]);
      assert.deepEqual(
        (await sources('countries', shared.id)).map((t) => t.id),
        [another.id],
      );
      await detail().expect(404);
      await sql.query(
        'DELETE FROM public."userBlock" WHERE "blockerId"=$1 AND "blockedId"=$2',
        [blockerId, blockedId],
      );
    }
    await db.orm.public.User.where({ id: first }).update({
      profileVisibility: 'PRIVATE',
    });
    assert.deepEqual((await suggestions('countries')).items, [
      { ...shared, friendCount: 1 },
    ]);
    await detail().expect(404);
    await db.orm.public.Relationship.where(pair(second)).update({
      status: 'PENDING',
    });
    assert.deepEqual((await suggestions('countries')).items, []);
    assert.deepEqual(signed, [visible.id]);
  } finally {
    for (const table of ['tripCountry', 'tripCity', 'tripPlace'])
      await sql.query(
        'DELETE FROM public."' +
          table +
          '" WHERE "tripId" IN (SELECT id FROM public.trip WHERE "userId"=ANY($1::text[]))',
        [users],
      );
    await sql.query('DELETE FROM public.trip WHERE "userId"=ANY($1::text[])', [
      users,
    ]);
    await sql.query('DELETE FROM public."user" WHERE id=ANY($1::text[])', [
      users,
    ]);
    await sql.query('DELETE FROM public.place WHERE id=$1', [placeId]);
    await sql.end();
    await app.close();
  }
});
