import { DatabaseSync } from 'node:sqlite';
import { describe, it, expect } from '@jest/globals';
import { Test } from '@nestjs/testing';
import { DatabaseService } from '../prisma/database.service.js';
import { DexRepository } from './dex.repository.js';

describe('DexRepository', () => {
  it('counts exact owner places once through today, with either visibility', async () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      ATTACH DATABASE ':memory:' AS public;
      CREATE TABLE public.collection (id TEXT, slug TEXT, name TEXT, "inclusionRule" TEXT);
      CREATE TABLE public."collectionMember" ("collectionId" TEXT, "placeId" TEXT, position INT);
      CREATE TABLE public.place (id TEXT, name TEXT, "countryId" TEXT, "cityId" TEXT);
      CREATE TABLE public.country (id TEXT, name TEXT, iso2 TEXT);
      CREATE TABLE public.city (id TEXT, name TEXT);
      CREATE TABLE public.trip (id TEXT, "userId" TEXT, "startDate" TEXT, visibility TEXT);
      CREATE TABLE public."tripPlace" ("tripId" TEXT, "placeId" TEXT);
      INSERT INTO public.collection VALUES ('collection','universal-theme-parks','Universal Theme Parks','Rule');
      INSERT INTO public.collection VALUES ('disney','disney-parks','Disney Parks','Rule');
      CREATE TABLE public."userPlacePreference" ("userId" TEXT, "placeId" TEXT, favorite INT, "wantToGo" INT);
      INSERT INTO public."userPlacePreference" VALUES ('owner','future',1,1),('owner','unrelated',1,1);
      INSERT INTO public.country VALUES ('us','United States','US');
      INSERT INTO public.place VALUES
        ('e7968c3d-1116-43c8-a139-d37a93cd0c88','Universal Studios Florida','us',NULL),
        ('today','Today park','us',NULL),('future','Future park','us',NULL),('unrelated','Unrelated park','us',NULL);
      INSERT INTO public."collectionMember" VALUES
        ('collection','future',3),('collection','today',2),('collection','e7968c3d-1116-43c8-a139-d37a93cd0c88',1);
      INSERT INTO public."collectionMember" VALUES ('disney','future',3),('disney','unrelated',2),('disney','today',1);
      INSERT INTO public.trip VALUES
        ('old','owner','2025-01-01T00:00:00.000Z','private'),
        ('now','owner','2026-11-17T00:00:00.000Z','public'),
        ('future','owner','2026-11-18T00:00:00.000Z','private'),
        ('other','another','2025-01-01T00:00:00.000Z','public');
      INSERT INTO public."tripPlace" VALUES
        ('old','e7968c3d-1116-43c8-a139-d37a93cd0c88'),('now','e7968c3d-1116-43c8-a139-d37a93cd0c88'),
        ('now','today'),('future','future'),('other','future'),('old','unrelated');
    `);
    const sql = (parts: TemplateStringsArray, ...values: string[]) => ({
      returnsRow: () => ({ build: () => db.prepare(parts.join('?')).all(...values) }),
    });
    const module = await Test.createTestingModule({
      providers: [DexRepository, {
        provide: DatabaseService,
        useValue: { client: { raw: { sql }, runtime: () => ({ query: (rows: object[]) => rows }) } },
      }],
    }).compile();
    try {
      const repository = module.get(DexRepository);
      const result = await repository.forOwner('owner', '2026-11-17');
      expect(result.collections.map(({ slug, visitedCount, totalCount }) => [slug, visitedCount, totalCount])).toEqual([
        ['disney-parks', 2, 3], ['universal-theme-parks', 2, 3],
      ]);
      const [disney, universal] = result.collections;
      expect(disney?.members.map(member => [member.placeId, member.visited])).toEqual([
        ['today', true], ['unrelated', true], ['future', false],
      ]);
      expect(universal?.members.map((member) => [member.name, member.visited])).toEqual([
        ['Universal Studios Florida', true], ['Today park', true], ['Future park', false],
      ]);
      expect(universal?.members[0]).toMatchObject({ countryIso2: 'US', city: null });
      await expect(repository.forOwner('another', '2026-11-17')).resolves.toMatchObject({ collections: [{ visitedCount: 1 }, { visitedCount: 1 }] });
      await expect(repository.forOwner('owner', '2026-11-18')).resolves.toMatchObject({ collections: [{ visitedCount: 3, completed: true }, { visitedCount: 3, completed: true }] });
    } finally {
      await module.close();
      db.close();
    }
  });
});
