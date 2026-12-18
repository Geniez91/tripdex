import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { requireSafe, targetUrl, workerFailure } from './guard.mjs';

if (typeof process.send !== 'function') process.exitCode = 1;
else process.once('message', async payload => {
  let db;
  try {
    targetUrl(payload.raw, payload.database, payload.password);
    requireSafe(process.env.DATABASE_URL === payload.raw && !process.env.PGOPTIONS && !process.env.NODE_OPTIONS, 'RUNTIME_PROOF_FAILED');
    requireSafe(/^runs[\\/][a-f0-9-]{36}$/.test(relative(resolve(payload.workspace, 'artifacts/td2-postgres'), payload.stage)), 'STAGE_PATH_REJECTED');
    ({ db } = await import(pathToFileURL(join(payload.stage, 'seed-build/prisma/db.js')).href));
    const rows = [];
    for await (const row of db.runtime().query(db.raw.sql`SELECT current_database()::text AS database,
      current_user::text AS username,session_user::text AS session`.returnsRow({ database: 'pg/text@1', username: 'pg/text@1', session: 'pg/text@1' }).build())) rows.push(row);
    requireSafe(rows.length === 1 && rows[0].database === payload.database && rows[0].username === 'td2_runtime' &&
      rows[0].session === 'td2_runtime', 'RUNTIME_PRISMA_IDENTITY_REJECTED');
    await db.close(); db = undefined;
    process.send({ ok: true, identity: rows[0] }, () => process.disconnect());
  } catch (error) {
    try { await db?.close(); } catch { /* No driver diagnostics. */ }
    process.exitCode = 1;
    process.send({ ok: false, code: workerFailure(error) }, () => process.disconnect());
  }
});
