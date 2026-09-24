import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { citySlug, analyzeCityIdentityMaterialization } from "./materialize-city-identities.mjs";
import {
  parseGeoNamesAdmin1,
  parseGeoNamesAdmin2,
  resolveAdministrativeContext,
  verifyGeoNamesReferenceInput,
} from "./geonames-administrative-context.mjs";

function ensure(condition, message) { if (!condition) throw new Error(message); }
function candidateAdminName(mapping) {
  if (!mapping) return null;
  return citySlug(mapping.name) || citySlug(mapping.asciiname) || null;
}
function proposedSlug(base, names) {
  return names.every(Boolean) ? `${base}-${names.join("-")}` : null;
}
function unique(values) { return new Set(values).size === values.length; }
function groupProposal(records, admin1Mappings, admin2Mappings) {
  const contexts = records.map((record) => ({ record, ...resolveAdministrativeContext(record, admin1Mappings, admin2Mappings) }));
  const admin1Proposals = contexts.map(({ record, admin1 }) => proposedSlug(record.slug, [candidateAdminName(admin1)]));
  if (admin1Proposals.every(Boolean) && unique(admin1Proposals)) return { method: "admin1", contexts, proposals: admin1Proposals };
  const admin2Proposals = contexts.map(({ record, admin1, admin2 }) => proposedSlug(record.slug, [candidateAdminName(admin1), candidateAdminName(admin2)]));
  if (admin2Proposals.every(Boolean) && unique(admin2Proposals)) return { method: "admin1-admin2", contexts, proposals: admin2Proposals };
  const available = admin1Proposals.filter(Boolean).length + admin2Proposals.filter(Boolean).length;
  return { method: "unresolved", partialEvidence: available > 0, contexts, proposals: admin2Proposals, admin1Proposals };
}
export function analyzeSemanticCitySlugs({ cities, publicationCandidates, overrides, admin1Mappings, admin2Mappings }) {
  const identity = analyzeCityIdentityMaterialization({ cities, publicationCandidates, overrides });
  const groups = identity.slugCollisionGroups.map((records) => {
    const result = groupProposal(records, admin1Mappings, admin2Mappings);
    return {
      countryIso2: records[0].countryIso2,
      slug: records[0].slug,
      candidateCount: records.length,
      method: result.method,
      partialEvidence: result.partialEvidence ?? false,
      candidates: result.contexts.map(({ record, admin1, admin2 }, index) => ({
        geonamesId: record.geonamesId, name: record.name, asciiname: record.asciiname,
        featureCode: record.featureCode, population: record.population, latitude: record.latitude, longitude: record.longitude,
        admin1Code: record.admin1Code, admin1Name: admin1?.name ?? null, admin1AsciiName: admin1?.asciiname ?? null,
        admin2Code: record.admin2Code, admin2Name: admin2?.name ?? null, admin2AsciiName: admin2?.asciiname ?? null,
        proposedSlug: result.proposals[index] ?? null,
      })),
    };
  });
  const counts = (method) => { const selected = groups.filter((group) => group.method === method); return { groups: selected.length, records: selected.reduce((total, group) => total + group.candidateCount, 0) }; };
  const partialGroups = groups.filter((group) => group.method === "unresolved" && group.partialEvidence);
  const missing = groups.flatMap((group) => group.candidates).reduce((total, candidate) => ({
    admin1: total.admin1 + (candidate.admin1Code && !candidate.admin1Name ? 1 : 0),
    admin2: total.admin2 + (candidate.admin2Code && !candidate.admin2Name ? 1 : 0),
  }), { admin1: 0, admin2: 0 });
  return { publicationCandidateCount: identity.publicationCandidateCount, collisionGroupCount: groups.length, admin1: counts("admin1"), admin1Admin2: counts("admin1-admin2"), partial: { groups: partialGroups.length, records: partialGroups.reduce((total, group) => total + group.candidateCount, 0) }, unresolved: counts("unresolved"), missingMappings: missing, groups };
}
function value(argumentsByName, name) { const result = argumentsByName.get(name); if (!result) throw new Error(`Missing ${name}.`); return resolve(result); }
export async function run(argumentsList) {
  const args = new Map(); for (let index = 0; index < argumentsList.length; index += 2) args.set(argumentsList[index], argumentsList[index + 1]);
  const publicationPath = value(args, "--publication"); const outputPath = value(args, "--output");
  const admin1Path = value(args, "--admin1"); const admin2Path = value(args, "--admin2");
  const citiesPath = resolve(args.get("--cities") ?? "apps/api/src/prisma/data/cities.json");
  const overridesPath = resolve(args.get("--overrides") ?? "data/city-catalog-slug-overrides.json"); const sourcesPath = resolve(args.get("--sources") ?? "data/geography-sources.json");
  const [publication, cities, overrides, sources, admin1Bytes, admin2Bytes] = await Promise.all([readFile(publicationPath, "utf8").then(JSON.parse), readFile(citiesPath, "utf8").then(JSON.parse), readFile(overridesPath, "utf8").then(JSON.parse), readFile(sourcesPath, "utf8").then(JSON.parse), readFile(admin1Path), readFile(admin2Path)]);
  ensure(overrides.version === 1, "Unsupported city slug override artifact version.");
  ensure(publication.input?.sha256 === sources.cities?.sha256, "Publication artifact does not reference the pinned GeoNames city source.");
  const admin1Sha256 = verifyGeoNamesReferenceInput(admin1Bytes, sources.cityAdministrativeNames?.admin1, "GeoNames admin1 input");
  const admin2Sha256 = verifyGeoNamesReferenceInput(admin2Bytes, sources.cityAdministrativeNames?.admin2, "GeoNames admin2 input");
  const output = analyzeSemanticCitySlugs({ cities, publicationCandidates: publication.publicationCandidates, overrides: overrides.overrides, admin1Mappings: parseGeoNamesAdmin1(admin1Bytes.toString("utf8")), admin2Mappings: parseGeoNamesAdmin2(admin2Bytes.toString("utf8")) });
  output.input = { cities15000Sha256: publication.input.sha256, admin1Sha256, admin2Sha256 };
  await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`Analyzed ${output.collisionGroupCount} collision groups: ${output.admin1.groups} admin1, ${output.admin1Admin2.groups} admin1/admin2, ${output.unresolved.groups} unresolved.`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) run(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
