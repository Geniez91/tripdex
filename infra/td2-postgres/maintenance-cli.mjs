import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { childEnvironment, GuardError } from './guard.mjs';
import { concurrencyFlags, redact } from './maintenance-plan.mjs';

const execute = promisify(execFile);
export function cliFailureCode(error) {
  return error?.killed || error?.signal || ['ETIMEDOUT', 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'].includes(error?.code)
    ? 'MAINTENANCE_CLI_INTERRUPTED' : 'MAINTENANCE_CLI_FAILED';
}
export function processEnvironment(base, directory, databaseUrl, concurrencySuite) {
  const optIn = Object.hasOwn(concurrencyFlags, concurrencySuite)
    ? { TRIPDEX_TEST_DATABASE_ISOLATED: 'true', [concurrencyFlags[concurrencySuite]]: 'true' } : {};
  return { ...childEnvironment(base), ...(databaseUrl ? { DATABASE_URL: databaseUrl } : {}), ...optIn,
    DOTENV_CONFIG_PATH: join(directory, 'empty.env'), DOTENV_CONFIG_QUIET: 'true',
    NODE_ENV: 'test', DEV_AUTH_ENABLED: 'false', CI: 'true',
    PRISMA_TELEMETRY_DISABLED: 'true', CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: 'true' };
}

export async function runClosedNode(workspace, directory, args, environment, databaseUrl, secrets, label, concurrencySuite) {
  let output, failure;
  try {
    const result = await execute(process.execPath, args, { cwd: directory,
      env: processEnvironment(environment, directory, databaseUrl, concurrencySuite), windowsHide: true,
      timeout: 180_000, maxBuffer: 8_000_000 });
    output = result.stdout + '\n' + result.stderr;
  } catch (error) {
    failure = cliFailureCode(error);
    output = String(error.stdout ?? '') + '\n' + String(error.stderr ?? '');
  }
  try {
    const safe = redact(output, secrets);
    await writeFile(join(directory, `${label}.out`), safe, { mode: 0o600 });
    return safe;
  } finally {
    // Saving a diagnostic must not turn an ambiguous outcome into a releasable lock.
    if (failure) throw new GuardError(failure);
  }
}

export function prismaEntry(workspace) { return join(workspace, 'node_modules/prisma/dist/prisma.js'); }
