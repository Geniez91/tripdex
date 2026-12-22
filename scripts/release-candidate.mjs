import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function validateReleaseCandidate({
  ref, candidateSha, checkoutSha, eventSha, baseSha, version, rootVersion,
}) {
  if (ref !== 'refs/heads/develop' && ref !== 'refs/heads/master') {
    throw new Error('Choose the develop or master branch, not a feature branch or tag.');
  }
  const sha = /^[a-f0-9]{40}$/;
  if (!sha.test(candidateSha ?? '') || candidateSha !== checkoutSha || candidateSha !== eventSha) {
    throw new Error('Candidate SHA must match the checkout and workflow event SHA.');
  }
  if (!sha.test(baseSha ?? '') || baseSha === candidateSha) {
    throw new Error('Release baseline must be a distinct full commit SHA.');
  }
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-rc\.[1-9]\d*)?$/.exec(version ?? '');
  if (!match || match[0] !== version || match.slice(1, 4).join('.') !== rootVersion) {
    throw new Error('Use the version in the root package.json, optionally with a positive -rc.N suffix.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = JSON.parse(readFileSync('package.json', 'utf8'));
  validateReleaseCandidate({
    ref: process.env.GITHUB_REF,
    checkoutSha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    eventSha: process.env.GITHUB_SHA,
    candidateSha: process.env.CANDIDATE_SHA,
    baseSha: process.env.RELEASE_BASELINE,
    version: process.env.CANDIDATE_VERSION,
    rootVersion: root.version,
  });
  console.log('Release candidate identity and version verified.');
}
