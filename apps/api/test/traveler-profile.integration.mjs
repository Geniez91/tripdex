import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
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
  const module = await Test.createTestingModule({
    imports: [RelationshipsModule],
  })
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
        title,
      });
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
    await read(peer).expect(200);
    const rel = (who, target, suffix = '') =>
      http
        .post('/me/relationships/' + target + suffix)
        .set('Authorization', 'Bearer ' + who);
    await rel(peer, name).expect(204);
    assert.equal((await read(peer)).body.relationship, 'outgoing');
    await privacy('FRIENDS');
    await read(peer).expect(404);
    await read().expect(404);
    await rel(owner, peer, '/accept').expect(204);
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
      signed.length = 0;
      await read(peer).expect(404);
      assert.deepEqual(signed, []);
      await http
        .delete(path)
        .set('Authorization', 'Bearer ' + actor)
        .expect(204);
    }
  } finally {
    await sql.query('DELETE FROM public.trip WHERE "userId"=$1', [owner]);
    await sql.query('DELETE FROM public."user" WHERE id=ANY($1::text[])', [
      [owner, peer],
    ]);
    await sql.end();
    await app.close();
  }
});
