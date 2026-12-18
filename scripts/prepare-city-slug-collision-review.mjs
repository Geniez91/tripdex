import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeCityIdentityMaterialization,
} from "./materialize-city-identities.mjs";

const DEFAULT_CITIES_PATH = "apps/api/src/prisma/data/cities.json";
const DEFAULT_COUNTRIES_PATH = "apps/api/src/prisma/data/countries.json";
const DEFAULT_OVERRIDES_PATH = "data/city-catalog-slug-overrides.json";
const DISTANCE_BANDS = [
  { label: "0-1", maximumKilometers: 1 },
  { label: "1-10", maximumKilometers: 10 },
  { label: "10-100", maximumKilometers: 100 },
  { label: "100-1000", maximumKilometers: 1000 },
  { label: "1000+", maximumKilometers: Infinity },
];
const EARTH_RADIUS_KILOMETERS = 6371;

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function degreesToRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

export function haversineKilometers(left, right) {
  const latitudeDelta = degreesToRadians(right.latitude - left.latitude);
  const longitudeDelta = degreesToRadians(right.longitude - left.longitude);
  const latitudeLeft = degreesToRadians(left.latitude);
  const latitudeRight = degreesToRadians(right.latitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitudeLeft) *
      Math.cos(latitudeRight) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_KILOMETERS * Math.asin(Math.sqrt(a));
}

function uniqueValues(records, key) {
  return [...new Set(records.map((record) => record[key]).filter(Boolean))].sort();
}

function candidateContext(record, pplxDecision) {
  return {
    geonamesId: record.geonamesId,
    name: record.name,
    asciiname: record.asciiname,
    featureCode: record.featureCode,
    admin1Code: record.admin1Code,
    admin2Code: record.admin2Code,
    population: record.population,
    latitude: record.latitude,
    longitude: record.longitude,
    existingCanonicalCity: record.existing,
    existingTripdexId: record.existing ? record.id : null,
    existingTripdexSlug: record.existing ? record.slug : null,
    pplxReviewDecision: pplxDecision ?? null,
  };
}

function pairwiseDistances(records) {
  const distances = [];
  for (let leftIndex = 0; leftIndex < records.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < records.length; rightIndex += 1) {
      const left = records[leftIndex];
      const right = records[rightIndex];
      distances.push({
        leftGeonamesId: left.geonamesId,
        rightGeonamesId: right.geonamesId,
        kilometers: Number(haversineKilometers(left, right).toFixed(3)),
      });
    }
  }
  return distances;
}

function adminContext(records) {
  const admin1Codes = uniqueValues(records, "admin1Code");
  const admin2Codes = uniqueValues(records, "admin2Code");
  const allHaveAdmin1 = records.every((record) => record.admin1Code);
  const allHaveAdmin2 = records.every((record) => record.admin2Code);
  return {
    admin1Codes,
    admin2Codes,
    distinctAdmin1Regions: admin1Codes.length,
    distinctAdmin2Regions: admin2Codes.length,
    allCandidatesShareAdmin1: allHaveAdmin1 && admin1Codes.length === 1,
    allCandidatesShareAdminContext:
      allHaveAdmin1 &&
      allHaveAdmin2 &&
      admin1Codes.length === 1 &&
      admin2Codes.length === 1,
  };
}

function distanceBand(kilometers) {
  return DISTANCE_BANDS.find((band) => kilometers < band.maximumKilometers).label;
}

