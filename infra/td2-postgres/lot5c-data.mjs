import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { requireSafe } from './guard.mjs';

const historicalTables = [
  'country', 'city', 'user', 'trip', 'tripCountry', 'tripCity',
  'photoContest', 'photoContestSubmission', 'photoContestVote',
];
const protectedTables = [
  'achievementObservation', 'collectionMilestone', 'photoContestSubmission', 'photoContestVote',
  'relationship', 'trip', 'tripCity', 'tripCountry', 'tripPlace', 'user', 'userBlock',
  'userCityPreference', 'userCountryPreference', 'userPlacePreference',
];
const fixtureTime = '2020-01-01T00:00:00Z';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const identifier = value => '"' + value.replaceAll('"', '""') + '"';

async function transaction(client, statement, operation) {
  await client.query(statement);
  try {
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    const result = await operation();
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function rows(client, sql, values) {
  return (await client.query(sql, values)).rows;
}

async function snapshot(client, tables, exclusions = {}) {
  const result = {};
  for (const table of tables) {
    const data = await rows(client, `SELECT to_jsonb(t) - $1::text[] AS record
      FROM public.${identifier(table)} t ORDER BY (to_jsonb(t) - $1::text[])::text COLLATE "C"`, [exclusions[table] ?? []]);
    result[table] = { count: data.length, hash: digest(data) };
  }
  return result;
}

export async function installUpgradeFixtures(client, { baselineHash, targetHash }) {
  return transaction(client, 'BEGIN', async () => {
    const empty = await snapshot(client, historicalTables);
    requireSafe(Object.values(empty).every(table => table.count === 0), 'HISTORICAL_FIXTURES_REQUIRE_EMPTY_TABLES');
    await client.query(`
      INSERT INTO public.country (id, iso2, iso3, name, slug, "continentCode", "createdAt", "updatedAt") VALUES
        ('td2-fr','FR','FRA','France','france','EU',$1,$1),
        ('td2-jp','JP','JPN','Japan','japan','AS',$1,$1)`, [fixtureTime]);
    await client.query(`
      INSERT INTO public.city (id, "countryId", name, slug, latitude, longitude, "createdAt", "updatedAt")
      VALUES ('td2-fixture-city','td2-fr','Fictional TD2 city','td2-fixture-city',48,2,$1,$1)`, [fixtureTime]);
    await client.query(`
      INSERT INTO public."user" (id, email, username, "residenceCountryId", "createdAt", "updatedAt") VALUES
        ('td2-alice','td2-alice@example.invalid','td2-alice','td2-fr',$1,$1),
        ('td2-bob','td2-bob@example.invalid','td2-bob','td2-jp',$1,$1)`, [fixtureTime]);
    await client.query(`
      INSERT INTO public.trip (id, "userId", title, "startDate", "endDate", visibility, "coverStoragePath", "createdAt", "updatedAt") VALUES
        ('td2-first','td2-alice','Fictional multi-country trip',$1,'2020-01-04T00:00:00Z','public','td2/fixture.webp',$1,$1),
        ('td2-revisit','td2-alice','Fictional revisit','2020-02-01T00:00:00Z','2020-02-02T00:00:00Z','private',NULL,$1,$1),
        ('td2-future','td2-bob','Fictional future trip','2099-12-01T00:00:00Z',NULL,'public',NULL,$1,$1)`, [fixtureTime]);
    await client.query(`
      INSERT INTO public."tripCountry" ("tripId","countryId",position,"arrivalDate","departureDate") VALUES
        ('td2-first','td2-fr',0,$1,'2020-01-02T00:00:00Z'),
        ('td2-first','td2-jp',1,'2020-01-03T00:00:00Z','2020-01-04T00:00:00Z'),
        ('td2-revisit','td2-fr',0,'2020-02-01T00:00:00Z','2020-02-02T00:00:00Z'),
        ('td2-future','td2-jp',0,NULL,NULL)`, [fixtureTime]);
    await client.query(`
      INSERT INTO public."tripCity" ("tripId","cityId","arrivalDate","departureDate")
      VALUES ('td2-first','td2-fixture-city',$1,'2020-01-02T00:00:00Z')`, [fixtureTime]);
    await client.query(`
      INSERT INTO public."photoContest" (id,"countryId","startsAt","endsAt",status,"createdAt")
      VALUES ('td2-contest','td2-fr','2020-01-05T00:00:00Z','2020-01-12T00:00:00Z','CLOSED',$1)`, [fixtureTime]);
    await client.query(`
      INSERT INTO public."photoContestSubmission" (id,"contestId","userId","tripId","coverStoragePath","createdAt")
      VALUES ('td2-entry','td2-contest','td2-alice','td2-first','td2/fixture.webp',$1)`, [fixtureTime]);
    await client.query(`
      INSERT INTO public."photoContestVote" (id,"contestId","userId","submissionId","createdAt")
      VALUES ('td2-vote','td2-contest','td2-bob','td2-entry',$1)`, [fixtureTime]);
    await client.query(`UPDATE public."photoContest" SET "winnerSubmissionId"='td2-entry' WHERE id='td2-contest'`);
    const evidence = await snapshot(client, historicalTables);
    await client.query('CREATE SCHEMA td2_validation AUTHORIZATION td2_owner');
    await client.query('CREATE TABLE td2_validation.fixture_snapshot (baseline text PRIMARY KEY, target text NOT NULL, evidence jsonb NOT NULL)');
    await client.query('INSERT INTO td2_validation.fixture_snapshot VALUES ($1,$2,$3)', [baselineHash, targetHash, evidence]);
    return { before: evidence };
  });
}

const progressionTables = ['collection', 'collectionMember', 'place', 'placeProviderMapping', 'tripPlace'];

export async function installProgressionFixtures(client) {
  return transaction(client, 'BEGIN', async () => {
    const empty = await snapshot(client, progressionTables);
    requireSafe(Object.values(empty).every(table => table.count === 0), 'PROGRESSION_FIXTURES_REQUIRE_EMPTY_TABLES');
    await client.query(`
      INSERT INTO public.place (id,"countryId","cityId",name,latitude,longitude,"createdAt","updatedAt")
      VALUES ('td2-visited-place','td2-fr','td2-fixture-city','Fictional visited place',48,2,$1,$1),
        ('td2-future-place','td2-jp',NULL,'Fictional future place',35,139,$1,$1)`, [fixtureTime]);
    await client.query(`INSERT INTO public."placeProviderMapping" (provider,"externalId","placeId","createdAt")
      VALUES ('geoapify','td2-synthetic-place','td2-visited-place',$1)`, [fixtureTime]);
    await client.query(`INSERT INTO public."tripPlace" ("tripId","placeId") VALUES
      ('td2-first','td2-visited-place'),('td2-future','td2-future-place')`);
    await client.query(`INSERT INTO public.collection (id,slug,name,"inclusionRule") VALUES
      ('td2-completed','td2-completed','TD2 completed fixture','Explicit actual visit'),
      ('td2-future-only','td2-future-only','TD2 future fixture','Explicit actual visit')`);
    await client.query(`INSERT INTO public."collectionMember" ("collectionId","placeId",position) VALUES
      ('td2-completed','td2-visited-place',0),('td2-future-only','td2-future-place',0)`);
    const evidence = await snapshot(client, progressionTables);
    await client.query('CREATE TABLE td2_validation.progression_snapshot (evidence jsonb NOT NULL)');
    await client.query('INSERT INTO td2_validation.progression_snapshot VALUES ($1)', [evidence]);
    return { before: evidence };
  });
}

export async function verifyUpgradePreservation(client, { baselineHash, targetHash }) {
  return transaction(client, 'BEGIN READ ONLY', async () => {
    const [receipt] = await rows(client, 'SELECT evidence FROM td2_validation.fixture_snapshot WHERE baseline=$1 AND target=$2', [baselineHash, targetHash]);
    requireSafe(receipt, 'HISTORICAL_FIXTURE_SNAPSHOT_MISSING');
    const actual = await snapshot(client, historicalTables, { city: ['wikidataId'], user: ['profileVisibility'] });
    requireSafe(historicalTables.every(table =>
      receipt.evidence[table]?.hash === actual[table].hash && receipt.evidence[table].count === actual[table].count
    ), 'HISTORICAL_FIXTURE_CHANGED');
    const [newFields] = await rows(client, `SELECT
      (SELECT bool_and("profileVisibility"='PRIVATE') FROM public."user") AS "privateProfiles",
      (SELECT bool_and("wikidataId" IS NULL) FROM public.city) AS "unassignedWikidata"`);
    requireSafe(newFields.privateProfiles && newFields.unassignedWikidata, 'UPGRADE_DEFAULTS_REJECTED');
    const observations = await rows(client, `SELECT "userId",code,"observedAt"
      FROM public."achievementObservation" ORDER BY "userId",code COLLATE "C"`);
    const expected = {
      'td2-alice': ['DEJA_VU','NOUVEAU_CONTINENT','PHOTOGRAPHE_TRIPDEX','PREMIER_PAS','PREMIER_VOYAGE','PREMIERS_PAS_ASIE','PREMIERS_PAS_EUROPE'],
      'td2-bob': ['LA_VOIX_DU_VOYAGEUR'],
    };
    const expectedPairs = Object.entries(expected).flatMap(([user, codes]) => codes.sort().map(code => [user, code]));
    requireSafe(observations.every(row => row.observedAt === null) &&
      digest(observations.map(row => [row.userId, row.code])) === digest(expectedPairs), 'ACHIEVEMENT_BACKFILL_REJECTED');
    const [progression] = await rows(client, 'SELECT evidence FROM td2_validation.progression_snapshot');
    requireSafe(progression, 'PROGRESSION_FIXTURE_SNAPSHOT_MISSING');
    const currentProgression = await snapshot(client, progressionTables);
    requireSafe(progressionTables.every(table =>
      progression.evidence[table]?.hash === currentProgression[table].hash &&
      progression.evidence[table].count === currentProgression[table].count), 'PROGRESSION_FIXTURE_CHANGED');
    const milestones = await rows(client, `SELECT "userId","collectionId",version,"memberIds",name,"observedAt"
      FROM public."collectionMilestone"`);
    const memberIds = JSON.stringify(['td2-visited-place']);
    const expectedMilestone = { userId: 'td2-alice', collectionId: 'td2-completed',
      version: createHash('sha256').update(memberIds).digest('hex'),
      memberIds, name: 'TD2 completed fixture', observedAt: null };
    requireSafe(milestones.length === 1 && Object.entries(expectedMilestone).every(([key,value]) =>
      milestones[0][key] === value), 'COLLECTION_BACKFILL_REJECTED');
    return { historical: actual, historicalAchievements: observations.length, collectionMilestones: milestones.length,
      profileDefault: 'PRIVATE' };
  });
}

export async function verifyCurrentSchema(client) {
  return transaction(client, 'BEGIN READ ONLY', async () => {
    const tables = await rows(client, `SELECT c.relname AS name, c.relrowsecurity AS rls, c.relforcerowsecurity AS "forceRls",
      pg_get_userbyid(c.relowner) AS owner
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.relname COLLATE "C"`);
    requireSafe(tables.every(table => table.owner === 'td2_owner' && table.rls === protectedTables.includes(table.name)) &&
      protectedTables.every(name => tables.some(table => table.name === name)), 'CURRENT_TABLE_OWNERSHIP_OR_RLS_REJECTED');
    const columns = await rows(client, `SELECT table_name, column_name, udt_schema, udt_name, is_nullable, column_default,
      is_identity, is_generated, generation_expression, collation_name
      FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name COLLATE "C", column_name COLLATE "C"`);
    const constraints = await rows(client, `SELECT c.relname AS "table", p.contype AS type, p.convalidated AS validated,
      p.condeferrable AS deferrable, p.condeferred AS deferred, pg_get_constraintdef(p.oid) AS definition
      FROM pg_constraint p JOIN pg_class c ON c.oid=p.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' ORDER BY c.relname COLLATE "C", p.contype, pg_get_constraintdef(p.oid) COLLATE "C"`);
    requireSafe(constraints.every(row => row.validated), 'CURRENT_UNVALIDATED_CONSTRAINT');
    const indexes = await rows(client, `SELECT c.relname AS "table", i.indisvalid AS valid,
      substring(pg_get_indexdef(i.indexrelid) from ' USING .*$') AS definition, i.indisunique AS "unique",
      i.indnullsnotdistinct AS "nullsNotDistinct"
      FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' ORDER BY c.relname COLLATE "C",
        substring(pg_get_indexdef(i.indexrelid) from ' USING .*$') COLLATE "C", i.indisunique, i.indnullsnotdistinct`);
    requireSafe(indexes.every(row => row.valid), 'CURRENT_INVALID_INDEX');
    const policies = await rows(client, `SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
      FROM pg_policies WHERE schemaname='public' ORDER BY tablename COLLATE "C", policyname COLLATE "C"`);
    const [privileges] = await rows(client, `SELECT NOT EXISTS (
      SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      CROSS JOIN (VALUES ('anon'),('authenticated')) AS r(name)
      WHERE n.nspname='public' AND c.relname=ANY($1::text[])
        AND (has_table_privilege(r.name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          OR has_any_column_privilege(r.name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
    ) AS denied`, [protectedTables]);
    requireSafe(privileges.denied, 'DIRECT_CLIENT_ACCESS_REJECTED');
    return { structure: digest({ tables, columns, constraints, indexes, policies }), tables: tables.length,
      columns: columns.length, indexes: indexes.length, policies: policies.length, rlsTables: protectedTables.length,
      constraints: Object.fromEntries(['p','f','u','c'].map(type => [type, constraints.filter(row => row.type === type).length])) };
  });
}

async function readCatalog(name) {
  return JSON.parse(await readFile(new URL(`../../apps/api/src/prisma/data/${name}.json`, import.meta.url), 'utf8'));
}

async function installUniversalReferences(client, members) {
  return transaction(client, 'BEGIN', async () => {
    for (const park of members.filter(item => item.reuseId)) {
      const inserted = await client.query(`INSERT INTO public.place
        (id,"countryId","cityId",name,latitude,longitude,"createdAt","updatedAt")
        SELECT $1,id,NULL,$2,$3,$4,$5,$5 FROM public.country WHERE iso2=$6`,
      [park.reuseId, park.name, park.latitude, park.longitude, fixtureTime, park.iso2]);
      requireSafe(inserted.rowCount === 1, 'UNIVERSAL_FIXTURE_COUNTRY_MISSING');
      await client.query(`INSERT INTO public."placeProviderMapping" (provider,"externalId","placeId","createdAt")
        VALUES ('geoapify',$1,$2,$3)`, [park.reviewedGeoapifyId, park.reuseId, fixtureTime]);
    }
  });
}

export async function verifySeedIdempotence(client, { runSeeds }) {
  const [countries, cities, disney, universal] = await Promise.all(
    ['countries', 'cities', 'disney-parks', 'universal-parks'].map(readCatalog),
  );
  const historicalTravel = [...historicalTables.filter(name => !['city', 'country'].includes(name)),
    'tripPlace','achievementObservation','collectionMilestone'];
  const seededTables = ['country','city','place','placeProviderMapping','collection','collectionMember',
    ...historicalTravel];
  const snapshotSeeds = () => transaction(client, 'BEGIN READ ONLY', () =>
    snapshot(client, seededTables, { country: ['updatedAt'], city: ['updatedAt'] }));
  const snapshotFixtures = () => transaction(client, 'BEGIN READ ONLY', async () => {
    const countries = await rows(client, `SELECT to_jsonb(c)-'updatedAt' AS record
      FROM public.country c WHERE id LIKE 'td2-%' ORDER BY id COLLATE "C"`);
    const cities = await rows(client, `SELECT to_jsonb(c)-'updatedAt' AS record
      FROM public.city c WHERE id='td2-fixture-city'`);
    const places = await rows(client, `SELECT to_jsonb(p) AS record
      FROM public.place p WHERE id LIKE 'td2-%' ORDER BY id COLLATE "C"`);
    const collections = await rows(client, `SELECT to_jsonb(c) AS record
      FROM public.collection c WHERE id LIKE 'td2-%' ORDER BY id COLLATE "C"`);
    const members = await rows(client, `SELECT to_jsonb(m) AS record FROM public."collectionMember" m
      WHERE "collectionId" LIKE 'td2-%' ORDER BY "collectionId" COLLATE "C",position`);
    const identities = await rows(client, `SELECT to_jsonb(m) AS record FROM public."placeProviderMapping" m
      WHERE "placeId" LIKE 'td2-%' ORDER BY provider COLLATE "C","externalId" COLLATE "C"`);
    return digest({ countries, cities, places, collections, members, identities, travel: await snapshot(client, historicalTravel) });
  });
  const before = await snapshotFixtures();
  await runSeeds('base');
  await installUniversalReferences(client, universal.members);
  await runSeeds('collections');
  const first = await snapshotSeeds();
  await runSeeds('all');
  const second = await snapshotSeeds();
  requireSafe(digest(first) === digest(second), 'SEEDS_NOT_IDEMPOTENT');
  requireSafe(await snapshotFixtures() === before, 'SEEDS_CHANGED_HISTORICAL_FACTS');
  const catalogEvidence = await transaction(client, 'BEGIN READ ONLY', async () => {
    const actualCountries = new Map((await rows(client, 'SELECT iso2,iso3,name,slug,"continentCode" FROM public.country')).map(row => [row.iso2,row]));
    requireSafe(countries.length === actualCountries.size && countries.every(country => {
      const actual = actualCountries.get(country.iso2);
      return actual && Object.entries(actual).every(([key,value]) => value === country[key]);
    }), 'COUNTRY_CATALOG_MISMATCH');
    const actualCities = new Map((await rows(client, `SELECT c.id,k.iso2,c.name,c.slug,c.latitude,c.longitude,c."wikidataId"
      FROM public.city c JOIN public.country k ON k.id=c."countryId" WHERE c.id <> 'td2-fixture-city'`)).map(row => [row.id,row]));
    requireSafe(cities.length === actualCities.size && cities.every(city => {
      const actual = actualCities.get(city.id);
      return actual && Object.entries(actual).every(([key,value]) => value === (city[key] ?? null));
    }), 'CITY_CATALOG_MISMATCH');
    for (const collection of [disney, universal]) {
      const members = await rows(client, `SELECT c.name AS collection,c."inclusionRule",m.position,p.id,k.iso2,w."externalId" AS qid
        FROM public.collection c JOIN public."collectionMember" m ON m."collectionId"=c.id
        JOIN public.place p ON p.id=m."placeId" JOIN public.country k ON k.id=p."countryId"
        LEFT JOIN public."placeProviderMapping" w ON w."placeId"=p.id AND w.provider='wikidata'
        WHERE c.slug=$1 ORDER BY m.position`, [collection.slug]);
      requireSafe(members.length === collection.members.length && collection.members.every((park,index) => {
        const member = members.find(row => row.position === (park.position ?? index));
        const expectedId = park.reuseId ?? park.fixedId;
        return member?.collection === collection.name && member.inclusionRule === collection.inclusionRule &&
          member.iso2 === park.iso2 && member.qid === (park.qid ?? null) && (!expectedId || member.id === expectedId);
      }), 'COLLECTION_CATALOG_MISMATCH');
    }
    return { countries: countries.length, cities: cities.length, disney: disney.members.length, universal: universal.members.length };
  });
  return { ...catalogEvidence, snapshot: second, idempotentIgnoringCatalogUpdatedAt: true };
}
