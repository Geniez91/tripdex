export const config = Object.freeze({
  project: 'tripdex-td2-pg', purpose: 'td2-pg-qualification',
  image: 'postgres:17-bookworm', context: 'desktop-linux',
  endpoint: 'npipe:////./pipe/dockerDesktopLinuxEngine',
  host: '127.0.0.1', port: '55432', user: 'td2_runtime',
  databases: ['tripdex_fresh', 'tripdex_upgrade'],
});

export class GuardError extends Error {}
const sqlStates = new Set(['28P01', '28000', '42501', '3D000', '3F000', '42P01', '42703', '42883', '42601',
  '08001', '08006', '53300', '57P03', '57014', '25006', '25P02', '23502', '23503', '23505', '23514']);
const workerCodes = new Set(['DATABASE_REJECTED', 'EXPECTED_SECRET_REJECTED', 'URL_REQUIRED', 'URL_REJECTED',
  'URL_PROTOCOL_REJECTED', 'URL_DESTINATION_REJECTED', 'URL_IDENTITY_REJECTED', 'URL_PASSWORD_REJECTED', 'URL_OPTIONS_REJECTED',
  'MARKER_REJECTED', 'SQL_IDENTITY_REJECTED', 'SQL_CLUSTER_MARKER_REJECTED', 'SQL_VERSION_REJECTED',
  'SQL_EMPTY_DATABASE_REJECTED', 'SQL_PRIVILEGES_REJECTED', 'SQL_ADMIN_ROLE_REJECTED', 'SQL_RUNTIME_ROLE_REJECTED',
  'SQL_SESSIONS_REJECTED', 'SQL_SESSION_STATE_REJECTED', 'SQL_OBSERVATION_REJECTED', 'SQL_IMPORT_FAILED',
  'SQL_QUALIFICATION_REJECTED', ...[...sqlStates].map(code => `SQLSTATE_${code}`)]);
for (const code of ['MAINTENANCE_COMMAND_REJECTED', 'MAINTENANCE_TARGET_REJECTED', 'MAINTENANCE_CLI_FAILED',
  'MAINTENANCE_ALREADY_RUNNING', 'MAINTENANCE_CLEANUP_REQUIRED', 'BOOTSTRAP_IDENTITY_REJECTED',
  'MIGRATOR_ROLE_REJECTED', 'MIGRATOR_IDENTITY_REJECTED', 'PREVIEW_INPUT_CHANGED', 'PREVIEW_RECEIPT_MISMATCH',
  'PREVIEW_RECEIPT_REQUIRED', 'DATABASE_ALREADY_INITIALIZED', 'MIGRATION_MARKER_REJECTED', 'MIGRATION_PHASE_REJECTED',
  'SEED_SELECTION_REJECTED', 'SEED_BUILD_REJECTED', 'STAGE_PATH_REJECTED', 'SQL_POSTINIT_REJECTED',
  'MAINTENANCE_LOCKED', 'MAINTENANCE_LOCK_CHANGED', 'RUNTIME_PRISMA_IDENTITY_REJECTED', 'RUNTIME_PROOF_FAILED',
  'MIGRATION_HISTORY_REJECTED', 'CURRENT_INVALID_INDEX', 'CURRENT_UNVALIDATED_CONSTRAINT', 'DIRECT_CLIENT_ACCESS_REJECTED',
  'HISTORICAL_FIXTURE_SNAPSHOT_MISSING', 'HISTORICAL_FIXTURES_REQUIRE_EMPTY_TABLES', 'PROGRESSION_FIXTURE_SNAPSHOT_MISSING',
  'PROGRESSION_FIXTURES_REQUIRE_EMPTY_TABLES', 'SEEDS_CHANGED_HISTORICAL_FACTS', 'SEEDS_NOT_IDEMPOTENT',
  'UNIVERSAL_FIXTURE_COUNTRY_MISSING', 'UPGRADE_DEFAULTS_REJECTED', 'HISTORICAL_FIXTURE_CHANGED',
  'ACHIEVEMENT_BACKFILL_REJECTED', 'PROGRESSION_FIXTURE_CHANGED', 'COLLECTION_BACKFILL_REJECTED',
  'CURRENT_TABLE_OWNERSHIP_OR_RLS_REJECTED', 'COUNTRY_CATALOG_MISMATCH', 'CITY_CATALOG_MISMATCH',
  'COLLECTION_CATALOG_MISMATCH', 'MAINTENANCE_CLI_INTERRUPTED', 'RUNTIME_METADATA_GRANTS_REJECTED']) workerCodes.add(code);

export function safeWorkerCode(code) {
  return typeof code === 'string' && workerCodes.has(code) ? code : 'SQL_QUALIFICATION_REJECTED';
}

