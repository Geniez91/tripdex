import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import pg from 'pg';
import { db } from '../dist/prisma/db.js';
import { RelationshipsModule } from '../dist/relationships/relationships.module.js';
import { RelationshipsRepository } from '../dist/relationships/relationships.repository.js';
import { SupabaseAuthService } from '../dist/auth/supabase-auth.service.js';
import { UsersService } from '../dist/users/users.service.js';

test('HTTP consent, concurrent pair changes, blocks and persisted Trip read permissions', async () => {
  const ids = [randomUUID(), randomUUID()];
  const names = ids.map((id) => 'm9_' + id.slice(0, 8));
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await sql.connect();
  const module = await Test.createTestingModule({
    imports: [RelationshipsModule],
  })
    .overrideProvider(SupabaseAuthService)
    .useValue({ verifyAccessToken: async (token) => ({ token }) })
    .overrideProvider(UsersService)
    .useValue({
      resolveOrCreateUser: async ({ token }) => ({
        id: ids[Number(token)],
        username: names[Number(token)],
      }),
    })
    .compile();
  const app = module.createNestApplication();
  const trip = randomUUID();
  try {
    await app.init();
    const http = request(app.getHttpServer());
    const repo = module.get(RelationshipsRepository);
    const from = (actor, method, path) =>
      http[method]('/me/' + path).set('Authorization', 'Bearer ' + actor);
    const rel = (actor, method, suffix = '') =>
      from(actor, method, 'relationships/' + names[1 - actor] + suffix);
    const block = (actor, method) =>
      from(actor, method, 'blocks/' + names[1 - actor]);
    const privacy = (actor, value) =>
      from(actor, 'put', 'profile-visibility').send({
        profileVisibility: value,
        userId: ids[1 - actor],
      });
    for (let i = 0; i < 2; i++)
      await db.orm.public.User.create({
        id: ids[i],
        username: names[i],
        email: ids[i] + '@example.invalid',
      });
    await db.orm.public.Trip.create({
      id: trip,
      userId: ids[0],
      title: 'Fixture',
      visibility: 'friends',
      startDate: '2040-01-02T00:00:00Z',
    });
    const read = (day = '2040-01-02') => repo.mayReadTrip(ids[1], trip, day);
    for (const [method, path] of [
      ['get', 'relationships'],
      ['post', 'relationships/x'],
      ['post', 'relationships/x/accept'],
      ['delete', 'relationships/x'],
      ['get', 'blocks'],
      ['put', 'blocks/x'],
      ['delete', 'blocks/x'],
      ['get', 'profile-visibility'],
      ['put', 'profile-visibility'],
    ])
      await http[method]('/me/' + path).expect(401);
    await privacy(0, 'PUBLIC').expect(204);
    await from(1, 'get', 'profile-visibility').expect(200, {
      profileVisibility: 'PRIVATE',
    });
    await privacy(0, 'INVALID').expect(400);
    await from(0, 'post', 'relationships/' + names[0]).expect(400);
    await from(0, 'put', 'blocks/' + names[0]).expect(400);
    const requests = await Promise.all([rel(0, 'post'), rel(1, 'post')]);
    assert.deepEqual(requests.map((r) => r.status).sort(), [204, 409]);
    const sender = requests[0].status === 204 ? 0 : 1;
    const recipient = 1 - sender;
    await rel(sender, 'post').expect(409);
    await rel(sender, 'post', '/accept').expect(403);
    assert.equal(await read(), false);
    await from(sender, 'get', 'relationships').expect(200, {
      incoming: [],
      outgoing: [names[recipient]],
      friends: [],
    });
    await from(recipient, 'get', 'relationships')
      .expect('Cache-Control', 'private, no-store')
      .expect(200, { incoming: [names[sender]], outgoing: [], friends: [] });
    await rel(recipient, 'delete').expect(204);
    await rel(recipient, 'post', '/accept').expect(409);
    await rel(0, 'post').expect(204);
    await rel(0, 'delete').expect(204);
    await rel(0, 'post').expect(204);
    await rel(1, 'post', '/accept').expect(204);
    await from(1, 'get', 'relationships').expect(200, {
      incoming: [],
      outgoing: [],
      friends: [names[0]],
    });
    assert.equal(await read(), true);
    assert.equal(await read('2040-01-01'), false);
    await privacy(0, 'PRIVATE').expect(204);
    assert.equal(await read(), false);
    await privacy(0, 'FRIENDS').expect(204);
    await db.orm.public.Trip.where({ id: trip }).update({
      visibility: 'public',
    });
    assert.equal(await read(), true);
    await rel(0, 'delete').expect(204);
    assert.equal(await read(), false);
    await privacy(0, 'PUBLIC').expect(204);
    for (const actor of [0, 1]) {
      await rel(0, 'post').expect(204);
      if (actor === 1) await rel(1, 'post', '/accept').expect(204);
      await block(actor, 'put').expect(204);
      await from(actor, 'get', 'blocks').expect(200, [names[1 - actor]]);
      await from(1 - actor, 'get', 'blocks').expect(200, []);
      assert.equal(await read(), false);
      for (const i of [0, 1]) {
        await rel(i, 'post').expect(404);
        await rel(i, 'post', '/accept').expect(404);
      }
      await block(actor, 'delete').expect(204);
      await from(actor, 'get', 'relationships').expect(200, {
        incoming: [],
        outgoing: [],
        friends: [],
      });
    }
    await rel(0, 'post').expect(204);
    const [accept] = await Promise.all([
      rel(1, 'post', '/accept'),
      rel(0, 'delete').expect(204),
    ]);
    assert.ok([204, 409].includes(accept.status));
    await from(0, 'get', 'relationships').expect(200, {
      incoming: [],
      outgoing: [],
      friends: [],
    });
    // Independent connections racing a block and request must leave only a block.
    const [, r] = await Promise.all([
      block(1, 'put').expect(204),
      rel(0, 'post'),
    ]);
    assert.ok([204, 404].includes(r.status));
    await from(0, 'get', 'relationships').expect(200, {
      incoming: [],
      outgoing: [],
      friends: [],
    });
    for (const table of ['relationship', 'userBlock'])
      for (const role of ['anon', 'authenticated']) {
        const {
          rows: [rights],
        } = await sql.query(
          "SELECT has_table_privilege($1,$2,'INSERT, UPDATE, DELETE, SELECT') AS access",
          [role, 'public."' + table + '"'],
        );
        assert.equal(rights.access, false);
      }
  } finally {
    await sql.query('DELETE FROM public.trip WHERE id=$1', [trip]);
    await sql.query('DELETE FROM public."user" WHERE id=ANY($1::text[])', [
      ids,
    ]);
    await sql.end();
    await app.close();
  }
});