function summary(groups) {
  const countryTotals = new Map();
  const groupSizeTotals = new Map();
  const distanceBandTotals = new Map(DISTANCE_BANDS.map((band) => [band.label, 0]));
  let existingCanonicalGroupCount = 0;
  let differentAdmin1GroupCount = 0;
  let sharedAdminContextGroupCount = 0;
  for (const group of groups) {
    const country = countryTotals.get(group.countryIso2) ?? { groups: 0, records: 0 };
    country.groups += 1;
    country.records += group.candidateCount;
    countryTotals.set(group.countryIso2, country);
    groupSizeTotals.set(
      group.candidateCount,
      (groupSizeTotals.get(group.candidateCount) ?? 0) + 1,
    );
    if (group.candidates.some((candidate) => candidate.existingCanonicalCity)) {
      existingCanonicalGroupCount += 1;
    }
    if (group.adminContext.distinctAdmin1Regions > 1) {
      differentAdmin1GroupCount += 1;
    }
    if (group.adminContext.allCandidatesShareAdminContext) {
      sharedAdminContextGroupCount += 1;
    }
    for (const distance of group.pairwiseDistances) {
      const band = distanceBand(distance.kilometers);
      distanceBandTotals.set(band, distanceBandTotals.get(band) + 1);
    }
  }
  return {
    collisionGroupCount: groups.length,
    involvedRecordCount: groups.reduce((count, group) => count + group.candidateCount, 0),
    affectedCountryCount: countryTotals.size,
    countries: [...countryTotals.entries()]
      .map(([iso2, totals]) => ({ iso2, ...totals }))
      .sort((left, right) => left.iso2.localeCompare(right.iso2, "en")),
    groupSizeDistribution: [...groupSizeTotals.entries()]
      .map(([candidateCount, groupCount]) => ({ candidateCount, groupCount }))
      .sort((left, right) => left.candidateCount - right.candidateCount),
    pairwiseDistanceBandsKilometers: DISTANCE_BANDS.map((band) => ({
      band: band.label,
      pairCount: distanceBandTotals.get(band.label),
    })),
    groupsWithExistingCanonicalCity: existingCanonicalGroupCount,
    groupsWithDifferentAdmin1Regions: differentAdmin1GroupCount,
    groupsWithSharedAdminContext: sharedAdminContextGroupCount,
  };
}

export function prepareCitySlugCollisionReview({
  countries,
  cities,
  publicationCandidates,
  overrides,
  pplxDecisions = [],
  publicationContext = null,
}) {
  const countryNames = new Map(countries.map((country) => [country.iso2, country.name]));
  const pplxDecisionsByGeoNamesId = new Map(
    pplxDecisions.map((decision) => [decision.geonamesId, decision.decision]),
  );
  const analysis = analyzeCityIdentityMaterialization({
    cities,
    publicationCandidates,
    overrides,
  });
  const groups = analysis.slugCollisionGroups.map((records) => {
    const countryIso2 = records[0].countryIso2;
    ensure(countryNames.has(countryIso2), `Unknown collision country: ${countryIso2}.`);
    const proposedSlug = records[0].slug;
    const context = adminContext(records);
    return {
      countryIso2,
      countryName: countryNames.get(countryIso2),
      proposedSlug,
      candidateCount: records.length,
      adminContext: context,
      candidates: records.map((record) =>
        candidateContext(record, pplxDecisionsByGeoNamesId.get(record.geonamesId)),
      ),
      pairwiseDistances: pairwiseDistances(records),
    };
  });
  return {
    version: 1,
    publication: publicationContext,
    publicationCandidateCount: analysis.publicationCandidateCount,
    sourceIdentity: {
      reusedCanonicalCityCount: analysis.existingIdentityCount,
      newCandidateCount: analysis.newIdentityCount,
    },
    unresolvedSlugCollisions: summary(groups),
    groups,
  };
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
  const countriesPath = resolve(
    argumentsByName.get("--countries") ?? DEFAULT_COUNTRIES_PATH,
  );
  const overridesPath = resolve(
    argumentsByName.get("--overrides") ?? DEFAULT_OVERRIDES_PATH,
  );
  const decisionsPath = resolve(
    argumentsByName.get("--decisions") ?? "data/city-catalog-pplx-reviews.json",
  );
  const sourcesPath = resolve(argumentsByName.get("--sources") ?? "data/geography-sources.json");
  const [publication, cities, countries, overrideArtifact, decisionsArtifact, sources] =
    await Promise.all([
      readFile(publicationPath, "utf8").then(JSON.parse),
      readFile(citiesPath, "utf8").then(JSON.parse),
      readFile(countriesPath, "utf8").then(JSON.parse),
      readFile(overridesPath, "utf8").then(JSON.parse),
      readFile(decisionsPath, "utf8").then(JSON.parse),
      readFile(sourcesPath, "utf8").then(JSON.parse),
    ]);
  ensure(overrideArtifact.version === 1, "Unsupported city slug override artifact version.");
  ensure(decisionsArtifact.version === 1, "Unsupported PPLX review artifact version.");
  ensure(
    publication.input?.sha256 === sources.cities?.sha256,
    "Publication artifact does not reference the pinned GeoNames source.",
  );
  const output = prepareCitySlugCollisionReview({
    countries,
    cities,
    publicationCandidates: publication.publicationCandidates,
    overrides: overrideArtifact.overrides,
    pplxDecisions: decisionsArtifact.decisions,
    publicationContext: {
      selectorVersion: publication.selectorVersion,
      input: publication.input,
    },
  });
  await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`);
  console.log(
    `Wrote ${output.unresolvedSlugCollisions.collisionGroupCount} unresolved city slug collision groups.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
