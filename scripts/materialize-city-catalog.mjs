import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateCityCatalog } from "./validate-city-catalog.mjs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function ensure(condition, message) { if (!condition) throw new Error(message); }
function value(args, name) { const result = args.get(name); if (!result) throw new Error(`Missing ${name}.`); return resolve(result); }
function compareCities(left, right) { return left.iso2.localeCompare(right.iso2, "en") || left.slug.localeCompare(right.slug, "en") || left.geonamesId - right.geonamesId; }

export function materializePreflightCatalog({ cities, countries, preflight, createId = randomUUID }) {
  ensure(preflight.proposalCounts?.BLOCKED >= 0, "Invalid city identity preflight.");
  const existingByGeoNamesId = new Map(cities.map((city) => [city.geonamesId, city]));
  const output = [];
  let newUuidCount = 0;
  for (const record of preflight.records) {
    if (!record.proposedSlug) continue;
    const existing = existingByGeoNamesId.get(record.geonamesId);
    if (existing) {
      ensure(record.proposalReason === "EXISTING", `Existing identity was reproposed: ${record.geonamesId}.`);
      ensure(existing.id === record.id && existing.slug === record.proposedSlug, `Existing identity changed: ${record.geonamesId}.`);
      output.push(existing);
      continue;
    }
    ensure(record.proposalReason !== "BLOCKED", `Blocked city was materialized: ${record.geonamesId}.`);
    const id = createId();
    ensure(UUID_PATTERN.test(id), `Materialized city id is not a UUIDv4: ${record.geonamesId}.`);
    output.push({ id, iso2: record.countryIso2, name: record.name, slug: record.proposedSlug, latitude: record.latitude, longitude: record.longitude, geonamesId: record.geonamesId, catalogReason: "conservative-publication" });
    newUuidCount += 1;
  }
  ensure(output.length === preflight.safeMaterializationCandidateCount, "Materialized city count differs from preflight.");
  ensure(newUuidCount === preflight.newUuidCount, "Materialized UUID count differs from preflight.");
  validateCityCatalog({ countries, cities: output });
  return output.sort(compareCities);
}

export async function run(argumentsList) {
  const args = new Map(); for (let index = 0; index < argumentsList.length; index += 2) args.set(argumentsList[index], argumentsList[index + 1]);
  const preflightPath = value(args, "--preflight"); const outputPath = value(args, "--output");
  const citiesPath = resolve(args.get("--cities") ?? "apps/api/src/prisma/data/cities.json");
  const countriesPath = resolve(args.get("--countries") ?? "apps/api/src/prisma/data/countries.json");
  const [preflight, cities, countries] = await Promise.all([readFile(preflightPath, "utf8").then(JSON.parse), readFile(citiesPath, "utf8").then(JSON.parse), readFile(countriesPath, "utf8").then(JSON.parse)]);
  const output = materializePreflightCatalog({ cities, countries, preflight });
  await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`Materialized ${output.length} canonical cities with ${preflight.newUuidCount} new UUIDs.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) run(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
