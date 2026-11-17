import { db } from './db.js';
import { seedCollection } from './seed-collection.js';
import definition from './data/disney-parks.json' with { type: 'json' };

try {
  await seedCollection(definition);
  console.log('Disney collection seeded.');
} catch {
  console.error('Disney seed failed. Check exact park identities and database compatibility.');
  process.exitCode = 1;
} finally {
  await db.close();
}
