import assert from 'node:assert/strict';
import { test } from 'node:test';
import { db } from '../dist/prisma/db.js';
import { seedCollection } from '../dist/prisma/seed-collection.js';
import disney from '../dist/prisma/data/disney-parks.json' with { type: 'json' };
import { DexRepository } from '../dist/dex/dex.repository.js';

async function readCatalog() {
  const plan = db.raw.sql`
    SELECT c.id AS "collectionId", c.slug, m.position, p.id AS "placeId", p.name,
           country.iso2, p."cityId", q."externalId" AS qid
    FROM public.collection c
    JOIN public."collectionMember" m ON m."collectionId" = c.id
    JOIN public.place p ON p.id = m."placeId"
    JOIN public.country country ON country.id = p."countryId"
    LEFT JOIN public."placeProviderMapping" q ON q."placeId" = p.id AND q.provider = 'wikidata'
    WHERE c.slug IN ('disney-parks', 'universal-theme-parks')
    ORDER BY c.slug, m.position
  `.returnsRow({
    collectionId: 'pg/text@1', slug: 'pg/text@1', position: 'pg/int4@1', placeId: 'pg/text@1',
    name: 'pg/text@1', iso2: 'pg/text@1', cityId: { codecId: 'pg/text@1', nullable: true },
    qid: { codecId: 'pg/text@1', nullable: true },
  }).build();
  const rows = [];
  for await (const row of db.runtime().query(plan)) rows.push(row);
  return rows;
}

test('the approved Disney catalog is applicable twice without disturbing Universal', async () => {
  try {
    const before = await readCatalog();
    const universal = before.filter(row => row.slug === 'universal-theme-parks');
    assert.equal(universal.length, 9);
    await seedCollection(disney);
    const first = await readCatalog();
    await seedCollection(disney);
    const final = await readCatalog();
    assert.deepEqual(final, first);
    assert.deepEqual(final.filter(row => row.slug === 'universal-theme-parks'), universal);
    const members = final.filter(row => row.slug === 'disney-parks');
    assert.equal(new Set(members.map(row => row.placeId)).size, 12);
    assert.deepEqual(members.map(({ position, qid, iso2 }) => [position, qid, iso2]),
      disney.members.map(({ position, qid, iso2 }) => [position, qid, iso2]));
    for (const previous of before.filter(row => row.slug === 'disney-parks')) {
      assert.equal(members.find(row => row.qid === previous.qid)?.placeId, previous.placeId);
    }
    const repository = new DexRepository({ client: db });
    const anonymousOwner = 'nonexistent-catalog-test-owner';
    const { collections } = await repository.forOwner(anonymousOwner);
    assert.deepEqual(collections.map(({ slug, totalCount, visitedCount }) => [slug, totalCount, visitedCount]),
      [['disney-parks', 12, 0], ['universal-theme-parks', 9, 0]]);
    const photos = await repository.photoIdentities('disney-parks');
    assert.deepEqual([...photos], members.map(({ placeId, qid }) => [placeId, qid]));
    console.log(JSON.stringify(members.map(({ collectionId, placeId, qid, iso2 }) => ({ collectionId, placeId, qid, iso2 }))));
  } finally {
    await db.close();
  }
});
