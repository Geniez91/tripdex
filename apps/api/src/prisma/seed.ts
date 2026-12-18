import { db } from './db.js';
import countries from './data/countries.json' with { type: 'json' };
import cities from './data/cities.json' with { type: 'json' };
import {
  DEVELOPMENT_USER,
  developmentAuthEnabled,
} from '../current-user/development-user.js';

function validateCountries(): void {
  if (countries.length !== 249)
    throw new Error('Expected 249 ISO country records.');
  for (const key of ['iso2', 'iso3', 'slug'] as const) {
    if (
      new Set(countries.map((country) => country[key])).size !==
      countries.length
    ) {
      throw new Error(`Duplicate country ${key}.`);
    }
  }
  for (const country of countries) {
    if (
      !/^[A-Z]{2}$/.test(country.iso2) ||
      !/^[A-Z]{3}$/.test(country.iso3) ||
      !country.name ||
      !country.slug ||
      !['AF', 'AN', 'AS', 'EU', 'NA', 'OC', 'SA'].includes(
        country.continentCode,
      )
    ) {
      throw new Error('Invalid country record.');
    }
  }
}

function validateCities(): void {
  const keys = cities.map((city) => `${city.iso2}:${city.slug}`);
  if (new Set(cities.map((city) => city.id)).size !== cities.length)
    throw new Error('Duplicate city id.');
  if (new Set(keys).size !== cities.length)
    throw new Error('Duplicate city country/slug.');
  for (const city of cities) {
    if (
      !city.id ||
      !/^[A-Z]{2}$/.test(city.iso2) ||
      !city.name ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(city.slug) ||
      !Number.isFinite(city.latitude) ||
      !Number.isFinite(city.longitude) ||
      city.latitude < -90 ||
      city.latitude > 90 ||
      city.longitude < -180 ||
      city.longitude > 180 ||
      (city.wikidataId !== null && city.wikidataId !== undefined && !/^Q\d+$/.test(city.wikidataId))
    ) {
      throw new Error(`Invalid city record: ${city.id}`);
    }
  }
}

async function seed(): Promise<void> {
  validateCountries();
  validateCities();
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const cityCatalogJson = JSON.stringify(
    cities.map(({ id, iso2, name, slug, latitude, longitude, wikidataId }) => ({
      id,
      iso2,
      name,
      slug,
      latitude,
      longitude,
      wikidataId: wikidataId ?? null,
    })),
  );
  await db.transaction(async (tx) => {
    for (const country of countries) {
      await tx.orm.public.Country.upsert({
        create: country,
        update: {
          name: country.name,
          iso3: country.iso3,
          slug: country.slug,
          continentCode: country.continentCode,
        },
        conflictOn: { iso2: country.iso2 },
      });
    }
    const citySeedPlan = db.raw.sql`
      INSERT INTO "city" ("id", "countryId", "name", "slug", "latitude", "longitude", "wikidataId", "createdAt", "updatedAt")
      SELECT
        catalog."id",
        country."id",
        catalog."name",
        catalog."slug",
        catalog."latitude",
        catalog."longitude",
        catalog."wikidataId",
        now(),
        now()
      FROM jsonb_to_recordset(${cityCatalogJson}::jsonb) AS catalog(
        "id" text,
        "iso2" text,
        "name" text,
        "slug" text,
        "latitude" double precision,
        "longitude" double precision,
        "wikidataId" text
      )
      INNER JOIN "country" AS country ON country."iso2" = catalog."iso2"
      ON CONFLICT ("id") DO UPDATE
      SET
        "name" = EXCLUDED."name",
        "latitude" = EXCLUDED."latitude",
        "longitude" = EXCLUDED."longitude",
        "wikidataId" = EXCLUDED."wikidataId",
        "updatedAt" = now()
    `.affectedCount().build();
    await tx.execute(citySeedPlan);
    if (developmentAuthEnabled()) {
      await tx.orm.public.User.upsert({ create: DEVELOPMENT_USER, update: {} });
    }
  });
  console.log(
    `Seed complete: ${countries.length} ISO countries and ${cities.length} MVP cities. Existing IDs and trips preserved.`,
  );
  console.log(
    `Development user: ${developmentAuthEnabled() ? 'ready' : 'disabled'}.`,
  );
}

try {
  await seed();
} catch {
  // Do not print driver errors: connection details can contain credentials.
  console.error(
    'Seed failed. Transaction rolled back. Check database connectivity, contract compatibility and unique country/user fields.',
  );
  process.exitCode = 1;
} finally {
  await db.close();
}
