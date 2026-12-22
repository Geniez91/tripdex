import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const noExtraChecks = { postgres: 'none', browser: 'none' };
const full = { postgres: 'full', browser: 'full' };

export function selectCampaigns(paths, elevatedRisk = false) {
  if (elevatedRisk || !paths?.length) return { ...full };
  const result = { ...noExtraChecks };
  for (const path of paths) {
    if (/^(docs\/.+\.md|README\.md|AGENTS\.md|\.agents\/skills\/[^/]+\/SKILL\.md)$/.test(path) ||
        path.startsWith('apps/web/test/unit/')) continue;
    if (/^apps\/api\/(src\/trip-projects\/|test\/trip-projects\.integration\.mjs$)/.test(path)) {
      if (result.postgres === 'none') result.postgres = 'planner';
      continue;
    }
    if (/^apps\/web\/app\/(pages\/planner\/|services\/api\/trip-projects\.ts$|types\/interfaces\/trip-projects\.ts$)/.test(path)) {
      if (result.browser === 'none') result.browser = 'planner';
      continue;
    }
    if (path.startsWith('apps/web/')) {
      result.browser = 'full';
      continue;
    }
    // Unknown paths, contracts, migrations, dependencies and workflow changes can cross boundaries.
    return { ...full };
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.env.PR_BASE_SHA;
  let paths;
  try {
    if (!/^[0-9a-f]{40}$/.test(base ?? '')) throw new Error('Missing PR base');
    execFileSync('git', ['merge-base', '--is-ancestor', base, 'HEAD']);
    paths = execFileSync('git', ['diff', '--name-only', '-z', '--no-renames', base, 'HEAD'], {
      encoding: 'utf8',
    }).split('\0').filter(Boolean);
  } catch {
    console.log('Impact unavailable; running both full campaigns.');
  }
  const { postgres, browser } = selectCampaigns(paths, process.env.ELEVATED_RISK === 'true');
  appendFileSync(process.env.GITHUB_OUTPUT, `postgres=${postgres}\nbrowser=${browser}\n`);
}
