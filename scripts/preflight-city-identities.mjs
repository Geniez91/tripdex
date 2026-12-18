import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { preflightCityIdentityMaterialization } from "./materialize-city-identities.mjs";
import { parseGeoNamesAdmin1, parseGeoNamesAdmin2, verifyGeoNamesReferenceInput } from "./geonames-administrative-context.mjs";

function ensure(condition, message) { if (!condition) throw new Error(message); }
function value(args, name) { const result = args.get(name); if (!result) throw new Error(`Missing ${name}.`); return resolve(result); }

export async function run(argumentsList) {
  const args = new Map(); for (let index = 0; index < argumentsList.length; index += 2) args.set(argumentsList[index], argumentsList[index + 1]);
  const publicationPath = value(args, "--publication"); const outputPath = value(args, "--output");
  const admin1Path = value(args, "--admin1"); const admin2Path = value(args, "--admin2");
  const citiesPath = resolve(args.get("--cities") ?? "apps/api/src/prisma/data/cities.json");
  const overridesPath = resolve(args.get("--overrides") ?? "data/city-catalog-slug-overrides.json");
  const sourcesPath = resolve(args.get("--sources") ?? "data/geography-sources.json");
  const [publication, cities, overrideArtifact, sources, admin1Bytes, admin2Bytes] = await Promise.all([
    readFile(publicationPath, "utf8").then(JSON.parse), readFile(citiesPath, "utf8").then(JSON.parse), readFile(overridesPath, "utf8").then(JSON.parse), readFile(sourcesPath, "utf8").then(JSON.parse), readFile(admin1Path), readFile(admin2Path),
  ]);
  ensure(overrideArtifact.version === 1, "Unsupported city slug override artifact version.");
  ensure(publication.input?.sha256 === sources.cities?.sha256, "Publication artifact does not reference the pinned GeoNames source.");
  const admin1Sha256 = verifyGeoNamesReferenceInput(admin1Bytes, sources.cityAdministrativeNames?.admin1, "GeoNames admin1 input");
  const admin2Sha256 = verifyGeoNamesReferenceInput(admin2Bytes, sources.cityAdministrativeNames?.admin2, "GeoNames admin2 input");
  const output = preflightCityIdentityMaterialization({ cities, publicationCandidates: publication.publicationCandidates, overrides: overrideArtifact.overrides, admin1Mappings: parseGeoNamesAdmin1(admin1Bytes.toString("utf8")), admin2Mappings: parseGeoNamesAdmin2(admin2Bytes.toString("utf8")) });
  output.input = { cities15000Sha256: publication.input.sha256, admin1Sha256, admin2Sha256, reconciliationsSha256: publication.input.reconciliations?.sha256 ?? null };
  await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`Preflighted ${output.safeMaterializationCandidateCount} safe city identities; ${output.proposalCounts.BLOCKED} remain blocked.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) run(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
