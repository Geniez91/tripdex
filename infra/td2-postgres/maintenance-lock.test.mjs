import assert from 'node:assert/strict';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { acquireMaintenanceLock } from './maintenance-lock.mjs';

test('one project lock serializes fresh and upgrade and retains an ambiguous operation checkpoint', async () => {
  const directory = await mkdtemp(join(fileURLToPath(new URL('../../', import.meta.url)), '.td2-lock-test-'));
  const path = join(directory, 'maintenance.lock');
  try {
    const finish = await acquireMaintenanceLock(directory, 'fresh-init');
    const first = await readFile(path, 'utf8');
    await assert.rejects(acquireMaintenanceLock(directory, 'upgrade-init'));
    assert.equal(await readFile(path, 'utf8'), first);
    await finish(false);
    await assert.rejects(acquireMaintenanceLock(directory, 'upgrade-init'));
    await finish(true);
    const secondFinish = await acquireMaintenanceLock(directory, 'upgrade-init');
    await secondFinish(true);
  } finally {
    try { await unlink(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    await rmdir(directory);
  }
});

test('lock cleanup never removes a replaced lock', async () => {
  const directory = await mkdtemp(join(fileURLToPath(new URL('../../', import.meta.url)), '.td2-lock-test-'));
  const path = join(directory, 'maintenance.lock');
  try {
    const finish = await acquireMaintenanceLock(directory, 'fresh-init');
    await writeFile(path, JSON.stringify({ token: 'other-operation' }));
    await assert.rejects(finish(true));
    assert.equal(JSON.parse(await readFile(path, 'utf8')).token, 'other-operation');
  } finally { await unlink(path); await rmdir(directory); }
});
