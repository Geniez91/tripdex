import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyBrowserReport } from './ci-browser-report.mjs';

const expected = file => ({ file, tests: [{ status: 'expected' }] });

test('accepts a complete report including nested suites', () => {
  // Arrange
  const report = {
    stats: { expected: 3, skipped: 0, unexpected: 0, flaky: 0 },
    suites: [
      { suites: [{ specs: [expected('community.spec.ts')] }] },
      { specs: [expected('explorer.spec.ts'), expected('passport.spec.ts')] },
    ],
  };

  // Act
  const count = verifyBrowserReport(report, 'full');

  // Assert
  assert.equal(count, 3);
});

test('refuses a green summary when a full-campaign file is missing', () => {
  // Arrange
  const report = {
    stats: { expected: 2, skipped: 0, unexpected: 0, flaky: 0 },
    suites: [{ specs: [expected('explorer.spec.ts'), expected('passport.spec.ts')] }],
  };

  // Act
  const verify = () => verifyBrowserReport(report, 'full');

  // Assert
  assert.throws(verify, /missing expected file coverage/);
});
