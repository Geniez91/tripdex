import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectCampaigns } from './ci-impact.mjs';

for (const [description, paths, risk, expected] of [
  ['documentation only', ['docs/ci.md'], false, ['none', 'none']],
  ['root agent guide only', ['AGENTS.md'], false, ['none', 'none']],
  ['skill guide only', ['.agents/skills/targeted-validation/SKILL.md'], false, ['none', 'none']],
  ['agent guides mixed with a known Planner change', ['AGENTS.md', '.agents/skills/targeted-validation/SKILL.md', 'apps/web/app/pages/planner/index.vue'], false, ['none', 'planner']],
  ['agent guides mixed with an unknown product change', ['AGENTS.md', 'apps/api/src/new-domain/service.ts'], false, ['full', 'full']],
  ['agent guides mixed with a workflow', ['AGENTS.md', '.github/workflows/ci.yml'], false, ['full', 'full']],
  ['agent guides mixed with a selector script', ['AGENTS.md', 'scripts/ci-impact.mjs'], false, ['full', 'full']],
  ['executable alongside a skill guide', ['.agents/skills/targeted-validation/scripts/check.mjs'], false, ['full', 'full']],
  ['unrecognized skill metadata', ['.agents/skills/targeted-validation/agents/openai.yaml'], false, ['full', 'full']],
  ['elevated risk overrides documentation-only classification', ['AGENTS.md', '.agents/skills/tripdex-code-review/SKILL.md'], true, ['full', 'full']],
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
