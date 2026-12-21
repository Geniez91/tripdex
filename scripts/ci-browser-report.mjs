import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function verifyBrowserReport(report, campaign) {
  const files = campaign === 'planner' ? ['passport.spec.ts'] :
    campaign === 'full' ? ['community.spec.ts', 'explorer.spec.ts', 'passport.spec.ts'] : [];
  const { stats, suites } = report;
  if (!files.length || !Number.isInteger(stats?.expected) || stats.expected <= 0 ||
      stats.skipped !== 0 || stats.unexpected !== 0 || stats.flaky !== 0 ||
      (campaign === 'planner' && stats.expected !== 2) || !Array.isArray(suites)) {
    throw new Error('Playwright campaign did not complete without failures, skips or retries.');
  }
  const counts = new Map(files.map(file => [file, 0]));
  function collect(suite) {
    for (const spec of suite.specs ?? []) {
      if (!counts.has(spec.file) || !spec.tests?.length ||
          spec.tests.some(test => test.status !== 'expected')) {
        throw new Error('Unexpected Playwright file or incomplete test result.');
      }
      counts.set(spec.file, counts.get(spec.file) + spec.tests.length);
    }
    for (const child of suite.suites ?? []) collect(child);
  }
  for (const suite of suites) collect(suite);
  if ([...counts.values()].some(count => count === 0) ||
      [...counts.values()].reduce((sum, count) => sum + count, 0) !== stats.expected) {
    throw new Error('Playwright report is missing expected file coverage or individual results.');
  }
  return stats.expected;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = JSON.parse(readFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, 'utf8'));
  const count = verifyBrowserReport(report, process.env.BROWSER_CAMPAIGN);
  console.log(`Verified ${count} passing Playwright tests across all expected files.`);
}
