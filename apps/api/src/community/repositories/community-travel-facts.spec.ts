import { DatabaseSync } from 'node:sqlite';
import { Test } from '@nestjs/testing';
import { DatabaseService } from '../../prisma/database.service.js';
import { CommunityRepository } from './community.repository.js';
import { CommunityCountryExplorerRepository } from './community-country-explorer.repository.js';

it('counts started travel, preserves visibility rules and excludes unelapsed years', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    ATTACH DATABASE ':memory:' AS public;
    CREATE TABLE public.country (id TEXT, iso2 TEXT, iso3 TEXT, name TEXT);
    CREATE TABLE public."user" (id TEXT, username TEXT, "residenceCountryId" TEXT, "profileVisibility" TEXT DEFAULT 'PUBLIC');
    CREATE TABLE public.trip (
      id TEXT, "userId" TEXT, title TEXT, "startDate" TEXT, "endDate" TEXT,
      "createdAt" TEXT, rating REAL, visibility TEXT, review TEXT, "coverStoragePath" TEXT
    );
    CREATE TABLE public."tripCountry" ("tripId" TEXT, "countryId" TEXT);
    INSERT INTO public.country VALUES ('jp','JP','JPN','Japan'), ('fr','FR','FRA','France');
    INSERT INTO public."user" (id,username,"residenceCountryId") VALUES
      ('a','past','fr'), ('b','ongoing','fr'), ('c','today',NULL), ('d','future','jp');
    INSERT INTO public.trip VALUES
      ('past','a','Past','2026-01-01','2026-01-02','2026-01-02',4,'public',NULL,NULL),
      ('ongoing','b','Ongoing','2026-11-10','2027-01-10','2026-11-10',1,'private',NULL,NULL),
      ('today','c','Today','2026-11-12','2026-11-12','2026-11-12',2,'public',NULL,NULL),
      ('future','d','Future','2026-11-13','2027-01-10','2026-11-12',5,'public',NULL,NULL);
    UPDATE public.trip SET "startDate" = "startDate" || 'T00:00:00.000Z',
      "endDate" = "endDate" || 'T00:00:00.000Z';
    INSERT INTO public."tripCountry" VALUES ('past','jp'),('ongoing','jp'),('today','jp'),('future','jp');
  `);
  const sql = (parts: TemplateStringsArray, ...values: Array<string | number>) => ({
    returnsRow: () => ({
      build: () => db.prepare(parts.join('?').replaceAll('::timestamptz', '')).all(...values),
    }),
  });
  const module = await Test.createTestingModule({
    providers: [CommunityRepository, CommunityCountryExplorerRepository, {
      provide: DatabaseService,
      useValue: { client: { raw: { sql }, runtime: () => ({ query: (rows: object[]) => rows }) } },
    }],
  }).compile();
  try {
    const repository = module.get(CommunityRepository);
    const today = '2026-11-12T00:00:00.000Z';
    const year = (value: number) => ({
      start: value + '-01-01T00:00:00.000Z',
      next: (value + 1) + '-01-01T00:00:00.000Z',
      today,
    });
    const japan = (await repository.statistics(year(2026), 3)).find((row) => row.iso3 === 'JPN');
    expect(japan).toMatchObject({ travelers: 3, travelersNow: 2, originIso3: 'FRA', originTravelers: 2 });
    const upcoming = (await repository.statistics(year(2027), 3)).find((row) => row.iso3 === 'JPN');
    expect(upcoming).toMatchObject({ travelers: 0, travelersNow: 2, originTravelers: null });
    const detail = await module.get(CommunityCountryExplorerRepository).detail('JPN', '2026-11-12');
    expect(detail[0]).toMatchObject({ travelers: 3, travelersNow: 2, averageRating: 3, ratingCount: 2 });
    expect(detail.map((row) => row.tripId)).not.toContain('ongoing');
  } finally {
    db.close();
    await module.close();
  }
});
