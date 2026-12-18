// TAP counts include the parent test for each nested concurrency suite.
const expected = new Map([
  ['users', 5], ['database', 1], ['places', 1], ['place-materialization', 1], ['city-photos', 1],
  ['community', 1], ['community-activity', 1], ['community-country-explorer', 1], ['privacy', 1],
  ['preferences', 1], ['relationships', 1], ['traveler-profile', 1], ['traveler-discovery', 1],
  ['inspiration', 1], ['travel-activity', 1], ['photo-contests', 22], ['weekly-photo-contest', 4],
  ['photo-contest-vote-concurrency', 10], ['place-materialization-concurrency', 3],
]);
const counters = ['tests', 'pass', 'fail', 'skipped', 'cancelled', 'todo'];

export function parseIntegrationCounts(output) {
  const lines = output.trimEnd().split(/\r?\n/);
  if (lines.shift() !== 'TAP version 13' || !/^# duration_ms \d+(?:\.\d+)?$/.test(lines.pop())) return null;
  const summary = {}, observed = { tests: 0, pass: 0, fail: 0, skipped: 0, todo: 0 };
  const scopes = [{ slots: 0 }];
  let yamlIndent = null, resultIndent = null;
  for (const line of lines) {
    if (yamlIndent !== null) {
      if (line === yamlIndent + '...') yamlIndent = null;
      else if (!line.startsWith(yamlIndent) && line.trim()) return null;
      continue;
    }
    if (!line.trim()) continue;
    const yaml = /^( +)---$/.exec(line);
    if (yaml) {
      if (yaml[1].length !== resultIndent + 2 || resultIndent === null) return null;
      yamlIndent = yaml[1];
      resultIndent = null;
      continue;
    }
    resultIndent = null;
    const [indent] = /^ */.exec(line);
    const depth = indent.length / 4;
    const content = line.slice(indent.length);
    if (!Number.isInteger(depth)) return null;
    if (scopes[0].closed) {
      const count = /^# (tests|pass|fail|skipped|cancelled|todo|suites) (\d+)$/.exec(content);
      if (depth !== 0 || !count || Object.hasOwn(summary, count[1])) return null;
      summary[count[1]] = Number(count[2]);
      continue;
    }
    const heading = /^# Subtest: (.+)$/.exec(content);
    if (heading) {
      // The child's header opens a scope underneath a pending parent test.
      if (depth === scopes.length && scopes.at(-1).pending) scopes.push({ slots: 0 });
      const scope = scopes[depth];
      if (depth !== scopes.length - 1 || scope.closed || scope.pending) return null;
      scope.pending = heading[1];
      continue;
    }
    if (content.startsWith('#')) continue;
    const scope = scopes[depth];
    if (!scope || scope.closed) return null;
    const plan = /^1\.\.(\d+)$/.exec(content);
    if (plan) {
      if (scope.pending || scopes.length !== depth + 1 || Number(plan[1]) !== scope.slots) return null;
      scope.closed = true;
      continue;
    }
    if (scopes.length === depth + 2 && scopes.at(-1).closed) scopes.pop();
    const result = /^(ok|not ok) ([1-9]\d*) - (.+?)(?: # (SKIP|TODO)(?: .*)?)?$/.exec(content);
    if (!result || depth !== scopes.length - 1 || result[3] !== scope.pending ||
        Number(result[2]) !== scope.slots + 1) return null;
    scope.pending = undefined;
    scope.slots++;
    observed.tests++;
    observed[result[4] === 'SKIP' ? 'skipped' : result[4] === 'TODO' ? 'todo' : result[1] === 'ok' ? 'pass' : 'fail']++;
    resultIndent = indent.length;
  }
  if (!scopes[0].closed || yamlIndent !== null ||
      ![...counters, 'suites'].every(key => Number.isSafeInteger(summary[key])) || summary.suites !== 0 ||
      !['tests', 'pass', 'skipped', 'todo'].every(key => observed[key] === summary[key]) ||
      observed.fail !== summary.fail + summary.cancelled) return null;
  delete summary.suites;
  return summary;
}

export function integrationVerdict(suite, result) {
  if (result?.fixtureIntegrity === false) return { error: 'INTEGRATION_FIXTURE_DRIFT', release: false };
  if (result?.fixtureIntegrity !== true) return { error: 'INTEGRATION_REPORT_INVALID', release: false };
  if (suite === 'catalogs') {
    const valid = result.countries === 249 && result.cities === 11610 && result.members === 21;
    return { error: valid ? null : 'INTEGRATION_REPORT_INVALID', release: true };
  }
  if (suite === 'sql-roles') {
    const valid = result.denied === 28 && result.preferenceWriteDenials === 18;
    return { error: valid ? null : 'INTEGRATION_REPORT_INVALID', release: true };
  }
  const { counts, success } = result;
  const total = expected.get(suite);
  if (!total || result.suite !== suite || typeof success !== 'boolean' || !counts ||
      !counters.every(key => Number.isSafeInteger(counts[key]) && counts[key] >= 0) ||
      counts.pass + counts.fail + counts.skipped + counts.cancelled + counts.todo !== counts.tests) {
    return { error: 'INTEGRATION_REPORT_INVALID', release: true };
  }
  if (!success || counts.fail || counts.cancelled) return { error: 'INTEGRATION_TEST_FAILED', release: true };
  if (counts.tests !== total || counts.pass !== total) return { error: 'INTEGRATION_SCENARIOS_MISSING', release: true };
  return { error: null, release: true };
}
