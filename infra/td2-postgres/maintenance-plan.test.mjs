import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from './guard.mjs';
import { cliFailureCode, processEnvironment } from './maintenance-cli.mjs';
import { cliArguments, digest, hashes, maintenanceCommand, maintenanceTarget, migratorUrl, operationTarget, redact, validateReceipt } from './maintenance-plan.mjs';

test('maintenance operations remain closed, database-scoped and require preview approval for apply', () => {
  for (const command of [['artifacts-check'], ['fresh-preview', 'runtime', 'admin'], ['upgrade-fixtures', 'runtime', 'admin'],
    ['progression-fixtures', 'runtime', 'admin'], ['upgrade-migrations-preview', 'runtime', 'admin', 'foundation'],
    ['qualify-postinit', 'tripdex_fresh', 'runtime', 'admin'], ['seed-catalogs', 'tripdex_upgrade', 'runtime', 'admin'],
    ['upgrade-migrate', 'runtime', 'admin', 'progression', 'a'.repeat(64)]])
    assert.doesNotThrow(() => maintenanceCommand(command));
  for (const command of [['exec', 'seed'], ['maintenance-urls'], ['db-update'], ['fresh-init', 'runtime', 'admin'],
    ['fresh-init', 'runtime', 'admin', 'yes'], ['upgrade-migrate', 'runtime', 'admin', 'arbitrary', 'a'.repeat(64)],
    ['seed-catalogs', 'postgres', 'runtime', 'admin']]) assert.throws(() => maintenanceCommand(command));
  assert.equal(operationTarget('fresh-preview', []), 'tripdex_fresh');
  assert.equal(operationTarget('upgrade-init', []), 'tripdex_upgrade');
  assert.deepEqual(cliArguments('migrate', 'foundation'), ['db', 'migrate', '--to', hashes.foundation]);
  assert.throws(() => cliArguments('reset'));
});

test('maintenance credentials accept only fixed local admin/migrator targets and generate one fixed startup option', () => {
  const password = '1'.repeat(64);
  const raw = `postgresql://td2_admin:${password}@127.0.0.1:55432/tripdex_fresh`;
  assert.equal(maintenanceTarget(raw, 'tripdex_fresh', password).user, 'td2_admin');
  for (const value of [raw.replace('127.0.0.1', 'remote.invalid'), raw.replace('55432', '5432'),
    raw.replace('tripdex_fresh', 'postgres'), raw + '?options=-c%20role=postgres', raw + '#override', raw.replace(password, '2'.repeat(64))])
    assert.throws(() => maintenanceTarget(value, 'tripdex_fresh', password));
  assert.throws(() => maintenanceTarget(raw, 'tripdex_fresh', password, config.user));
  const migration = new URL(migratorUrl('tripdex_fresh', password));
  assert.equal(migration.username, 'td2_migrator');
  assert.equal(migration.searchParams.get('options'), '-c role=td2_owner');
  assert.deepEqual([...migration.searchParams.keys()], ['options']);
});

test('CLI children receive no admin credentials, inherited loaders, PG options or ordinary dotenv path', () => {
  const env = processEnvironment({ DATABASE_URL: 'admin-external', PGOPTIONS: 'external', PGPASSWORD: 'external',
    NODE_OPTIONS: '--import external', DOTENV_CONFIG_PATH: 'ordinary.env', SUPABASE_URL: 'remote' }, '/isolated', 'migrator-url');
  assert.equal(env.DATABASE_URL, 'migrator-url');
  assert.equal(env.DOTENV_CONFIG_PATH.replaceAll('\\', '/'), '/isolated/empty.env');
  for (const key of ['PGOPTIONS', 'PGPASSWORD', 'NODE_OPTIONS', 'SUPABASE_URL']) assert.equal(env[key], undefined);
  assert.equal(processEnvironment({ DATABASE_URL: 'admin-external' }, '/isolated').DATABASE_URL, undefined);
});

test('preview receipts bind the source, target, origin and hashed cluster marker without secrets', () => {
  const expected = { database: 'tripdex_fresh', marker: digest('cluster-token'), containerId: 'container',
    sourceFingerprint: 'source', stateFingerprint: 'database-state', origin: null, destination: hashes.current, operation: 'init-current' };
  const content = { ...expected, previewDigest: digest('reviewed SQL') };
  const approvalHash = digest(JSON.stringify(content));
  const receipt = { ...content, approvalHash };
  assert.doesNotThrow(() => validateReceipt(receipt, expected, approvalHash));
  for (const field of Object.keys(expected)) assert.throws(() => validateReceipt(receipt, { ...expected, [field]: 'changed' }, approvalHash));
  assert.throws(() => validateReceipt({ ...receipt, previewDigest: 'changed' }, expected, approvalHash));
  assert.equal(JSON.stringify(receipt).includes('cluster-token'), false);
  assert.equal(redact('postgresql://role:secret@local/db marker-value password', ['marker-value', 'password']), '[REDACTED_DATABASE_URL] [REDACTED] [REDACTED]');
});

test('CLI interruption is distinct from an ordinary nonzero exit and requires reconciliation', () => {
  for (const error of [{ killed: true }, { signal: 'SIGTERM' }, { code: 'ETIMEDOUT' }, { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }])
    assert.equal(cliFailureCode(error), 'MAINTENANCE_CLI_INTERRUPTED');
  assert.equal(cliFailureCode({ code: 1 }), 'MAINTENANCE_CLI_FAILED');
  assert.equal(cliFailureCode(new Error('private details')), 'MAINTENANCE_CLI_FAILED');
});
