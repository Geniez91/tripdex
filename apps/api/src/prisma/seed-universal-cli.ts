import { db } from './db.js';
import { seedUniversal } from './seed-universal.js';

try {
  await seedUniversal();
  console.log('Universal collection seeded.');
} catch {
  console.error('Universal seed failed. Check reviewed Place identities and database compatibility.');
  process.exitCode = 1;
} finally {
  await db.close();
}