export function workerFailure(error, importing = false) {
  if (importing) return 'SQL_IMPORT_FAILED';
  if (error instanceof GuardError) return safeWorkerCode(error.message);
  return error && typeof error === 'object' && sqlStates.has(error.code)
    ? `SQLSTATE_${error.code}` : 'SQL_QUALIFICATION_REJECTED';
}

export function requireSafe(condition, code) {
  if (!condition) throw new GuardError(code);
}

export function parseCommand(args) {
  const [command, ...parameters] = args;
  const arity = { prepare: 0, 'pin-image': 0, 'pin-container': 3, qualify: 2 };
  requireSafe(Object.hasOwn(arity, command) && parameters.length === arity[command], 'COMMAND_REJECTED');
  if (command === 'pin-container') requireSafe(/^[a-f0-9]{64}$/.test(parameters[0]), 'CONTAINER_ID_REJECTED');
  if (command === 'qualify') requireSafe(config.databases.includes(parameters[0]), 'DATABASE_REJECTED');
  return { command, parameters };
}

export function targetUrl(raw, database, password) {
  requireSafe(config.databases.includes(database), 'DATABASE_REJECTED');
  requireSafe(typeof password === 'string' && /^[a-f0-9]{64}$/.test(password), 'EXPECTED_SECRET_REJECTED');
  requireSafe(typeof raw === 'string' && raw.length > 0, 'URL_REQUIRED');
  let url;
  try { url = new URL(raw); } catch { throw new GuardError('URL_REJECTED'); }
  requireSafe(url.protocol === 'postgresql:', 'URL_PROTOCOL_REJECTED');
  requireSafe(url.hostname === config.host && url.port === config.port, 'URL_DESTINATION_REJECTED');
  requireSafe(url.pathname === `/${database}` && url.username === config.user, 'URL_IDENTITY_REJECTED');
  requireSafe(url.password === password, 'URL_PASSWORD_REJECTED');
  requireSafe(!url.search && !url.hash && raw === url.href, 'URL_OPTIONS_REJECTED');
  return { host: config.host, port: Number(config.port), database, user: config.user, password };
}

export function childEnvironment(source) {
  const keys = ['SystemRoot', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'PATH'];
  return Object.fromEntries(keys.filter(key => typeof source[key] === 'string').map(key => [key, source[key]]));
}

export function localContext(context) {
  requireSafe(context?.Name === config.context && context.Endpoints?.docker?.Host === config.endpoint, 'DOCKER_CONTEXT_REJECTED');
}

export function pinnedImage(image) {
  requireSafe(/^sha256:[a-f0-9]{64}$/.test(image?.Id), 'IMAGE_ID_REJECTED');
  requireSafe(image.Os === 'linux' && image.RepoTags?.includes(config.image), 'IMAGE_TAG_REJECTED');
  const digest = image.RepoDigests?.find(value => /^(docker.io\/library\/)?postgres@sha256:[a-f0-9]{64}$/.test(value));
  requireSafe(digest, 'IMAGE_DIGEST_REQUIRED');
  return { imageId: image.Id, digest };
}

export function containerIdentity(container, state, expectedId) {
  requireSafe(/^[a-f0-9]{64}$/.test(expectedId) && container?.Id === expectedId, 'CONTAINER_ID_MISMATCH');
  requireSafe(container.Name === `/${config.project}`, 'CONTAINER_NAME_REJECTED');
  const labels = container.Config?.Labels;
  requireSafe(labels?.['com.docker.compose.project'] === config.project && labels?.['com.docker.compose.service'] === 'postgres' &&
    labels?.['com.tripdex.purpose'] === config.purpose && labels?.['com.tripdex.cluster-marker'] === state.marker, 'CONTAINER_LABELS_REJECTED');
  requireSafe(container.Config.Image === state.digest && container.Image === state.imageId, 'CONTAINER_IMAGE_REJECTED');
  requireSafe(container.State?.Running === true && container.State.Health?.Status === 'healthy', 'CONTAINER_NOT_HEALTHY');
  const host = container.HostConfig;
  requireSafe(host && host.Privileged === false && host.RestartPolicy?.Name === 'no' && host.NanoCpus === 2_000_000_000 &&
    host.Memory === 2_147_483_648 && host.MemorySwap === 2_147_483_648 && host.PidsLimit === 128, 'CONTAINER_LIMITS_REJECTED');
  requireSafe(!host.PidMode && !host.IpcMode?.startsWith('host') && !(host.CapAdd?.length) &&
    host.SecurityOpt?.includes('no-new-privileges:true'), 'CONTAINER_PRIVILEGES_REJECTED');
  const binding = container.NetworkSettings?.Ports;
  requireSafe(binding && Object.keys(binding).length === 1 && binding['5432/tcp']?.length === 1 &&
    binding['5432/tcp'][0].HostIp === config.host && binding['5432/tcp'][0].HostPort === config.port, 'CONTAINER_PORT_REJECTED');
  requireSafe(Object.keys(container.NetworkSettings?.Networks ?? {}).join() === `${config.project}-isolated`, 'CONTAINER_NETWORK_REJECTED');
  const allowed = new Set(['/var/lib/postgresql/data', '/docker-entrypoint-initdb.d/10-td2.sql',
    '/run/secrets/admin-password', '/run/secrets/runtime-password', '/run/secrets/cluster-marker']);
  requireSafe(container.Mounts?.length === allowed.size && container.Mounts.every(mount => allowed.has(mount.Destination) &&
    !/docker\.sock|docker_engine/i.test(mount.Source ?? '') && (mount.Destination === '/var/lib/postgresql/data'
      ? mount.Type === 'volume' && mount.Name === `${config.project}-data` && mount.RW === true : mount.Type === 'bind' && mount.RW === false)), 'CONTAINER_MOUNTS_REJECTED');
}

