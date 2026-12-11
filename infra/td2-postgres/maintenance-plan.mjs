import { createHash } from 'node:crypto';
import { config, requireSafe } from './guard.mjs';

export const baseline = '2eb63791ccfe094ffab517f88028837b91688b7c';
export const hashes = Object.freeze({
  legacy: '1273dac3f4a52ea218b71d2d1995c8b4e8d9ed6df2297b8252ec6e2413da52a9',
  foundation: 'a64a4992105bbbe301079b9ed15f6fcba5a879b0ea5a11fb07acde45de2c3054',
  current: 'e66716fdb0c2095251d6b2fa4138f5d3e4ba0861e6ced00fefc85433dcc7ba6d',
});
export const migrationNames = Object.freeze([
  '20261008T2238_add_place_foundation', '20261020T1658_add_city_wikidata_identity',
  '20261117T0005_add_universal_collection', '20261117T0041_add_personal_preferences',
  '20261117T1533_restrict_preference_access', '20261120T1625_privacy_foundation',
  '20261123T1408_social_relationships', '20261123T1524_personal_progression',
]);

export const maintenanceCommands = Object.freeze({
  'artifacts-check': 0,
  'fresh-preview': 2, 'fresh-init': 3, 'upgrade-preview': 2, 'upgrade-init': 3,
  'upgrade-fixtures': 2, 'progression-fixtures': 2,
  'upgrade-migrations-preview': 3, 'upgrade-migrate': 4,
  'qualify-postinit': 3, 'seed-catalogs': 3,
  'verify-upgrade-preseed': 2,
  'fresh-integration': 3,
  'fresh-concurrency': 3,
});

export const concurrencyFlags = Object.freeze({
  'photo-contest-vote-concurrency': 'RUN_PHOTO_CONTEST_CONCURRENCY',
  'place-materialization-concurrency': 'RUN_PLACE_MATERIALIZATION_CONCURRENCY',
});

export const integrationSuites = Object.freeze([
  'users', 'database', 'places', 'place-materialization', 'city-photos',
  'community', 'community-activity', 'community-country-explorer',
  'privacy', 'preferences', 'relationships', 'traveler-profile',
  'traveler-discovery', 'inspiration', 'travel-activity', 'photo-contests',
  'weekly-photo-contest', 'catalogs', 'sql-roles',
]);

export function maintenanceCommand(args) {
  const [command, ...parameters] = args;
  requireSafe(Object.hasOwn(maintenanceCommands, command) && parameters.length === maintenanceCommands[command], 'MAINTENANCE_COMMAND_REJECTED');
  if (['qualify-postinit', 'seed-catalogs'].includes(command)) requireSafe(config.databases.includes(parameters[0]), 'DATABASE_REJECTED');
  if (command === 'fresh-integration') requireSafe(integrationSuites.includes(parameters[2]), 'INTEGRATION_SUITE_REJECTED');
  if (command === 'fresh-concurrency') requireSafe(Object.hasOwn(concurrencyFlags, parameters[2]), 'CONCURRENCY_SUITE_REJECTED');
  if (command.startsWith('upgrade-migration') || command === 'upgrade-migrate')
    requireSafe(['foundation', 'progression'].includes(parameters[2]), 'MIGRATION_PHASE_REJECTED');
  if (['fresh-init', 'upgrade-init', 'upgrade-migrate'].includes(command))
    requireSafe(/^[a-f0-9]{64}$/.test(parameters.at(-1)), 'PREVIEW_RECEIPT_REQUIRED');
  return { command, parameters };
}

export function operationTarget(command, parameters) {
  return ['qualify-postinit', 'seed-catalogs'].includes(command) ? parameters[0] :
    command.startsWith('fresh-') ? 'tripdex_fresh' : 'tripdex_upgrade';
}

export function maintenanceTarget(raw, database, password, role = 'td2_admin') {
  requireSafe(config.databases.includes(database) && ['td2_admin', 'td2_migrator'].includes(role), 'MAINTENANCE_TARGET_REJECTED');
  requireSafe(typeof password === 'string' && /^[a-f0-9]{64}$/.test(password), 'EXPECTED_SECRET_REJECTED');
  let url;
  try { url = new URL(raw); } catch { requireSafe(false, 'URL_REJECTED'); }
  requireSafe(url.protocol === 'postgresql:' && url.hostname === config.host && url.port === config.port &&
    url.pathname === `/${database}` && url.username === role && url.password === password &&
    !url.search && !url.hash && raw === url.href, 'MAINTENANCE_TARGET_REJECTED');
  return { host: config.host, port: Number(config.port), database, user: role, password };
}

export function migratorUrl(database, password) {
  const raw = `postgresql://td2_migrator:${password}@${config.host}:${config.port}/${database}`;
  maintenanceTarget(raw, database, password, 'td2_migrator');
  const url = new URL(raw);
  url.searchParams.set('options', '-c role=td2_owner');
  return url.href;
}

export function cliArguments(kind, phase) {
  if (kind === 'emit') return ['contract', 'emit'];
  if (kind === 'preview') return ['db', 'init', '--dry-run'];
  if (kind === 'init') return ['db', 'init'];
  if (kind === 'verify') return ['db', 'verify'];
  if (kind === 'log') return ['migration', 'log'];
  requireSafe(['show', 'migrate'].includes(kind) && ['foundation', 'progression'].includes(phase), 'CLI_OPERATION_REJECTED');
  return ['db', 'migrate', ...(kind === 'show' ? ['--show'] : []), '--to', hashes[phase === 'foundation' ? 'foundation' : 'current']];
}

export function digest(value) { return createHash('sha256').update(value).digest('hex'); }
export function redact(text, secrets = []) {
  let result = String(text).replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[REDACTED_DATABASE_URL]');
  for (const secret of secrets.filter(value => typeof value === 'string' && value.length > 0)) result = result.split(secret).join('[REDACTED]');
  return result;
}

export function validateReceipt(receipt, expected, approval) {
  const { approvalHash, ...content } = receipt;
  requireSafe(approvalHash === approval && digest(JSON.stringify(content)) === approval, 'PREVIEW_RECEIPT_MISMATCH');
  for (const key of ['database', 'marker', 'containerId', 'sourceFingerprint', 'stateFingerprint', 'origin', 'destination', 'operation'])
    requireSafe(receipt[key] === expected[key], 'PREVIEW_INPUT_CHANGED');
}
