import { randomUUID } from 'node:crypto';
import { open, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { requireSafe } from './guard.mjs';

export async function acquireMaintenanceLock(local, operation) {
  const path = join(local, 'maintenance.lock');
  let handle;
  try { handle = await open(path, 'wx', 0o600); }
  catch { requireSafe(false, 'MAINTENANCE_LOCKED'); }
  const token = randomUUID();
  await handle.writeFile(JSON.stringify({ token, pid: process.pid, operation }) + '\n');
  await handle.close();
  return async cleanupComplete => {
    // Unknown worker/descendant state leaves the lock as an explicit checkpoint.
    if (!cleanupComplete) return;
    requireSafe(JSON.parse(await readFile(path, 'utf8')).token === token, 'MAINTENANCE_LOCK_CHANGED');
    await unlink(path); // Only this operation's own lock; never a DB resource.
  };
}
