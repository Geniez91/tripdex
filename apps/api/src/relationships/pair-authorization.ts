import type { DatabaseService } from '../prisma/database.service.js';
type TClient = DatabaseService['client'];
type TTransaction = Parameters<Parameters<TClient['transaction']>[0]>[0];

export async function lockPair(
  db: TClient,
  tx: TTransaction,
  a: string,
  b: string,
) {
  const [first, second] = a < b ? [a, b] : [b, a];
  const lock = db.raw
    .sql`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${first + ':' + second}, 0))`
    .returnsRow({ locked: 'pg/int4@1' })
    .build();
  for await (const row of tx.query(lock)) void row;
}

export async function isBlocked(
  tx: TTransaction,
  owner: string,
  peerId: string,
) {
  const blocked =
    (await tx.orm.public.UserBlock.where({
      blockerId: owner,
      blockedId: peerId,
    }).first()) ||
    (await tx.orm.public.UserBlock.where({
      blockerId: peerId,
      blockedId: owner,
    }).first());
  return Boolean(blocked);
}
