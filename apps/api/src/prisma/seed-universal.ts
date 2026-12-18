import definition from './data/universal-parks.json' with { type: 'json' };
import { seedCollection } from './seed-collection.js';

export async function seedUniversal(): Promise<void> {
  await seedCollection(definition);
}
