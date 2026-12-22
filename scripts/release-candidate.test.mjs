import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateReleaseCandidate } from './release-candidate.mjs';

const candidate = {
  ref: 'refs/heads/develop',
  candidateSha: 'a'.repeat(40),
  checkoutSha: 'a'.repeat(40),
  eventSha: 'a'.repeat(40),
  baseSha: 'b'.repeat(40),
  version: '0.1.0-rc.1',
  rootVersion: '0.1.0',
};

for (const [description, overrides, error] of [
  ['accepts the current root version as a release candidate', {}, null],
  ['accepts the stable version on master', { version: '0.1.0', ref: 'refs/heads/master' }, null],
  ['rejects a different checkout', { checkoutSha: 'b'.repeat(40) }, /checkout/],
  ['rejects a different event SHA', { eventSha: 'b'.repeat(40) }, /event SHA/],
  ['rejects an ambiguous baseline', { baseSha: 'develop' }, /full commit SHA/],
  ['rejects the same baseline', { baseSha: 'a'.repeat(40) }, /distinct/],
  ['rejects feature branches', { ref: 'refs/heads/feature/draft' }, /develop or master/],
  ['rejects tag events', { ref: 'refs/tags/v0.1.0' }, /develop or master/],
  ['rejects an unapproved version change', { version: '0.2.0' }, /root package.json/],
  ['rejects a malformed pre-release', { version: '0.1.0-rc.01' }, /positive -rc.N/],
  ['rejects a trailing line break', { version: '0.1.0\n' }, /root package.json/],
]) {
  test(description, () => {
    // Arrange
    const input = { ...candidate, ...overrides };

    // Act
    const validate = () => validateReleaseCandidate(input);

    // Assert
    if (error) assert.throws(validate, error);
    else assert.doesNotThrow(validate);
  });
}
