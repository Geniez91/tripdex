import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { WikimediaPhotoResolver } from '../dist/places/wikimedia-photo.resolver.js';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import pg from 'pg';
import { db } from '../dist/prisma/db.js';
import { RelationshipsModule } from '../dist/relationships/relationships.module.js';
import { SupabaseAuthService } from '../dist/auth/supabase-auth.service.js';
import { UsersService } from '../dist/users/users.service.js';
import { TripCoversService } from '../dist/trips/trip-covers.service.js';

test('traveler pages authorize identity, each page and cover before disclosure', async () => {
  const owner = randomUUID(),
    peer = randomUUID();
  const name = 'profile_' + owner.slice(0, 8);
  const signed = [];
  const availablePhotos = new Map();
  const module = await Test.createTestingModule({
    imports: [RelationshipsModule],
  })
    .overrideProvider(WikimediaPhotoResolver).useValue({resolve:async ids => new Map(ids.filter(id => availablePhotos.has(id)).map(id => [id,availablePhotos.get(id)]))})
      .overrideProvider(SupabaseAuthService)
    .useValue({ verifyAccessToken: async (token) => ({ token }) })
    .overrideProvider(UsersService)
    .useValue({ resolveOrCreateUser: async ({ token }) => ({ id: token }) })
    .overrideProvider(TripCoversService)
    .useValue({
      readUrl: async (_owner, id) => {
        signed.push(id);
        return 'cover';
      },
    })
    .compile();
  const app = module.createNestApplication();
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await sql.connect();
  try {
    await app.init();
    const http = request(app.getHttpServer());
    const read = (who, offset = 0) => {
      const req = http.get('/profiles/' + name + '?offset=' + offset);
      return who ? req.set('Authorization', 'Bearer ' + who) : req;
    };
    const privacy = (value) =>
      db.orm.public.User.where({ id: owner }).update({
        profileVisibility: value,
      });
    await db.orm.public.User.create({
      id: owner,
      username: name,
      email: owner + '@example.invalid',
    });
    await db.orm.public.User.create({
      id: peer,
      username: peer,
      email: peer + '@example.invalid',
    });
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const tomorrow = new Date(+today + 86400000);
    for (const [visibility, date, title] of [
      ['private', today, 'private'],
      ['friends', today, 'friends'],
      ['public', tomorrow, 'future'],
      ...Array.from({ length: 13 }, () => ['public', today, 'started']),
    ])
      await db.orm.public.Trip.create({
        userId: owner,
        visibility,
        startDate: date.toISOString(),
        ...(title === "started" ? {endDate:tomorrow.toISOString()} : {}),
        title,
      });
    const compare = () =>
      http
        .get('/profiles/' + name + '/comparison')
        .set('Authorization', 'Bearer ' + peer);
    await http.get('/profiles/' + name + '/comparison').expect(401);
    await compare().expect(404);
    await read().expect(404);
    await http
      .get('/profiles/' + name)
      .set('Authorization', 'invalid')
      .expect(401);
    const own = (await read(owner, 12).expect(200)).body;
    assert.equal(own.trips.length, 4);
    assert.equal((await read(owner)).body.trips[0].title, 'future');
    await privacy('PUBLIC');
    signed.length = 0;
    const first = (
      await read().expect('Cache-Control', 'private, no-store').expect(200)
    ).body;
    assert.deepEqual(Object.keys(first).sort(), [
      'nextOffset',
      'relationship',
      'trips',
      'username',
    ]);
    assert.equal(first.trips[0].startDate, today.toISOString().slice(0,10));
    assert.equal(first.trips[0].endDate, tomorrow.toISOString().slice(0,10));
    assert.equal(first.relationship, null);
    assert.equal(first.nextOffset, 12);
    assert.deepEqual(Object.keys(first.trips[0]).sort(), [
      'coverUrl',
      'endDate',
      'id',
      'startDate',
      'title',
    ]);
    const last = (await read(undefined, 12)).body;
    assert.equal(last.nextOffset, null);
    const visible = [...first.trips, ...last.trips];
    assert.equal(visible.length, 13);
    assert.ok(visible.every((t) => t.title === 'started'));
    assert.deepEqual(
      signed,
      visible.map((t) => t.id),
    );
    const myTrip = async (date) =>
      db.orm.public.Trip.create({
        userId: peer,
        title: 'Comparison',
        visibility: 'private',
        startDate: date.toISOString(),
      });
    const mine = await myTrip(today),
      revisit = await myTrip(today),
      future = await myTrip(tomorrow);
    const theirs = await db.orm.public.Trip.where({ userId: owner }).all();
    const expected = {};
    const friendsExpected = {};
    for (const [kind, model, table] of [
      ['countries', 'TripCountry', 'country'],
      ['cities', 'TripCity', 'city'],
      ['places', 'TripPlace', 'place'],
    ]) {
      // Use stable ids from the seeded canonical catalog; only the fixture Trips are mutated.
      const { rows } = await sql.query(
        'SELECT id,name FROM public.' + table +
          (kind === 'places' ? ' WHERE id IN (SELECT "placeId" FROM public."collectionMember")' : '') +
          ' ORDER BY name,id LIMIT 7',
      );
      assert.equal(rows.length, 7);
      const attach = (trip, index) =>
        db.orm.public[model].create({
          tripId: trip.id,
          [table + 'Id']: rows[index].id,
          ...(table === 'country' ? { position: index } : {}),
        });
      await attach(mine, 0);
      await attach(revisit, 0);
      await attach(mine, 1);
      await attach(future, 4);
      await attach(
        theirs.find((t) => t.title === 'started'),
        0,
      );
      await attach(
        theirs.find((t) => t.title === 'started'),
        2,
      );
      await attach(
        theirs.find((t) => t.title === 'friends'),
        3,
      );
      await attach(
        theirs.find((t) => t.title === 'future'),
        5,
      );
      await attach(
        theirs.find((t) => t.title === 'private'),
        6,
      );
      const group = (...indexes) => ({
        count: indexes.length,
        items: indexes.map((i) => rows[i]),
      });
      expected[kind] = { common: group(0), mine: group(1), theirs: group(2) };
      friendsExpected[kind] = { ...expected[kind], theirs: group(2, 3) };
    }
    const {rows:members} = await sql.query('SELECT c.slug,c.name,m."placeId" FROM public.collection c JOIN public."collectionMember" m ON m."collectionId"=c.id ORDER BY c.slug');
    for (const projection of [expected, friendsExpected]) {
      projection.images = {};
      projection.collections = [...new Set(members.map(m => m.slug))].map(slug => {
        const group = members.filter(m => m.slug === slug);
        const count = side => group.filter(m => [ ...projection.places.common.items, ...projection.places[side].items ].some(p => p.id === m.placeId)).length;
        return {slug,name:group[0].name,total:group.length,mine:count('mine'),theirs:count('theirs')};
      });
    }
    await compare()
      .expect('Cache-Control', 'private, no-store')
      .expect(200, expected);
    await read(peer).expect(200);
    const rel = (who, target, suffix = '') =>
      http
        .post('/me/relationships/' + target + suffix)
        .set('Authorization', 'Bearer ' + who);
    await rel(peer, name).expect(204);
    assert.equal((await read(peer)).body.relationship, 'outgoing');
    await compare().expect(200, expected);
    await privacy('FRIENDS');
    await compare().expect(404);
    await read(peer).expect(404);
    await read().expect(404);
    await rel(owner, peer, '/accept').expect(204);
    await compare().expect(200, friendsExpected);
    const friendPages = [
      ...(await read(peer)).body.trips,
      ...(await read(peer, 12)).body.trips,
    ];
    assert.equal(friendPages.length, 14);
    assert.ok(friendPages.some((t) => t.title === 'friends'));
    assert.ok(
      friendPages.every((t) => ['friends', 'started'].includes(t.title)),
    );
    await privacy('PRIVATE');
    await compare().expect(404);
    await read(peer).expect(404);
    await privacy('PUBLIC');
    for (const [actor, target] of [
      [owner, peer],
      [peer, name],
    ]) {
      const path = '/me/blocks/' + target;
      await http
        .put(path)
        .set('Authorization', 'Bearer ' + actor)
        .expect(204);
      await compare().expect(404);
      signed.length = 0;
      await read(peer).expect(404);
      assert.deepEqual(signed, []);
      await http
        .delete(path)
        .set('Authorization', 'Bearer ' + actor)
        .expect(204);
    }
    const { rows: cities } = await sql.query('SELECT id,"wikidataId" FROM public.city WHERE "wikidataId" IS NOT NULL ORDER BY name,id OFFSET 7 LIMIT 7');
    assert.equal(cities.length,7);
    for (const city of cities) {
      await db.orm.public.TripCity.create({tripId:mine.id,cityId:city.id});
      availablePhotos.set(city.wikidataId,{thumbnailUrl:'/test/'+city.wikidataId,attributionUrl:'/credits',attributionText:'Test'});
    }
    const expanded = (await compare().expect(200)).body;
    for (const city of cities) assert.deepEqual(expanded.images['cities:'+city.id],availablePhotos.get(city.wikidataId));
  } finally {
    for (const link of ["tripCity","tripCountry","tripPlace"]) {
      await sql.query('DELETE FROM public."'+link+'" WHERE "tripId" IN (SELECT id FROM public.trip WHERE "userId"=ANY($1::text[]))',[[owner,peer]]);
    }
    await sql.query('DELETE FROM public.trip WHERE "userId"=ANY($1::text[])', [
      [owner, peer],
    ]);
    await sql.query('DELETE FROM public."user" WHERE id=ANY($1::text[])', [
      [owner, peer],
    ]);
    await sql.end();
    await app.close();
  }
});
