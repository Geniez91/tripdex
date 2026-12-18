import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { test } from 'node:test';
import { concurrencyFlags, integrationSuites, maintenanceCommand, operationTarget } from './maintenance-plan.mjs';
import { processEnvironment } from './maintenance-cli.mjs';
import './integration-loopback.mjs';

test('only reviewed suites are accepted and the target cannot be overridden', () => {
  for (const suite of integrationSuites) {
    const { command, parameters } = maintenanceCommand(['fresh-integration', 'runtime', 'admin', suite]);
    assert.equal(operationTarget(command, parameters), 'tripdex_fresh');
  }
  for (const suite of ['../other', 'seed', 'covers.storage', 'photo-contest-vote-concurrency', 'tripdex_upgrade']) {
    assert.throws(() => maintenanceCommand(['fresh-integration', 'runtime', 'admin', suite]), /INTEGRATION_SUITE_REJECTED/);
  }
});

test('integration children reject external hosts and implicit connection targets before dialing', () => {
  assert.throws(() => connect({ host: 'external.invalid', port: 443 }), /NON_LOOPBACK_CONNECTION/);
  assert.throws(() => connect({ port: 5432 }), /NON_LOOPBACK_CONNECTION/);
});

test('concurrency opt-ins are suite-specific, not inherited, and fresh-only', () => {
  for (const [suite, flag] of Object.entries(concurrencyFlags)) {
    const args = ['runtime', 'admin', suite];
    assert.doesNotThrow(() => maintenanceCommand(['fresh-concurrency', ...args]));
    assert.throws(() => maintenanceCommand(['fresh-integration', ...args]));
    assert.equal(operationTarget('fresh-concurrency', args), 'tripdex_fresh');
    const inherited = { ...Object.fromEntries(Object.values(concurrencyFlags).map(key => [key, 'true'])),
      TRIPDEX_TEST_DATABASE_ISOLATED: 'true', DATABASE_URL: 'untrusted' };
    const normal = processEnvironment(inherited, '/isolated');
    assert.equal(normal[flag], undefined);
    assert.equal(normal.TRIPDEX_TEST_DATABASE_ISOLATED, undefined);
    assert.equal(normal.DATABASE_URL, undefined);
    const enabled = processEnvironment(inherited, '/isolated', 'verified', suite);
    assert.equal(enabled.TRIPDEX_TEST_DATABASE_ISOLATED, 'true');
    assert.equal(enabled[flag], 'true');
    assert.equal(Object.values(concurrencyFlags).filter(key => enabled[key]).length, 1);
  }
  assert.throws(() => maintenanceCommand(['fresh-concurrency', 'runtime', 'admin', '../arbitrary']));
});
