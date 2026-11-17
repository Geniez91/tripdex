import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DatabaseService } from '../dist/prisma/database.service.js';
import { PreferencesModule } from '../dist/preferences/preferences.module.js';
import { SupabaseAuthService } from '../dist/auth/supabase-auth.service.js';
import { UsersService } from '../dist/users/users.service.js';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { db } from '../dist/prisma/db.js';
import { PreferencesRepository } from '../dist/preferences/preferences.repository.js';

test('personal preferences enforce factual activation and preserve concurrent partial writes on PostgreSQL', async () => {
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await sql.connect();
  const repo = new PreferencesRepository({ client: db });
  const [owner, other, city, place, unrelated, todayTrip, futureTrip, otherTrip] =
    Array.from({ length: 8 }, () => randomUUID());
  const today = '2026-11-17';
  const tripIds = [todayTrip, futureTrip, otherTrip];
  const { rows: [country] } = await sql.query("SELECT id FROM public.country WHERE iso2 = 'US'");
  assert.ok(country);
  try {
    await sql.query('INSERT INTO public."user" (id,email,username,"updatedAt") VALUES ($1,$2,$1,now()),($3,$4,$3,now())',
      [owner, owner+'@example.invalid', other, other+'@example.invalid']);
    await sql.query('INSERT INTO public.city (id,"countryId",name,slug,latitude,longitude,"updatedAt") VALUES ($1,$2,$1,$1,0,0,now())',
      [city, country.id]);
    await sql.query('INSERT INTO public.place (id,"countryId","cityId",name,latitude,longitude,"updatedAt") VALUES ($1,$3,$4,$1,0,0,now()),($2,$3,$4,$2,0,0,now())',
      [place, unrelated, country.id, city]);
    await sql.query(`INSERT INTO public.trip (id,"userId",title,"startDate",visibility,"updatedAt")
      VALUES ($1,$4,'Today','2026-11-17T00:00:00Z','private',now()),
        ($2,$4,'Future','2026-11-18T00:00:00Z','private',now()),
        ($3,$5,'Other','2026-11-16T00:00:00Z','public',now())`, [...tripIds, owner, other]);
    await sql.query('INSERT INTO public."tripCountry" ("tripId","countryId",position) VALUES ($1,$2,0)', [todayTrip, country.id]);
    await sql.query('INSERT INTO public."tripPlace" ("tripId","placeId") VALUES ($1,$4),($2,$5),($3,$5)',
      [...tripIds, place, unrelated]);

    assert.equal(await repo.patch(owner,'cities',city,{favorite:true,wantToGo:true},today),'visit-required');
    assert.equal(await repo.patch(owner,'places',unrelated,{favorite:true},today),'visit-required');
    assert.deepEqual(await repo.forOwner(owner), {countries:[],cities:[],places:[]});
    assert.deepEqual(await repo.patch(owner,'countries',country.id,{favorite:true},today), {favorite:true,wantToGo:false});
    await sql.query('INSERT INTO public."tripCity" ("tripId","cityId") VALUES ($1,$2)', [todayTrip, city]);
    assert.deepEqual(await repo.patch(owner,'cities',city,{favorite:true},today), {favorite:true,wantToGo:false});
    assert.deepEqual(await repo.patch(owner,'places',unrelated,{wantToGo:true},today), {favorite:false,wantToGo:true});

    await Promise.all([
      repo.patch(owner,'places',place,{favorite:true},today),
      repo.patch(owner,'places',place,{wantToGo:true},today),
    ]);
    const nest = await Test.createTestingModule({ imports: [PreferencesModule] })
      .overrideProvider(DatabaseService)
      .useValue({ client: db })
      .overrideProvider(SupabaseAuthService)
      .useValue({ verifyAccessToken: async () => ({ supabaseAuthId: owner, email: owner + '@example.invalid' }) })
      .overrideProvider(UsersService)
      .useValue({ resolveOrCreateUser: async () => ({ id: owner }) })
      .compile();
    const app = nest.createNestApplication();
    await app.init();
    try {
      const endpoint = '/me/preferences';
      const http = request(app.getHttpServer());
      await http.get(endpoint).expect(401);
      await http.get(endpoint).set('Authorization', 'Bearer test-token')
        .expect(200).expect('Cache-Control', 'private, no-store')
        .expect(await repo.forOwner(owner));
      await http.patch(endpoint + '/places/' + place).set('Authorization', 'Bearer test-token')
        .send({ wantToGo: false }).expect(200)
        .expect({ kind: 'places', entityId: place, favorite: true, wantToGo: false });
      await http.patch(endpoint + '/places/' + place).set('Authorization', 'Bearer test-token')
        .send({ wantToGo: true }).expect(200)
        .expect({ kind: 'places', entityId: place, favorite: true, wantToGo: true });
    } finally {
      await app.close();
    }
    const state = await repo.forOwner(owner);
    assert.ok(state.places.some((entry) => entry.entityId === place && entry.favorite && entry.wantToGo));
    assert.deepEqual(await repo.forOwner(other), {countries:[],cities:[],places:[]});
    await assert.rejects(sql.query('INSERT INTO public."userPlacePreference" ("userId","placeId",favorite,"wantToGo") VALUES ($1,$2,true,true)', [owner, place]), {code:'23505'});
    await assert.rejects(sql.query('INSERT INTO public."userPlacePreference" ("userId","placeId",favorite,"wantToGo") VALUES ($1,$2,false,false)', [other, place]), {code:'23514'});
    await assert.rejects(sql.query('INSERT INTO public."userPlacePreference" ("userId","placeId",favorite,"wantToGo") VALUES ($1,$2,false,true)', [other, city]), {code:'23503'});

    await sql.query('DELETE FROM public."tripPlace" WHERE "tripId"=$1 AND "placeId"=$2',[todayTrip,place]);
    await assert.rejects(sql.query('DELETE FROM public.place WHERE id=$1',[place]), {code:'23503'});
    assert.deepEqual(await repo.patch(owner,'places',place,{favorite:true},today), {favorite:true,wantToGo:true});
    assert.deepEqual(await repo.patch(owner,'places',place,{wantToGo:false},today), {favorite:true,wantToGo:false});
    assert.deepEqual(await repo.patch(owner,'places',place,{favorite:false},today), {favorite:false,wantToGo:false});
    assert.ok(!(await repo.forOwner(owner)).places.some((entry) => entry.entityId === place));
    const links = await sql.query('SELECT count(*)::int AS count FROM public."tripPlace" WHERE "tripId"=ANY($1)', [tripIds]);
    assert.equal(links.rows[0].count,2);
    await repo.patch(other,'places',place,{wantToGo:true},today);
    await sql.query('DELETE FROM public."tripPlace" WHERE "tripId"=$1', [otherTrip]);
    await sql.query('DELETE FROM public.trip WHERE id=$1', [otherTrip]);
    await sql.query('DELETE FROM public."user" WHERE id=$1', [other]);
    assert.deepEqual(await repo.forOwner(other), {countries:[],cities:[],places:[]});
  } finally {
    try {
      for (const table of ['tripPlace','tripCity','tripCountry']) {
        await sql.query('DELETE FROM public."' + table + '" WHERE "tripId"=ANY($1)', [tripIds]);
      }
      await sql.query('DELETE FROM public.trip WHERE id=ANY($1)',[tripIds]);
      await sql.query('DELETE FROM public."user" WHERE id=ANY($1)',[[owner,other]]);
      await sql.query('DELETE FROM public.place WHERE id=ANY($1)',[[place,unrelated]]);
      await sql.query('DELETE FROM public.city WHERE id=$1',[city]);
    } finally {
      await Promise.all([sql.end(),db.close()]);
    }
  }
});

test('Supabase client roles cannot directly read or mutate preference tables', async () => {
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await sql.connect();
  try {
    for (const role of ['anon', 'authenticated']) {
      for (const [table, entity] of [
        ['userCountryPreference', 'countryId'],
        ['userCityPreference', 'cityId'],
        ['userPlacePreference', 'placeId'],
      ]) {
        const relation = 'public."' + table + '"';
        for (const [operation, statement] of [
          ['SELECT', 'SELECT * FROM ' + relation],
          ['INSERT', 'INSERT INTO ' + relation + ' ("userId","' + entity + '",favorite,"wantToGo") VALUES (NULL,NULL,true,false)'],
          ['UPDATE', 'UPDATE ' + relation + ' SET favorite=true'],
          ['DELETE', 'DELETE FROM ' + relation],
        ]) {
          await sql.query('BEGIN');
          try {
            await sql.query('SET LOCAL ROLE ' + role);
            await assert.rejects(sql.query('EXPLAIN ' + statement), { code: '42501' },
              role + ' must be denied ' + operation + ' on ' + table);
          } finally {
            await sql.query('ROLLBACK');
          }
        }
      }
    }
  } finally {
    await sql.end();
  }
});
