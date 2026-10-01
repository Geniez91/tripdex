import { readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseGeoNamesRows,
  verifyGeoNamesInput,
} from "./prepare-city-candidates.mjs";

export const CITY_MAP_TIER_CLASSIFIER_VERSION = "1";
export const CITY_MAP_TIERS = ["major", "regional", "local"];

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function compareByPopulationThenGeoNamesId(left, right) {
  return right.population - left.population || left.geonamesId - right.geonamesId;
}

function classifyEnrichedCity(city) {
  if (
    city.featureCode === "PPLC" ||
    (city.populationRank <= 3 && city.population >= 1_000_000)
  ) return "major";
  if (
    city.population >= 500_000 ||
    (city.populationRank <= 5 && city.population >= 100_000)
  ) return "regional";
  return "local";
}

export function classifyCityMapTiers({ cities, rows }) {
  const canonicalByGeoNamesId = new Map();
  for (const city of cities) {
    ensure(
      !canonicalByGeoNamesId.has(city.geonamesId),
      `Duplicate canonical GeoNames id: ${city.geonamesId}.`,
    );
    canonicalByGeoNamesId.set(city.geonamesId, city);
  }
  const providerByGeoNamesId = new Map();
  for (const row of rows) {
    ensure(
      !providerByGeoNamesId.has(row.geonamesId),
      `Duplicate provider GeoNames id: ${row.geonamesId}.`,
    );
    providerByGeoNamesId.set(row.geonamesId, row);
  }

  const enrichedCities = [];
  for (const city of cities) {
    const provider = providerByGeoNamesId.get(city.geonamesId);
    if (!provider) continue;
    ensure(
      provider.countryIso2 === city.iso2,
      `Provider country differs from canonical city: ${city.id}.`,
    );
    enrichedCities.push({ ...city, ...provider });
  }

  const enrichedByCountry = Map.groupBy(enrichedCities, (city) => city.iso2);
  const tiersByCityId = new Map();
  for (const countryCities of enrichedByCountry.values()) {
    countryCities.sort(compareByPopulationThenGeoNamesId).forEach((city, index) => {
      tiersByCityId.set(
        city.id,
        classifyEnrichedCity({ ...city, populationRank: index + 1 }),
      );
    });
  }
  return cities.map((city) => ({
    cityId: city.id,
    tier: tiersByCityId.get(city.id) ?? "local",
  }));
}

function requiredPath(argumentsByName, name) {
  const value = argumentsByName.get(name);
  if (!value) throw new Error(`Missing ${name}.`);
  return resolve(value);
}

export async function run(argumentsList) {
  const argumentsByName = new Map();
  for (let index = 0; index < argumentsList.length; index += 2) {
    argumentsByName.set(argumentsList[index], argumentsList[index + 1]);
  }
  const inputPath = requiredPath(argumentsByName, "--input");
  const outputPath = requiredPath(argumentsByName, "--output");
  const citiesPath = resolve(
    argumentsByName.get("--cities") ?? "apps/api/src/prisma/data/cities.json",
  );
  const sourcesPath = resolve(
    argumentsByName.get("--sources") ?? "data/geography-sources.json",
  );
  const [inputBytes, cities, sources] = await Promise.all([
    readFile(inputPath),
    readFile(citiesPath, "utf8").then(JSON.parse),
    readFile(sourcesPath, "utf8").then(JSON.parse),
  ]);
  const sha256 = verifyGeoNamesInput(inputBytes, sources.cities);
  const tiers = classifyCityMapTiers({
    cities,
    rows: parseGeoNamesRows(inputBytes.toString("utf8")),
  });
  const counts = Object.fromEntries(
    CITY_MAP_TIERS.map((tier) => [
      tier,
      tiers.filter((record) => record.tier === tier).length,
    ]),
  );
  await writeFile(
    outputPath,
    `${JSON.stringify({
      classifierVersion: CITY_MAP_TIER_CLASSIFIER_VERSION,
      input: {
        dataset: "GeoNames cities15000",
        filename: basename(inputPath),
        sha256,
      },
      tiers,
    }, null, 2)}\n`,
  );
  console.log(
    `Wrote ${tiers.length} city map tiers: ${counts.major} major, ${counts.regional} regional, ${counts.local} local.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
