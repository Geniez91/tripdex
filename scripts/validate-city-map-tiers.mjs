import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CITY_MAP_TIERS } from "./classify-city-map-tiers.mjs";

export const EXPECTED_CITY_MAP_TIER_COUNTS = {
  major: 342,
  regional: 1226,
  local: 10042,
};

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

export function validateCityMapTiers({ cities, tiers, input, citySource }) {
  ensure(
    input?.sha256 === citySource?.sha256,
    "City map tier artifact source checksum differs from the authoritative GeoNames city source.",
  );
  ensure(
    tiers.length === cities.length,
    "City map tier record count differs from the canonical city count.",
  );
  const canonicalCityIds = new Set(cities.map((city) => city.id));
  const tieredCityIds = new Set();
  const counts = Object.fromEntries(CITY_MAP_TIERS.map((tier) => [tier, 0]));
  for (const record of tiers) {
    ensure(
      canonicalCityIds.has(record.cityId),
      `Unknown city map tier city id: ${record.cityId}.`,
    );
    ensure(
      !tieredCityIds.has(record.cityId),
      `Duplicate city map tier city id: ${record.cityId}.`,
    );
    tieredCityIds.add(record.cityId);
    ensure(
      CITY_MAP_TIERS.includes(record.tier),
      `Invalid city map tier: ${record.cityId}.`,
    );
    counts[record.tier] += 1;
  }
  ensure(
    tieredCityIds.size === canonicalCityIds.size,
    "City map tiers do not cover every canonical city.",
  );
  for (const [tier, expectedCount] of Object.entries(EXPECTED_CITY_MAP_TIER_COUNTS)) {
    ensure(
      counts[tier] === expectedCount,
      `Unexpected ${tier} city map tier count: ${counts[tier]}.`,
    );
  }
}

export async function run(argumentsList) {
  const [
    citiesPath = "apps/api/src/prisma/data/cities.json",
    tiersPath = "data/city-map-tiers.json",
  ] = argumentsList;
  const [cities, artifact, sources] = await Promise.all([
    readFile(resolve(citiesPath), "utf8").then(JSON.parse),
    readFile(resolve(tiersPath), "utf8").then(JSON.parse),
    readFile(resolve("data/geography-sources.json"), "utf8").then(JSON.parse),
  ]);
  validateCityMapTiers({
    cities,
    tiers: artifact.tiers,
    input: artifact.input,
    citySource: sources.cities,
  });
  console.log(`Validated ${artifact.tiers.length} city map tiers.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
