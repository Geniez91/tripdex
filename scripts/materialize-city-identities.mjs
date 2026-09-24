import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_CITIES_PATH = "apps/api/src/prisma/data/cities.json";
const DEFAULT_OVERRIDES_PATH = "data/city-catalog-slug-overrides.json";
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

export function citySlug(value) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function compareRecords(left, right) {
  return (
    left.countryIso2.localeCompare(right.countryIso2, "en") ||
    left.slug.localeCompare(right.slug, "en") ||
    left.geonamesId - right.geonamesId
  );
}

function cityRecord(candidate, existingCity, slug) {
  return {
    geonamesId: candidate.geonamesId,
    countryIso2: candidate.countryIso2,
    name: existingCity?.name ?? candidate.name,
    asciiname: candidate.asciiname,
    featureCode: candidate.featureCode,
    admin1Code: candidate.admin1Code,
    admin2Code: candidate.admin2Code,
    latitude: candidate.latitude,
    longitude: candidate.longitude,
    population: candidate.population,
    id: existingCity?.id ?? null,
    slug,
    existing: Boolean(existingCity),
  };
}

export function validateSlugOverrides(overrides, newCandidates) {
  ensure(Array.isArray(overrides), "City slug overrides must be an array.");
  const newCandidatesByGeoNamesId = new Map(
    newCandidates.map((candidate) => [candidate.geonamesId, candidate]),
  );
  const overridesByGeoNamesId = new Map();
  for (const override of overrides) {
    ensure(
      Number.isInteger(override.geonamesId) && override.geonamesId > 0,
      "Invalid city slug override GeoNames id.",
    );
    ensure(
      typeof override.slug === "string" && SLUG_PATTERN.test(override.slug),
      `Invalid city slug override: ${override.geonamesId}.`,
    );
    ensure(
      !overridesByGeoNamesId.has(override.geonamesId),
      `Duplicate city slug override: ${override.geonamesId}.`,
    );
    ensure(
      newCandidatesByGeoNamesId.has(override.geonamesId),
      `Unknown or stale city slug override GeoNames id: ${override.geonamesId}.`,
    );
    overridesByGeoNamesId.set(override.geonamesId, override.slug);
  }
  return overridesByGeoNamesId;
}

function findCollisionGroups(records) {
  const recordsByCountrySlug = new Map();
  for (const record of records) {
    const key = `${record.countryIso2}:${record.slug}`;
    const group = recordsByCountrySlug.get(key) ?? [];
    group.push(record);
    recordsByCountrySlug.set(key, group);
  }
  return [...recordsByCountrySlug.values()]
    .filter((group) => group.length > 1)
    .map((group) => group.sort(compareRecords))
    .sort((left, right) => compareRecords(left[0], right[0]));
}

export function analyzeCityIdentityMaterialization({
  cities,
  publicationCandidates,
  overrides,
}) {
  const existingCitiesByGeoNamesId = new Map(
    cities.map((city) => [city.geonamesId, city]),
  );
  const publicationGeoNamesIds = new Set();
  for (const candidate of publicationCandidates) {
    ensure(
      !publicationGeoNamesIds.has(candidate.geonamesId),
      `Duplicate publication candidate GeoNames id: ${candidate.geonamesId}.`,
    );
    publicationGeoNamesIds.add(candidate.geonamesId);
  }
  const newCandidates = publicationCandidates.filter(
    (candidate) => !existingCitiesByGeoNamesId.has(candidate.geonamesId),
  );
  const overridesByGeoNamesId = validateSlugOverrides(overrides, newCandidates);
  const records = publicationCandidates.map((candidate) => {
    const existingCity = existingCitiesByGeoNamesId.get(candidate.geonamesId);
    return cityRecord(
      candidate,
      existingCity,
      existingCity?.slug ??
        overridesByGeoNamesId.get(candidate.geonamesId) ??
        citySlug(candidate.name),
    );
  });
  const missingSlugRecords = records.filter((record) => !record.slug);
  const slugCollisionGroups = findCollisionGroups(records);
  return {
    publicationCandidateCount: publicationCandidates.length,
    existingIdentityCount: records.filter((record) => record.existing).length,
    newIdentityCount: records.filter((record) => !record.existing).length,
    overrideCount: overridesByGeoNamesId.size,
    missingSlugRecords: missingSlugRecords.sort(compareRecords),
    slugCollisionGroups,
    slugCollisionRecordCount: slugCollisionGroups.reduce(
      (count, group) => count + group.length,
      0,
    ),
    slugCollisionCountryCount: new Set(
      slugCollisionGroups.map((group) => group[0].countryIso2),
    ).size,
    materializable: missingSlugRecords.length === 0 && slugCollisionGroups.length === 0,
    records: records.sort(compareRecords),
  };
}

export function materializeCityIdentities({
  cities,
  publicationCandidates,
  overrides,
  createId = randomUUID,
}) {
  const analysis = analyzeCityIdentityMaterialization({
    cities,
    publicationCandidates,
    overrides,
  });
  ensure(
    analysis.materializable,
    "City identity materialization is blocked by unresolved country-scoped slug collisions or missing slugs.",
  );
  const cityByGeoNamesId = new Map(cities.map((city) => [city.geonamesId, city]));
  const recordsByGeoNamesId = new Map(
    analysis.records.map((record) => [record.geonamesId, record]),
  );
  return publicationCandidates.map((candidate) => {
    const existingCity = cityByGeoNamesId.get(candidate.geonamesId);
    if (existingCity) return existingCity;
    return {
      id: createId(),
      iso2: candidate.countryIso2,
      name: candidate.name,
      slug: recordsByGeoNamesId.get(candidate.geonamesId).slug,
      latitude: candidate.latitude,
      longitude: candidate.longitude,
      geonamesId: candidate.geonamesId,
      catalogReason: "conservative-publication",
    };
  });
}

function argumentValue(argumentsByName, name) {
  const value = argumentsByName.get(name);
  if (!value) throw new Error(`Missing ${name}.`);
  return resolve(value);
}

export async function run(argumentsList) {
  const argumentsByName = new Map();
  for (let index = 0; index < argumentsList.length; index += 2) {
    argumentsByName.set(argumentsList[index], argumentsList[index + 1]);
  }
  const publicationPath = argumentValue(argumentsByName, "--publication");
  const outputPath = argumentValue(argumentsByName, "--output");
  const citiesPath = resolve(argumentsByName.get("--cities") ?? DEFAULT_CITIES_PATH);
  const overridesPath = resolve(
    argumentsByName.get("--overrides") ?? DEFAULT_OVERRIDES_PATH,
  );
  const [publication, cities, overrideArtifact] = await Promise.all([
    readFile(publicationPath, "utf8").then(JSON.parse),
    readFile(citiesPath, "utf8").then(JSON.parse),
    readFile(overridesPath, "utf8").then(JSON.parse),
  ]);
  ensure(overrideArtifact.version === 1, "Unsupported city slug override artifact version.");
  const analysis = analyzeCityIdentityMaterialization({
    cities,
    publicationCandidates: publication.publicationCandidates,
    overrides: overrideArtifact.overrides,
  });
  await writeFile(outputPath, `${JSON.stringify(analysis, null, 2)}\n`);
  console.log(
    `Analyzed ${analysis.publicationCandidateCount} publication candidates: ${analysis.slugCollisionGroups.length} country-scoped slug collision groups.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
