import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rmdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { integrationVerdict, parseIntegrationCounts } from './integration-result.mjs';
import { acquireMaintenanceLock } from './maintenance-lock.mjs';
import { maintenanceCommand, operationTarget } from './maintenance-plan.mjs';

const suite = 'place-materialization-concurrency';
const report = () => ({
  suite, success: true, fixtureIntegrity: true,
  counts: { tests: 3, pass: 3, fail: 0, skipped: 0, cancelled: 0, todo: 0 },
});

const summary = counts => [...Object.entries(counts), ['suites', 0], ['duration_ms', 1.5]]
  .map(([name, count]) => `# ${name} ${count}`).join('\n');
const flat = `TAP version 13
# Subtest: a
ok 1 - a
# Subtest: b
ok 2 - b
# Subtest: c
ok 3 - c
1..3
${summary(report().counts)}`;
const nested = `TAP version 13
# Subtest: parent
    # Subtest: child a
    ok 1 - child a
      ---
      duration_ms: 0.1
      ...
    # Subtest: child b
    ok 2 - child b
    1..2
ok 1 - parent
1..1
${summary(report().counts)}`;

test('complete successful TAP report permits a safe release', () => {
  const result = report();
  assert.deepEqual(parseIntegrationCounts(flat.replaceAll('\n', '\r\n')), result.counts);
  assert.deepEqual(integrationVerdict(suite, result), { error: null, release: true });
});

test('parent and subtest results have independent plans and numbering', () => {
  assert.deepEqual(parseIntegrationCounts(nested), report().counts);
  for (const invalid of [
    nested.replace('    1..2\n', ''),
    nested.replace('    1..2', '    1..1'),
    nested.replace('    ok 2 - child b', '    ok 1 - child b'),
  ]) assert.equal(parseIntegrationCounts(invalid), null);
});

test('summary alone, missing plans, missing results, and duplicate results are invalid', () => {
  for (const invalid of [
    summary(report().counts),
    `TAP version 13\n1..3\n${summary(report().counts)}`,
    flat.replace('1..3\n', ''),
    flat.replace('1..3', '1..'),
    flat.replace('# Subtest: c\nok 3 - c\n', ''),
    flat.replace('ok 3 - c', 'ok 2 - c'),
    flat.replace('ok 3 - c', 'ok 3 - c\nok 3 - c'),
  ]) assert.equal(parseIntegrationCounts(invalid), null);
});

test('rejects inconsistent counters and truncated reports', () => {
  for (const invalid of [
    flat.replace('# pass 3', '# pass 2'),
    flat.replace('ok 3 - c', 'not ok 3 - c'),
    flat.replace('ok 3 - c', 'ok 3 - c # SKIP'),
    flat.replace('# duration_ms 1.5', ''),
    flat.slice(0, flat.indexOf('# cancelled')),
    nested.replace('      ...\n', ''),
  ]) assert.equal(parseIntegrationCounts(invalid), null);
});

test('test error and missing or skipped scenarios are distinct from invalid evidence', () => {
  const complete = report();
  const counts = complete.counts;
  assert.deepEqual(integrationVerdict(suite, { ...complete, success: false, counts: { ...counts, pass: 2, fail: 1 } }),
    { error: 'INTEGRATION_TEST_FAILED', release: true });
  for (const partial of [{ ...counts, tests: 2, pass: 2 }, { ...counts, pass: 2, skipped: 1 }]) {
    assert.deepEqual(integrationVerdict(suite, { ...complete, counts: partial }),
      { error: 'INTEGRATION_SCENARIOS_MISSING', release: true });
  }
  for (const invalid of [null, { ...counts, pass: 4 }, parseIntegrationCounts('# tests 3')]) {
    assert.deepEqual(integrationVerdict(suite, { ...complete, counts: invalid }),
      { error: 'INTEGRATION_REPORT_INVALID', release: true });
  }
  assert.equal(parseIntegrationCounts('# tests 3\n# tests 3'), null);
});

test('drift and unknown integrity retain the lock across process restart', async () => {
  const directory = await mkdtemp(join(fileURLToPath(new URL('../../', import.meta.url)), '.td2-result-test-'));
  const path = join(directory, 'maintenance.lock');
  try {
    const finish = await acquireMaintenanceLock(directory, 'fresh-concurrency');
    const original = await readFile(path, 'utf8');
    const verdict = integrationVerdict(suite, { ...report(), fixtureIntegrity: false });
    assert.deepEqual(verdict, { error: 'INTEGRATION_FIXTURE_DRIFT', release: false });
    assert.deepEqual(integrationVerdict(suite, {}), { error: 'INTEGRATION_REPORT_INVALID', release: false });
    await finish(verdict.release);
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import { acquireMaintenanceLock } from ${JSON.stringify(new URL('./maintenance-lock.mjs', import.meta.url).href)};
      try { await acquireMaintenanceLock(process.argv[1], 'qualify-postinit'); }
      catch (error) { if (error.message === 'MAINTENANCE_LOCKED') process.exitCode = 1; }
    `, directory], { encoding: 'utf8', env: { SystemRoot: process.env.SystemRoot } });
    assert.equal(child.status, 1, child.stderr);
    assert.equal(await readFile(path, 'utf8'), original);
  } finally { await unlink(path); await rmdir(directory); }
});

test('pre-seed verification is a distinct, upgrade-only operation', () => {
  const { command, parameters } = maintenanceCommand(['verify-upgrade-preseed', 'upgrade-runtime', 'admin']);
  assert.equal(operationTarget(command, parameters), 'tripdex_upgrade');
  assert.throws(() => maintenanceCommand(['verify-upgrade-preseed', 'tripdex_fresh', 'runtime', 'admin']));
});
