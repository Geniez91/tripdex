import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { test } from 'node:test';
import { integrationSuites, maintenanceCommand, operationTarget } from './maintenance-plan.mjs';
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
