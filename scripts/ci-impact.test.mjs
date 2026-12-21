import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectCampaigns } from './ci-impact.mjs';

for (const [description, paths, risk, expected] of [
  ['documentation only', ['docs/ci.md'], false, ['none', 'none']],
  ['planner API', ['apps/api/src/trip-projects/trip-project.service.ts'], false, ['planner', 'none']],
  ['planner UI', ['apps/web/app/pages/planner/[id].vue'], false, ['none', 'planner']],
  ['mixed planner API and UI', ['apps/web/app/pages/planner/index.vue', 'apps/api/test/trip-projects.integration.mjs'], false, ['planner', 'planner']],
  ['shared Web code', ['apps/web/app/components/maps/MapLibreGeographicMap.vue'], false, ['none', 'full']],
  ['lockfile', ['package-lock.json'], false, ['full', 'full']],
  ['unknown or missing diff', undefined, false, ['full', 'full']],
  ['elevated risk cannot narrow coverage', ['docs/ci.md'], true, ['full', 'full']],
  ['schema and planner', ['apps/api/src/prisma/contract.prisma', 'apps/web/app/pages/planner/index.vue'], false, ['full', 'full']],
]) {
  test(`selects campaigns for ${description}`, () => {
    // Arrange
    const [postgres, browser] = expected;

    // Act
    const actual = selectCampaigns(paths, risk);

    // Assert
    assert.deepEqual(actual, { postgres, browser });
  });
}
