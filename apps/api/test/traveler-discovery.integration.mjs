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

test('authenticated prefix discovery pages only unblocked public identities', async () => {
  const module = await Test.createTestingModule({ imports: [RelationshipsModule] })
    .overrideProvider(SupabaseAuthService)
    .useValue({ verifyAccessToken: async token => ({ id: token }) })
    .overrideProvider(UsersService)
    .useValue({ resolveOrCreateUser: async identity => identity })
    .compile();
  const app = module.createNestApplication();
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
  const prefix = 'd' + randomUUID().slice(0, 8) + '_';
  const rows = Array.from({ length: 17 }, (_, index) => ({
    id: randomUUID(), username: prefix + String(index).padStart(2, '0'),
  }));
  rows[16].username = prefix.slice(0, -1) + 'x16';
  const viewer = rows[0].id;
  await sql.connect();
  try {
    await app.init();
    for (const [i, row] of rows.entries()) {
      await db.orm.public.User.create({ ...row, email: row.id + '@example.invalid',
        profileVisibility: i === 1 ? 'PRIVATE' : i === 2 ? 'FRIENDS' : 'PUBLIC' });
    }
    const http = request(app.getHttpServer());
    const auth = { Authorization: 'Bearer ' + viewer };
    const search = (q, after) => http.get('/me/travelers').set(auth).query({ q, after });
    await http.get('/me/travelers').query({ q: prefix }).expect(401);
    for (const q of ['', 'ab', '%__']) await search(q).expect(400);
    await search(prefix, 'other').expect(400);
    for (const [blockerId, blockedId] of [[viewer, rows[3].id], [rows[4].id, viewer]])
      await db.orm.public.UserBlock.create({ blockerId, blockedId });
    for (const row of rows.slice(0, 5)) {
      assert.deepEqual((await search(row.username).expect(200)).body, { items: [], nextAfter: null });
    }
    const first = (await search(' ' + prefix.toUpperCase() + ' ')
      .expect('Cache-Control', 'private, no-store').expect(200)).body;
    const identities = rows.slice(5, 16).map(({ username }) => ({ username, avatarUrl: null }));
    assert.deepEqual(first, { items: identities.slice(0, 10), nextAfter: identities[9].username });
    assert.deepEqual((await search(prefix, first.nextAfter).expect(200)).body,
      { items: identities.slice(10), nextAfter: null });
    const found = first.items[0].username;
    await http.get('/profiles/' + found).set(auth).expect(200);
    await http.post('/me/relationships/' + found).set(auth).expect(204);
    assert.equal((await http.get('/profiles/' + found).set(auth).expect(200)).body.relationship, 'outgoing');
  } finally {
    await sql.query('DELETE FROM public."user" WHERE id=ANY($1::text[])', [rows.map(row => row.id)]);
    await sql.end();
    await app.close();
  }
});
