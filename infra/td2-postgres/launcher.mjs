import { execFile, fork } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { childEnvironment, config, containerIdentity, GuardError, isolatedNetwork, localContext,
  parseCommand, pinnedImage, requireSafe, safeWorkerCode, targetUrl } from './guard.mjs';
import { maintenanceCommands } from './maintenance-plan.mjs';
import { runMaintenance } from './maintenance-launcher.mjs';
import { acquireMaintenanceLock } from './maintenance-lock.mjs';

const directory = dirname(fileURLToPath(import.meta.url));
const workspace = resolve(directory, '../..');
const local = join(workspace, 'artifacts', 'td2-postgres');
const statePath = join(local, 'identity.json');
const environment = childEnvironment(process.env);
const docker = join(homedir(), 'AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe');
const execute = promisify(execFile);

async function dockerJson(args, inspectContext = false) {
  const { stdout } = await execute(docker, inspectContext ? args : ['--host', config.endpoint, ...args], {
    env: environment, cwd: directory, windowsHide: true, timeout: 15_000, maxBuffer: 2_000_000,
  });
  const result = JSON.parse(stdout);
  requireSafe(Array.isArray(result) && result.length === 1, 'DOCKER_RESPONSE_REJECTED');
  return result[0];
}

async function checkContext() {
  localContext(await dockerJson(['context', 'inspect', config.context], true));
}

async function state() {
  const value = JSON.parse(await readFile(statePath, 'utf8'));
  requireSafe(value.format === 1 && /^[a-f0-9-]{36}$/.test(value.marker), 'LOCAL_IDENTITY_REJECTED');
  if (value.digest) requireSafe(/^(docker.io\/library\/)?postgres@sha256:[a-f0-9]{64}$/.test(value.digest) &&
    /^sha256:[a-f0-9]{64}$/.test(value.imageId), 'LOCAL_IMAGE_REJECTED');
  return value;
}

async function composeEnvironment(value) {
  await writeFile(join(local, 'compose.env'), `TD2_CLUSTER_MARKER=${value.marker}\nTD2_POSTGRES_IMAGE=${value.digest ?? config.image}\n`, { mode: 0o600 });
}