export function isolatedNetwork(network, containerId) {
  requireSafe(network?.Name === `${config.project}-isolated` && network.Internal === false && network.Driver === 'bridge' &&
    network.Labels?.['com.docker.compose.project'] === config.project && network.Labels?.['com.tripdex.purpose'] === config.purpose, 'DOCKER_NETWORK_REJECTED');
  requireSafe(Object.keys(network.Containers ?? {}).join() === containerId, 'DOCKER_NETWORK_MEMBERS_REJECTED');
}

function sqlCommonIdentity(row, database, marker) {
  requireSafe(row?.database === database && row.username === config.user && row.sessionUser === config.user, 'SQL_IDENTITY_REJECTED');
  requireSafe(row.marker === marker && row.markerCount === 1 && row.purpose === config.purpose, 'SQL_CLUSTER_MARKER_REJECTED');
  requireSafe(row.version >= 170000 && row.version < 180000 && row.recovery === false, 'SQL_VERSION_REJECTED');
  requireSafe(row.owner === 'td2_owner' && row.memberships === 0, 'SQL_EMPTY_DATABASE_REJECTED');
  requireSafe(row.runtimeCreate === false && row.guardCreate === false && row.anonConnect === false &&
    row.authenticatedConnect === false, 'SQL_PRIVILEGES_REJECTED');
  const roles = new Map((row.roles ?? []).map(role => [role.rolname, role]));
  requireSafe(roles.size === 5 && roles.get('td2_admin')?.rolsuper === true && roles.get('td2_admin')?.rolcanlogin === true, 'SQL_ADMIN_ROLE_REJECTED');
  for (const name of ['td2_owner', config.user, 'anon', 'authenticated']) {
    const role = roles.get(name);
    requireSafe(role && role.rolsuper === false && role.rolbypassrls === false && role.rolcreatedb === false &&
      role.rolcreaterole === false && role.rolreplication === false && role.rolinherit === false &&
      role.rolcanlogin === (name === config.user), 'SQL_RUNTIME_ROLE_REJECTED');
  }
}

export function sqlIdentity(row, database, marker) {
  sqlCommonIdentity(row, database, marker);
  requireSafe(row.appRelations === 0, 'SQL_EMPTY_DATABASE_REJECTED');
}

export function sqlPostInitIdentity(row, database, marker) {
  sqlCommonIdentity(row, database, marker);
  requireSafe(Number.isInteger(row.appRelations) && row.appRelations > 0 && row.wrongOwners === 0, 'SQL_POSTINIT_REJECTED');
}

export function sqlSessions(sessions, observations, database) {
  requireSafe(sessions.length === 3 && new Set(sessions.map(session => session.pid)).size === 3, 'SQL_SESSIONS_REJECTED');
  for (const session of sessions) {
    requireSafe(Number.isInteger(session.pid) && session.pid > 0 && session.database === database &&
      session.username === config.user && session.sessionUser === config.user && session.readOnly === 'on' &&
      session.defaultIsolation === 'read committed' && session.transactionIsolation === 'read committed', 'SQL_SESSION_STATE_REJECTED');
  }
  requireSafe(observations.length === 3 && new Set(observations.map(row => row.pid)).size === 3 &&
    observations.every(row => sessions.some(session => session.pid === row.pid) && row.database === database &&
      row.username === config.user && Array.isArray(row.blockers) && row.blockers.length === 0), 'SQL_OBSERVATION_REJECTED');
}
