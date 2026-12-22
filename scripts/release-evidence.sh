#!/usr/bin/env bash
set -euo pipefail

if [[ ${GITHUB_EVENT_NAME:-} == pull_request ]]; then
  # GitHub tests refs/pull/9/merge, not the head commit in isolation.
  [[ $GITHUB_REF == refs/pull/9/merge && $CANDIDATE_VERSION == 0.1.0 ]]
  [[ $CANDIDATE_SHA =~ ^[0-9a-f]{40}$ && $RELEASE_BASELINE =~ ^[0-9a-f]{40}$ && $GITHUB_SHA =~ ^[0-9a-f]{40}$ ]]
  [[ $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
  [[ $(git show -s --format=%P HEAD) == "$RELEASE_BASELINE $CANDIDATE_SHA" ]]
  [[ $(node -p 'require("./package.json").version') == "$CANDIDATE_VERSION" ]]
else
  node scripts/release-candidate.mjs
fi

test -s release-preview/api.tar.gz
test -s release-preview/web.tar.gz
{
  printf '# TripDex v%s — draft changelog\n\n' "$CANDIDATE_VERSION"
  printf 'Review compatibility, migration requirements and generated changes before release.\n\n'
  git log --no-merges --format='- %s (%h)' "$RELEASE_BASELINE..$CANDIDATE_SHA"
} > release-preview/CHANGELOG.md
node -e 'const {CANDIDATE_VERSION: version, CANDIDATE_SHA: candidateSha, GITHUB_SHA: testedSha, RELEASE_BASELINE: baseSha, GITHUB_RUN_ID: runId, GITHUB_RUN_ATTEMPT: attempt} = process.env; console.log(JSON.stringify({version, candidateSha, testedSha, baseSha, runId, attempt}, null, 2))' > release-preview/release.json
cd release-preview
sha256sum api.tar.gz web.tar.gz CHANGELOG.md release.json > SHA256SUMS
sha256sum --check SHA256SUMS
