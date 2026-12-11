import { randomBytes, randomUUID } from 'node:crypto';
import { fork } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { requireSafe, workerFailure } from './guard.mjs';
import { cliArguments, digest, hashes, maintenanceCommand, maintenanceTarget, migratorUrl, operationTarget, validateReceipt } from './maintenance-plan.mjs';
import { buildSeedStage, sourceFingerprint } from './maintenance-stage.mjs';
import { prismaEntry, processEnvironment, runClosedNode } from './maintenance-cli.mjs';
import { parseIntegrationCounts } from './integration-result.mjs';

async function marker(client) {
  const { rows: [probe] } = await client.query("SELECT to_regclass('prisma_contract.marker') AS present");
  if (!probe.present) return null;
  const { rows } = await client.query("SELECT core_hash FROM prisma_contract.marker WHERE space='app'");
  requireSafe(rows.length === 1, 'MIGRATION_MARKER_REJECTED');
  return rows[0].core_hash;
}

async function preflight(client, payload) {
  const { command, database, phase, stage, local } = payload;
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  let origin, stateFingerprint;
  try {
    origin = await marker(client);
    const { rows: tables } = await client.query(`SELECT c.relname,c.relrowsecurity,pg_get_userbyid(c.relowner) AS owner
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.relname`);
    const contents = [];
    for (const table of tables) {
      const name = '"' + table.relname.replaceAll('"', '""') + '"';
      const { rows: [snapshot] } = await client.query(`SELECT COALESCE(jsonb_agg(to_jsonb(row) ORDER BY to_jsonb(row)::text),'[]'::jsonb) AS data FROM public.${name} row`);
      contents.push({ ...table, data: digest(JSON.stringify(snapshot.data)) });
    }
    stateFingerprint = digest(JSON.stringify(contents));
    if (['fresh-preview', 'upgrade-preview', 'fresh-init', 'upgrade-init'].includes(command))
      requireSafe(origin === null && tables.length === 0, 'DATABASE_ALREADY_INITIALIZED');
    if (['upgrade-migrations-preview', 'upgrade-migrate'].includes(command)) {
      const { migrationNames } = await import('./maintenance-plan.mjs');
      const allowedOrigins = [];
      for (const name of migrationNames.slice(0, 7)) {
        const metadata = JSON.parse(await readFile(join(stage, 'migrations/app', name, 'migration.json'), 'utf8'));
        allowedOrigins.push(metadata.from);
      }
      requireSafe(phase === 'foundation' ? allowedOrigins.includes(origin) : origin === hashes.foundation, 'MIGRATION_MARKER_REJECTED');
    }
    if (command === 'upgrade-fixtures') requireSafe(origin === hashes.legacy, 'MIGRATION_MARKER_REJECTED');
    if (command === 'progression-fixtures') requireSafe(origin === hashes.foundation, 'MIGRATION_MARKER_REJECTED');
    if (['qualify-postinit', 'verify-upgrade-preseed', 'seed-catalogs', 'fresh-integration', 'fresh-concurrency'].includes(command)) requireSafe(origin === hashes.current, 'MIGRATION_MARKER_REJECTED');
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  const destination = phase ? hashes[phase === 'foundation' ? 'foundation' : 'current'] : command.startsWith('upgrade-') ? hashes.legacy : hashes.current;
  const operation = phase ? `migrate-${phase}` : command.startsWith('fresh-') ? 'init-current' : 'init-legacy';
  const receiptContent = { database, marker: digest(payload.marker), containerId: payload.containerId,
    sourceFingerprint: payload.sourceFingerprint, stateFingerprint, origin, destination, operation };
  if (['fresh-init', 'upgrade-init', 'upgrade-migrate'].includes(command)) {
    const receipt = JSON.parse(await readFile(join(local, 'receipts', payload.approval + '.json'), 'utf8'));
    validateReceipt(receipt, receiptContent, payload.approval);
  }
  return { origin, destination, receiptContent };
}

async function integrationChecks(admin, owner, payload, url, secrets) {
  const { suite, workspace, stage } = payload;
  if (suite === 'catalogs') {
    const { rows: [counts] } = await owner.query(`SELECT
      (SELECT count(*)::int FROM public.country) AS countries,
      (SELECT count(*)::int FROM public.city) AS cities,
      (SELECT count(*)::int FROM public."collectionMember" m JOIN public.collection c ON c.id=m."collectionId") AS members`);
    requireSafe(counts.countries === 249 && counts.cities === 11610 && counts.members === 21, 'INTEGRATION_CATALOG_MISMATCH');
    return counts;
  }
  if (suite === 'sql-roles') {
    const schema = await (await import('./lot5c-data.mjs')).verifyCurrentSchema(owner);
    const { rows: tables } = await admin.query(`SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relrowsecurity AND c.relkind='r'`);
    let denied = 0;
    for (const role of ['anon', 'authenticated']) {
      for (const { name } of tables) {
        await admin.query('BEGIN');
        try {
          await admin.query(`SET LOCAL ROLE ${role}`);
          const relation = '"' + name.replaceAll('"', '""') + '"';
          await expectSqlDenied(admin, `SELECT * FROM public.${relation} LIMIT 0`);
          denied++;
        } finally { await admin.query('ROLLBACK'); }
      }
    }
    let preferenceWriteDenials = 0;
    for (const role of ['anon', 'authenticated']) {
      for (const [table, column] of [['userCountryPreference', 'countryId'], ['userCityPreference', 'cityId'], ['userPlacePreference', 'placeId']]) {
        const relation = `public."${table}"`;
        for (const statement of [
          `INSERT INTO ${relation} ("userId","${column}",favorite,"wantToGo") VALUES (NULL,NULL,true,false)`,
          `UPDATE ${relation} SET favorite=true`, `DELETE FROM ${relation}`,
        ]) {
          await admin.query('BEGIN');
          try {
            await admin.query(`SET LOCAL ROLE ${role}`);
            await expectSqlDenied(admin, 'EXPLAIN ' + statement);
            preferenceWriteDenials++;
          } finally { await admin.query('ROLLBACK'); }
        }
      }
    }
    return { denied, preferenceWriteDenials, schema };
  }
  const preload = pathToFileURL(join(workspace, 'infra/td2-postgres/integration-loopback.mjs')).href;
  const args = ['--import', preload, '--test', '--test-reporter=tap'];
  // The other privacy test includes migration SQL and an admin SET ROLE; it belongs to different checks.
  if (suite === 'privacy') args.push('--test-name-pattern=^real public projections');
  if (suite === 'preferences') args.push('--test-name-pattern=^personal preferences');
  args.push(join(workspace, 'apps/api/test', suite + '.integration.mjs'));
  const cleanup = await prepareIntegrationFixture(owner, suite, workspace);
  let success = true;
  try { await runClosedNode(workspace, stage, args, process.env, url, secrets, 'integration',
    payload.command === 'fresh-concurrency' ? suite : undefined); }
  catch (error) {
    // An interrupted process may still own a session: retain its lock and fixture.
    if (error.message !== 'MAINTENANCE_CLI_FAILED') throw error;
    success = false;
  }
  await cleanup?.();
  const output = await readFile(join(stage, 'integration.out'), 'utf8');
  const counts = parseIntegrationCounts(output);
  return { suite, success, counts, log: join(stage, 'integration.out') };
}

async function prepareIntegrationFixture(client, suite, workspace) {
  if (!['database', 'city-photos'].includes(suite)) return;
  const id = randomUUID();
  const user = suite === 'database'
    ? (await import(pathToFileURL(join(workspace, 'apps/api/dist/current-user/development-user.js')).href)).DEVELOPMENT_USER
    : { id, email: `${id}@example.invalid`, username: `td2-${id}` };
  const tripId = suite === 'city-photos' ? randomUUID() : null;
  await client.query('BEGIN');
  try {
    await client.query(`INSERT INTO public."user" (id,email,username,"updatedAt") VALUES ($1,$2,$3,now())`,
      [user.id, user.email, user.username]);
    if (tripId) {
      const { rows: [city] } = await client.query(`SELECT id FROM public.city WHERE "wikidataId" IS NOT NULL ORDER BY id LIMIT 1`);
      requireSafe(city, 'INTEGRATION_CITY_FIXTURE_PREREQUISITE');
      await client.query(`INSERT INTO public.trip (id,"userId",title,"startDate","updatedAt")
        VALUES ($1,$2,'TD-2 synthetic city visit','2020-01-01T00:00:00Z',now())`, [tripId, user.id]);
      await client.query(`INSERT INTO public."tripCity" ("tripId","cityId") VALUES ($1,$2)`, [tripId, city.id]);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  return async () => {
    await client.query('BEGIN');
    try {
      if (tripId) {
        await client.query(`DELETE FROM public."tripCity" WHERE "tripId"=$1`, [tripId]);
        await client.query(`DELETE FROM public.trip WHERE id=$1 AND "userId"=$2`, [tripId, user.id]);
      }
      const deleted = await client.query(`DELETE FROM public."user" WHERE id=$1 AND email=$2 AND username=$3`,
        [user.id, user.email, user.username]);
      requireSafe(deleted.rowCount === 1, 'MAINTENANCE_CLEANUP_REQUIRED');
      await client.query('COMMIT');
    } catch { await client.query('ROLLBACK'); requireSafe(false, 'MAINTENANCE_CLEANUP_REQUIRED'); }
  };
}

async function expectSqlDenied(client, statement) {
  try { await client.query(statement); }
  catch (error) { if (error.code === '42501') return; throw error; }
  requireSafe(false, 'INTEGRATION_SQL_ACCESS_GRANTED');
}

async function migrationHistory(client, stage) {
  const { migrationNames } = await import('./maintenance-plan.mjs');
  const { rows } = await client.query(`SELECT migration_name,migration_hash,origin_core_hash,destination_core_hash
    FROM prisma_contract.ledger WHERE space='app' ORDER BY id`);
  const expected = await Promise.all(migrationNames.map(async name => ({ name,
    ...JSON.parse(await readFile(join(stage, 'migrations/app', name, 'migration.json'), 'utf8')) })));
  const known = rows.filter(row => expected.some(edge => edge.migrationHash === row.migration_hash));
  requireSafe(known.length === expected.length && known.every((row, index) => row.migration_hash === expected[index].migrationHash &&
    row.origin_core_hash === expected[index].from && row.destination_core_hash === expected[index].to), 'MIGRATION_HISTORY_REJECTED');
  requireSafe(rows.filter(row => !known.includes(row)).every(row => row.destination_core_hash === hashes.legacy), 'MIGRATION_HISTORY_REJECTED');
  return { migrations: expected.map(edge => ({ name: edge.name, migrationHash: edge.migrationHash })), records: rows.length };
}

async function runtimeProof(payload) {
  await buildSeedStage(payload.workspace, payload.stage);
  return new Promise((resolveResult, reject) => {
    const child = fork(join(payload.workspace, 'infra/td2-postgres/runtime-proof.mjs'), [], {
      cwd: payload.stage, env: processEnvironment(process.env, payload.stage, payload.runtime.raw), execArgv: [], silent: true, windowsHide: true,
    });
    let response;
    child.stdout.resume(); child.stderr.resume();
    child.on('message', value => { response = value; });
    child.once('error', () => reject(new Error('RUNTIME_PROOF_FAILED')));
    child.once('exit', code => {
      if (code === 0 && response?.ok === true) resolveResult(response.identity);
      else reject(new Error('RUNTIME_PROOF_FAILED'));
    });
    child.send({ ...payload.runtime, workspace: payload.workspace, stage: payload.stage });
  });
}

async function runtimeProofWithMetadata(client, payload) {
  const privileges = async () => (await client.query(`SELECT
    has_schema_privilege('td2_runtime','prisma_contract','USAGE') AS usage,
    has_table_privilege('td2_runtime','prisma_contract.marker','SELECT') AS read`)).rows[0];
  const before = await privileges();
  requireSafe(before.usage === false && before.read === false, 'RUNTIME_METADATA_GRANTS_REJECTED');
  await client.query('GRANT USAGE ON SCHEMA prisma_contract TO td2_runtime');
  try {
    await client.query('GRANT SELECT ON prisma_contract.marker TO td2_runtime');
    const identity = await runtimeProof(payload);
    return { ...identity, temporaryMarkerAccess: true };
  } finally {
    try {
      await client.query('REVOKE SELECT ON prisma_contract.marker FROM td2_runtime');
      await client.query('REVOKE USAGE ON SCHEMA prisma_contract FROM td2_runtime');
      const after = await privileges();
      requireSafe(after.usage === false && after.read === false, 'MAINTENANCE_CLEANUP_REQUIRED');
    } catch { requireSafe(false, 'MAINTENANCE_CLEANUP_REQUIRED'); }
  }
}

async function execute(payload) {
  const { command, database, phase, workspace, local, stage } = payload;
  const parameters = ['qualify-postinit', 'seed-catalogs'].includes(command) ? [database, 'runtime-file', 'admin-file'] :
    ['upgrade-migrate', 'upgrade-migrations-preview'].includes(command) ? ['runtime-file', 'admin-file', phase,
      ...(command === 'upgrade-migrate' ? [payload.approval] : [])] :
      ['runtime-file', 'admin-file', ...(['fresh-integration', 'fresh-concurrency'].includes(command) ? [payload.suite] :
        ['fresh-init', 'upgrade-init'].includes(command) ? [payload.approval] : [])];
  maintenanceCommand([command, ...parameters]);
  requireSafe(operationTarget(command, parameters) === database && !['artifacts-check'].includes(command), 'MAINTENANCE_COMMAND_REJECTED');
  requireSafe(relative(resolve(workspace, 'artifacts/td2-postgres'), local) === '' &&
    /^runs[\\/][a-f0-9-]{36}$/.test(relative(local, stage)), 'STAGE_PATH_REJECTED');
  requireSafe(payload.sourceFingerprint === await sourceFingerprint(workspace), 'PREVIEW_INPUT_CHANGED');
  const target = maintenanceTarget(payload.raw, database, payload.password);
  const { default: pg } = await import('pg');
  const admin = new pg.Client({ ...target, ssl: false, options: '', connectionTimeoutMillis: 3_000, query_timeout: 15_000 });
  let owner, provisioned = false, result, cleanupFailed = false;
  const ephemeral = randomBytes(32).toString('hex');
  const migrationUrl = migratorUrl(database, ephemeral);
  const secrets = [payload.password, ephemeral, payload.marker, payload.raw, migrationUrl];
  try {
    await admin.connect();
    const { rows: [identity] } = await admin.query(`SELECT current_database() AS database, current_user AS username,
      session_user AS "sessionUser", (SELECT marker FROM td2_guard.cluster_identity) AS marker,
      (SELECT count(*)::int FROM td2_guard.cluster_identity) AS count,
      (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()) AS owner`);
    requireSafe(identity.database === database && identity.username === 'td2_admin' && identity.sessionUser === 'td2_admin' &&
      identity.marker === payload.marker && identity.count === 1 && identity.owner === 'td2_owner', 'BOOTSTRAP_IDENTITY_REJECTED');
    const { rows: [lock] } = await admin.query('SELECT pg_try_advisory_lock(157001,5) AS locked');
    requireSafe(lock.locked, 'MAINTENANCE_ALREADY_RUNNING');
    const { origin, destination, receiptContent } = await preflight(admin, payload);
    const { rows: roles } = await admin.query("SELECT rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication,rolinherit,rolcanlogin,rolpassword IS NULL AS retired FROM pg_authid WHERE rolname='td2_migrator'");
    if (!roles.length) await admin.query('CREATE ROLE td2_migrator NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT CONNECTION LIMIT 8');
    else {
      const { retired, ...flags } = roles[0];
      requireSafe(retired === true && Object.values(flags).every(value => value === false), 'MIGRATOR_ROLE_REJECTED');
    }
    const { rows: memberships } = await admin.query(`SELECT parent.rolname,m.admin_option,m.inherit_option,m.set_option FROM pg_auth_members m
      JOIN pg_roles child ON child.oid=m.member JOIN pg_roles parent ON parent.oid=m.roleid WHERE child.rolname='td2_migrator'`);
    requireSafe(memberships.every(row => row.rolname === 'td2_owner' && row.admin_option === false && row.inherit_option === false && row.set_option === true) && memberships.length <= 1, 'MIGRATOR_ROLE_REJECTED');
    const { rows: [grants] } = await admin.query(`SELECT
      NOT EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid WHERE r.rolname='td2_migrator') AND
      NOT EXISTS(SELECT 1 FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a JOIN pg_roles r ON r.oid=a.grantee WHERE r.rolname='td2_migrator') AND
      NOT EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a JOIN pg_roles r ON r.oid=a.grantee WHERE r.rolname='td2_migrator') AND
      NOT EXISTS(SELECT 1 FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) a JOIN pg_roles r ON r.oid=a.grantee
        WHERE r.rolname='td2_migrator' AND (d.datname NOT IN ('tripdex_fresh','tripdex_upgrade') OR a.privilege_type<>'CONNECT' OR a.is_grantable))
      AS restricted`);
    requireSafe(grants.restricted === true, 'MIGRATOR_ROLE_REJECTED');
    await admin.query('GRANT td2_owner TO td2_migrator WITH INHERIT FALSE, SET TRUE');
    await admin.query('GRANT CONNECT ON DATABASE tripdex_fresh, tripdex_upgrade TO td2_migrator');
    const expiry = new Date(Date.now() + 30 * 60_000).toISOString();
    // Both interpolated values are generated internally, never request input.
    await admin.query(`ALTER ROLE td2_migrator LOGIN PASSWORD '${ephemeral}' VALID UNTIL '${expiry}'`);
    provisioned = true;
    owner = new pg.Client({ connectionString: migrationUrl, ssl: false, connectionTimeoutMillis: 3_000, query_timeout: 30_000 });
    await owner.connect();
    const verifyOwner = async () => {
      const { rows: [row] } = await owner.query('SELECT current_user AS username,session_user AS session,current_database() AS database');
      requireSafe(row.username === 'td2_owner' && row.session === 'td2_migrator' && row.database === database, 'MIGRATOR_IDENTITY_REJECTED');
    };
    await verifyOwner(); // Proves the exact startup option used by pg/Prisma is effective.
    requireSafe(await marker(owner) === origin, 'MIGRATION_MARKER_REJECTED');
    const runPrisma = async (kind, label) => {
      await verifyOwner();
      return runClosedNode(workspace, stage, [prismaEntry(workspace), ...cliArguments(kind, phase)],
        process.env, migrationUrl, secrets, label);
    };
    if (command.endsWith('preview')) {
      const output = await runPrisma(phase ? 'show' : 'preview', 'preview');
      const content = { ...receiptContent, previewDigest: digest(output) };
      const approvalHash = digest(JSON.stringify(content));
      await mkdir(join(local, 'receipts'), { recursive: true });
      await writeFile(join(local, 'receipts', approvalHash + '.json'), JSON.stringify({ ...content, approvalHash }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      result = { approvalHash, previewFile: join(stage, 'preview.out'), origin, destination };
    } else if (['fresh-init', 'upgrade-init', 'upgrade-migrate'].includes(command)) {
      await runPrisma(phase ? 'migrate' : 'init', 'apply');
      requireSafe(await marker(owner) === destination, 'MIGRATION_MARKER_REJECTED');
      if (!phase || phase === 'progression') await runPrisma('verify', 'verify');
      result = { origin, destination, applied: true };
    } else if (['fresh-integration', 'fresh-concurrency'].includes(command)) {
      try {
        result = await integrationChecks(admin, owner, payload, migrationUrl, secrets);
        const after = await preflight(admin, payload);
        result.fixtureIntegrity = after.receiptContent.stateFingerprint === receiptContent.stateFingerprint;
      } catch (error) {
        // No post-run proof: keep the durable checkpoint even if the role was retired.
        if (error.message === 'MAINTENANCE_CLI_INTERRUPTED') throw error;
        requireSafe(false, 'MAINTENANCE_CLEANUP_REQUIRED');
      }
    } else {
      const data = await import('./lot5c-data.mjs');
      if (command === 'upgrade-fixtures') {
        requireSafe(origin === hashes.legacy, 'MIGRATION_MARKER_REJECTED');
        result = await data.installUpgradeFixtures(owner, { baselineHash: hashes.legacy, targetHash: hashes.current });
      } else if (command === 'progression-fixtures') {
        requireSafe(origin === hashes.foundation, 'MIGRATION_MARKER_REJECTED');
        result = await data.installProgressionFixtures(owner);
      } else {
        requireSafe(origin === hashes.current, 'MIGRATION_MARKER_REJECTED');
        await runPrisma('verify', 'verify');
        if (command === 'qualify-postinit') {
          result = await data.verifyCurrentSchema(owner, { database, targetHash: hashes.current });
          result.runtimePrisma = await runtimeProofWithMetadata(owner, payload);
        } else if (command === 'verify-upgrade-preseed') {
          const preservation = await data.verifyUpgradePreservation(owner, { baselineHash: hashes.legacy, targetHash: hashes.current });
          await runPrisma('log', 'migration-log');
          result = { preservation, history: await migrationHistory(owner, stage) };
        } else {
          const seedDirectory = await buildSeedStage(workspace, stage);
          let seedPass = 0;
          const runSeeds = async selection => {
            requireSafe(['base', 'collections', 'all'].includes(selection), 'SEED_SELECTION_REJECTED');
            seedPass++;
            const names = selection === 'base' ? ['seed'] : selection === 'collections' ? ['seed-disney-cli', 'seed-universal-cli'] : ['seed', 'seed-disney-cli', 'seed-universal-cli'];
            for (const name of names) {
              await verifyOwner();
              await runClosedNode(workspace, stage, [join(seedDirectory, name + '.js')], process.env, migrationUrl, secrets, `seed-pass-${seedPass}-${name}`);
            }
          };
          result = await data.verifySeedIdempotence(owner, { runSeeds });
          result.schema = await data.verifyCurrentSchema(owner, { database, targetHash: hashes.current });
        }
      }
    }
    await writeFile(join(stage, 'evidence.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
    return { evidenceFile: join(stage, 'evidence.json'), ...result };
  } finally {
    try { await owner?.end(); } catch { cleanupFailed = true; }
    if (provisioned) {
      try {
        await admin.query('ALTER ROLE td2_migrator NOLOGIN PASSWORD NULL');
        const { rows: [retired] } = await admin.query("SELECT NOT rolcanlogin AND rolpassword IS NULL AS retired FROM pg_authid WHERE rolname='td2_migrator'");
        if (retired?.retired !== true) cleanupFailed = true;
      } catch { cleanupFailed = true; }
    }
    try { await admin.end(); } catch { cleanupFailed = true; }
    requireSafe(!cleanupFailed, 'MAINTENANCE_CLEANUP_REQUIRED');
  }
}

if (typeof process.send !== 'function') process.exitCode = 1;
else process.once('message', async payload => {
  try {
    const result = await execute(payload);
    process.send({ ok: true, result: { ...result, maintenanceRoleRetired: true }, cleanupComplete: result.fixtureIntegrity !== false }, () => process.disconnect());
  } catch (error) {
    process.exitCode = 1;
    process.send({ ok: false, code: workerFailure(error), cleanupComplete: !['MAINTENANCE_CLEANUP_REQUIRED', 'MAINTENANCE_CLI_INTERRUPTED'].includes(error.message) }, () => process.disconnect());
  }
});