async function prepare() {
  requireSafe(!existsSync(local), 'LOCAL_DIRECTORY_ALREADY_EXISTS');
  await mkdir(dirname(local), { recursive: true });
  await mkdir(local);
  const value = { format: 1, marker: randomUUID() };
  const adminPassword = randomBytes(32).toString('hex');
  const runtimePassword = randomBytes(32).toString('hex');
  for (const [name, content] of [['admin-password', adminPassword], ['runtime-password', runtimePassword], ['cluster-marker', value.marker]])
    await writeFile(join(local, name), content, { flag: 'wx', mode: 0o600 });
  for (const database of config.databases)
    await writeFile(join(local, `${database}.url`), `postgresql://${config.user}:${runtimePassword}@${config.host}:${config.port}/${database}\n`, { flag: 'wx', mode: 0o600 });
  await writeFile(statePath, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  await composeEnvironment(value);
  process.stdout.write('Prepared ignored local credentials and cluster marker. No Docker or database operation ran.\n');
}

async function explicitUrl(path, database) {
  requireSafe(typeof path === 'string' && path.length > 0, 'EXPLICIT_URL_FILE_REQUIRED');
  const actual = await realpath(resolve(workspace, path));
  requireSafe(relative(await realpath(local), actual) === `${database}.url`, 'URL_FILE_REJECTED');
  const raw = (await readFile(actual, 'utf8')).trim();
  const password = (await readFile(join(local, 'runtime-password'), 'utf8')).trim();
  targetUrl(raw, database, password); // Before Docker calls, pg imports, or any connection.
  return { raw, password, database };
}

async function inspectIdentity(value, id) {
  requireSafe(value.digest && value.imageId, 'PINNED_IMAGE_REQUIRED');
  await checkContext();
  const container = await dockerJson(['container', 'inspect', id]);
  containerIdentity(container, value, id);
  const image = await dockerJson(['image', 'inspect', value.imageId]);
  requireSafe(image.Id === value.imageId && image.RepoDigests?.includes(value.digest), 'PINNED_IMAGE_MISMATCH');
  isolatedNetwork(await dockerJson(['network', 'inspect', `${config.project}-isolated`]), id);
}

async function sqlQualification(target, marker, mode = 'empty') {
  return new Promise((resolveResult, reject) => {
    // Only this fixed qualification worker can be launched. No generic command,
    // dotenv, application import, test opt-in, or inherited Node loader is used.
    const child = fork(join(directory, 'sql-worker.mjs'), [], {
      cwd: directory, env: environment, execArgv: [], silent: true, windowsHide: true,
    });
    const timeout = setTimeout(() => { child.kill(); reject(new GuardError('SQL_QUALIFICATION_TIMEOUT')); }, 20_000);
    let response;
    child.stdout.resume();
    child.stderr.resume();
    child.once('error', () => { clearTimeout(timeout); reject(new GuardError('SQL_WORKER_FAILED')); });
    child.on('message', message => { response = message; });
    child.once('exit', code => {
      clearTimeout(timeout);
      if (code === 0 && response?.ok === true && response.database === target.database) resolveResult(response);
      else reject(new GuardError(safeWorkerCode(response?.code)));
    });
    child.send({ ...target, marker, mode });
  });
}

async function main() {
  if (Object.hasOwn(maintenanceCommands, process.argv[2])) return runMaintenance(process.argv.slice(2), {
    workspace, local, environment, loadState: state, inspectIdentity, explicitUrl, sqlQualification,
  });
  const { command, parameters } = parseCommand(process.argv.slice(2));
  if (command === 'prepare') return prepare();
  const finish = await acquireMaintenanceLock(local, command);
  try { await runLegacy(command, parameters); }
  finally { await finish(true); }
}

async function runLegacy(command, parameters) {
  const value = await state();
  if (command === 'pin-image') {
    requireSafe(!value.digest && !value.containerId, 'IMAGE_ALREADY_PINNED');
    await checkContext();
    Object.assign(value, pinnedImage(await dockerJson(['image', 'inspect', config.image])));
    await writeFile(statePath, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
    await composeEnvironment(value);
    process.stdout.write('Pinned the local official PostgreSQL image digest. No container was created.\n');
    return;
  }
  if (command === 'pin-container') {
    requireSafe(!value.containerId, 'CONTAINER_ALREADY_PINNED');
    const [id, freshFile, upgradeFile] = parameters;
    const targets = await Promise.all([explicitUrl(freshFile, config.databases[0]), explicitUrl(upgradeFile, config.databases[1])]);
    await inspectIdentity(value, id);
    for (const target of targets) await sqlQualification(target, value.marker);
    value.containerId = id;
    await writeFile(statePath, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
    process.stdout.write('Pinned the inspected container after qualifying both empty application databases.\n');
    return;
  }
  const [database, urlFile] = parameters;
  const target = await explicitUrl(urlFile, database);
  requireSafe(value.containerId, 'PINNED_CONTAINER_REQUIRED');
  await inspectIdentity(value, value.containerId);
  const result = await sqlQualification(target, value.marker);
  process.stdout.write(`Qualified ${result.database}: PostgreSQL ${result.version}, role td2_runtime, empty application schema, ${result.sessions} independent sessions, isolation ${result.defaultIsolation}/${result.transactionIsolation}.\n`);
}

main().catch(error => {
  // Never emit child output, URLs, credentials, raw pg errors, or environment contents.
  process.stderr.write((error instanceof GuardError ? error.message : 'TD2_QUALIFICATION_FAILED') + '\n');
  process.exitCode = 1;
});
