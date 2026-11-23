import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import pg from 'pg';
import { db } from '../dist/prisma/db.js';
import { TripRepository } from '../dist/trips/repositories/trip.repository.js';
import { DatabaseService } from '../dist/prisma/database.service.js';
import { ActivityModule } from '../dist/activity/activity.module.js';
import { SupabaseAuthService } from '../dist/auth/supabase-auth.service.js';
import { UsersService } from '../dist/users/users.service.js';
import { TripCoversService } from '../dist/trips/trip-covers.service.js';

test('owner observations, versioned factual completions and authorized friends feed', async () => {
  const owner = randomUUID(),
    viewer = randomUUID(),
    collection = randomUUID();
  const places = Array.from({ length: 101 }, () => randomUUID());
  const signed = [];
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await sql.connect();
  const module = await Test.createTestingModule({ imports: [ActivityModule] })
    .overrideProvider(SupabaseAuthService)
    .useValue({ verifyAccessToken: async (token) => ({ id: token }) })
    .overrideProvider(UsersService)
    .useValue({ resolveOrCreateUser: async (identity) => identity })
    .overrideProvider(TripCoversService)
    .useValue({
      readUrl: async (_owner, id) => {
        signed.push(id);
        return null;
      },
    })
    .compile();
  const app = module.createNestApplication();
  try {
    await app.init();
    const http = request(app.getHttpServer());
    const get = (id, path) =>
      http.get(path).set('Authorization', 'Bearer ' + id);
    for (const id of [owner, viewer])
      await db.orm.public.User.create({
        id,
        username: id,
        email: id + '@example.invalid',
        profileVisibility: 'FRIENDS',
      });
    const {
      rows: [country],
    } = await sql.query('SELECT id FROM public.country ORDER BY id LIMIT 1');
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    const trip = async (offset, visibility, title) =>
      db.orm.public.Trip.create({
        userId: owner,
        startDate: new Date(+day + offset * 86400000).toISOString(),
        title,
        visibility,
      });
    const yesterday = await trip(-1, 'private', 'Hier'),
      today = await trip(0, 'friends', 'Aujourd’hui'),
      future = await trip(1, 'public', 'Demain');
    await db.orm.public.TripCountry.create({
      tripId: yesterday.id,
      countryId: country.id,
      position: 0,
    });
    // Same undated representation as the migration for a pre-tracking unlock.
    await db.orm.public.AchievementObservation.create({
      userId: owner,
      code: 'PREMIER_VOYAGE',
    });
    await db.orm.public.Collection.create({
      id: collection,
      slug: collection,
      name: 'Collection fixture',
      inclusionRule: 'Fixture',
    });
    await sql.query(
      'INSERT INTO public.place(id,name,"countryId",latitude,longitude,"updatedAt") SELECT id,id,$2,0,0,now() FROM unnest($1::text[]) id',
      [places, country.id],
    );
    const members = (ids, offset) =>
      sql.query(
        'INSERT INTO public."collectionMember" ("collectionId","placeId",position) SELECT $1,id,n+$3::int FROM unnest($2::text[]) WITH ORDINALITY AS p(id,n)',
        [collection, ids, offset],
      );
    const visit = (ids) =>
      sql.query(
        'INSERT INTO public."tripPlace" ("tripId","placeId") SELECT $1,id FROM unnest($2::text[]) id',
        [today.id, ids],
      );
    await members(places.slice(0, 100), 0);
    await visit(places.slice(0, 99));
    const timeline = async () =>
      (
        await get(owner, '/me/activity')
          .expect('Cache-Control', 'private, no-store')
          .expect(200)
      ).body.items;
    await http.get('/me/activity').expect(401);
    const first = await timeline();
    assert.deepEqual(
      first
        .filter((x) => x.kind === 'TRIP_STARTED')
        .map((x) => [x.id, x.date.slice(0, 10)]),
      [today, yesterday].map((t) => [t.id, t.startDate.slice(0, 10)]),
    );
    assert.ok(!first.some((x) => x.id === 'PREMIER_VOYAGE'));
    const unlock = first.find((x) => x.id === 'PREMIER_PAS');
    assert.ok(unlock);
    assert.ok(Math.abs(Date.now() - Date.parse(unlock.date)) < 120000);
    const completions = (items) =>
      items.filter((x) => x.kind === 'COLLECTION_COMPLETED');
    assert.equal(completions(first).length, 0);
    await visit([places[99]]);
    const full = completions(await timeline());
    assert.equal(full.length, 1);
    assert.deepEqual(completions(await timeline()), full);
    await members([places[100]], 100);
    assert.deepEqual(completions(await timeline()), full);
    await visit([places[100]]);
    assert.equal(completions(await timeline()).length, 2);
    const trips = new TripRepository(module.get(DatabaseService));
    await trips.removePlace(today.id, places[0], owner);
    const remaining = await sql.query('SELECT version FROM public."collectionMilestone" WHERE "userId"=$1', [owner]);
    assert.equal(remaining.rowCount, 0);
    assert.equal(completions(await timeline()).length, 0);
    assert.deepEqual(
      (await timeline()).filter((x) => x.id === 'PREMIER_PAS'),
      [unlock],
    );
    const [a, b] = [owner, viewer].sort();
    await db.orm.public.Relationship.create({
      firstUserId: a,
      secondUserId: b,
      requesterId: viewer,
      status: 'PENDING',
    });
    const feed = async () =>
      (
        await get(viewer, '/me/activity/friends')
          .expect('Cache-Control', 'private, no-store')
          .expect(200)
      ).body.items;
    const detail = (id) => get(viewer, '/me/activity/friends/' + id);
    assert.deepEqual(await feed(), []);
    assert.deepEqual(signed, []);
    await db.orm.public.Relationship.where({
      firstUserId: a,
      secondUserId: b,
    }).update({ status: 'ACCEPTED' });
    const visible = await feed();
    assert.deepEqual(
      visible.map((x) => [x.kind, x.id]),
      [['TRIP_STARTED', today.id]],
    );
    assert.deepEqual(signed, [today.id]);
    await detail(today.id).expect(200);
    await detail(future.id).expect(404);
    await detail(yesterday.id).expect(404);
    for (const [blocker, blocked] of [
      [owner, viewer],
      [viewer, owner],
    ]) {
      await db.orm.public.UserBlock.create({
        blockerId: blocker,
        blockedId: blocked,
      });
      signed.length = 0;
      assert.deepEqual(await feed(), []);
      await detail(today.id).expect(404);
      assert.deepEqual(signed, []);
      await sql.query(
        'DELETE FROM public."userBlock" WHERE "blockerId"=$1 AND "blockedId"=$2',
        [blocker, blocked],
      );
    }
    await db.orm.public.User.where({ id: owner }).update({
      profileVisibility: 'PRIVATE',
    });
    assert.deepEqual(await feed(), []);
    assert.deepEqual(signed, []);
    for (const table of ['achievementObservation', 'collectionMilestone'])
      for (const role of ['anon', 'authenticated'])
        assert.equal(
          (
            await sql.query(
              "SELECT has_table_privilege($1,$2,'INSERT, UPDATE, DELETE, SELECT') AS allowed",
              [role, 'public."' + table + '"'],
            )
          ).rows[0].allowed,
          false,
        );
  } finally {
    for (const link of ['tripPlace', 'tripCountry'])
      await sql.query(
        'DELETE FROM public."' +
          link +
          '" WHERE "tripId" IN (SELECT id FROM public.trip WHERE "userId"=$1)',
        [owner],
      );
    await sql.query('DELETE FROM public.trip WHERE "userId"=$1', [owner]);
    await sql.query('DELETE FROM public.collection WHERE id=$1', [collection]);
    await sql.query('DELETE FROM public.place WHERE id=ANY($1::text[])', [
      places,
    ]);
    await sql.query('DELETE FROM public."user" WHERE id=ANY($1::text[])', [
      [owner, viewer],
    ]);
    await sql.end();
    await app.close();
  }
});
