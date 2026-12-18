import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveAdministrativeContext } from "./geonames-administrative-context.mjs";

const DEFAULT_CITIES_PATH = "apps/api/src/prisma/data/cities.json";
const DEFAULT_OVERRIDES_PATH = "data/city-catalog-slug-overrides.json";
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function ensure(condition, message) { if (!condition) throw new Error(message); }

export function citySlug(value) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function compareRecords(left, right) {
  return left.countryIso2.localeCompare(right.countryIso2, "en") || left.slug.localeCompare(right.slug, "en") || left.geonamesId - right.geonamesId;
}

function cityRecord(candidate, existingCity, slug) {
  return { geonamesId: candidate.geonamesId, countryIso2: candidate.countryIso2, name: existingCity?.name ?? candidate.name, asciiname: candidate.asciiname, featureCode: candidate.featureCode, admin1Code: candidate.admin1Code, admin2Code: candidate.admin2Code, latitude: candidate.latitude, longitude: candidate.longitude, population: candidate.population, id: existingCity?.id ?? null, slug, existing: Boolean(existingCity) };
}

export function validateSlugOverrides(overrides, newCandidates) {
  ensure(Array.isArray(overrides), "City slug overrides must be an array.");
  const candidatesByGeoNamesId = new Map(newCandidates.map((candidate) => [candidate.geonamesId, candidate]));
  const overridesByGeoNamesId = new Map();
  for (const override of overrides) {
    ensure(Number.isInteger(override.geonamesId) && override.geonamesId > 0, "Invalid city slug override GeoNames id.");
    ensure(typeof override.slug === "string" && SLUG_PATTERN.test(override.slug), `Invalid city slug override: ${override.geonamesId}.`);
    ensure(!overridesByGeoNamesId.has(override.geonamesId), `Duplicate city slug override: ${override.geonamesId}.`);
    ensure(candidatesByGeoNamesId.has(override.geonamesId), `Unknown or stale city slug override GeoNames id: ${override.geonamesId}.`);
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
  return [...recordsByCountrySlug.values()].filter((group) => group.length > 1).map((group) => group.sort(compareRecords)).sort((left, right) => compareRecords(left[0], right[0]));
}

export function analyzeCityIdentityMaterialization({ cities, publicationCandidates, overrides }) {
  const existingCitiesByGeoNamesId = new Map(cities.map((city) => [city.geonamesId, city]));
  const publicationGeoNamesIds = new Set();
  for (const candidate of publicationCandidates) {
    ensure(!publicationGeoNamesIds.has(candidate.geonamesId), `Duplicate publication candidate GeoNames id: ${candidate.geonamesId}.`);
    publicationGeoNamesIds.add(candidate.geonamesId);
  }
  const newCandidates = publicationCandidates.filter((candidate) => !existingCitiesByGeoNamesId.has(candidate.geonamesId));
  const overridesByGeoNamesId = validateSlugOverrides(overrides, newCandidates);
  const records = publicationCandidates.map((candidate) => {
    const existingCity = existingCitiesByGeoNamesId.get(candidate.geonamesId);
    return cityRecord(candidate, existingCity, existingCity?.slug ?? overridesByGeoNamesId.get(candidate.geonamesId) ?? citySlug(candidate.name));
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
    slugCollisionRecordCount: slugCollisionGroups.reduce((count, group) => count + group.length, 0),
    slugCollisionCountryCount: new Set(slugCollisionGroups.map((group) => group[0].countryIso2)).size,
    materializable: missingSlugRecords.length === 0 && slugCollisionGroups.length === 0,
    records: records.sort(compareRecords),
  };
}

function candidateAdminName(mapping) { return mapping ? citySlug(mapping.name) || citySlug(mapping.asciiname) || null : null; }
function proposedSemanticSlug(base, names) { return names.every(Boolean) ? `${base}-${names.join("-")}` : null; }
function unique(values) { return new Set(values).size === values.length; }

export function semanticSlugGroupProposal(records, admin1Mappings, admin2Mappings) {
  const contexts = records.map((record) => ({ record, ...resolveAdministrativeContext(record, admin1Mappings, admin2Mappings) }));
  const admin1Proposals = contexts.map(({ record, admin1 }) => proposedSemanticSlug(record.slug, [candidateAdminName(admin1)]));
  if (admin1Proposals.every(Boolean) && unique(admin1Proposals)) return { method: "admin1", contexts, proposals: admin1Proposals };
  const admin2Proposals = contexts.map(({ record, admin1, admin2 }) => proposedSemanticSlug(record.slug, [candidateAdminName(admin1), candidateAdminName(admin2)]));
  if (admin2Proposals.every(Boolean) && unique(admin2Proposals)) return { method: "admin1-admin2", contexts, proposals: admin2Proposals };
  const available = admin1Proposals.filter(Boolean).length + admin2Proposals.filter(Boolean).length;
  return { method: "unresolved", partialEvidence: available > 0, contexts, proposals: admin2Proposals, admin1Proposals };
}

function preflightRecord(candidate, existingCity, overridesByGeoNamesId) {
  const existing = Boolean(existingCity);
  const slug = existingCity?.slug ?? overridesByGeoNamesId.get(candidate.geonamesId) ?? citySlug(candidate.name);
  return { ...cityRecord(candidate, existingCity, slug), proposedSlug: slug, proposalReason: existing ? "EXISTING" : overridesByGeoNamesId.has(candidate.geonamesId) ? "OVERRIDE" : "BASE", blockingReason: null };
}

function countByReason(records, reason) { return records.filter((record) => record.proposalReason === reason).length; }

export function preflightCityIdentityMaterialization({ cities, publicationCandidates, overrides, admin1Mappings, admin2Mappings }) {
  const base = analyzeCityIdentityMaterialization({ cities, publicationCandidates, overrides });
  ensure(admin1Mappings instanceof Map, "Pinned admin1 mappings are required for city identity preflight.");
  ensure(admin2Mappings instanceof Map, "Pinned admin2 mappings are required for city identity preflight.");
  const existingCitiesByGeoNamesId = new Map(cities.map((city) => [city.geonamesId, city]));
  const newCandidates = publicationCandidates.filter((candidate) => !existingCitiesByGeoNamesId.has(candidate.geonamesId));
  const overridesByGeoNamesId = validateSlugOverrides(overrides, newCandidates);
  const records = publicationCandidates.map((candidate) => preflightRecord(candidate, existingCitiesByGeoNamesId.get(candidate.geonamesId), overridesByGeoNamesId));
  const recordsByGeoNamesId = new Map(records.map((record) => [record.geonamesId, record]));
  const blockedGroups = [];

  for (const group of findCollisionGroups(records)) {
    const targets = group.filter((record) => !record.existing && record.proposalReason !== "OVERRIDE");
    if (targets.length === 0) continue;
    const proposal = semanticSlugGroupProposal(targets, admin1Mappings, admin2Mappings);
    if (proposal.method === "unresolved") {
      for (const record of targets) {
        record.proposedSlug = null;
        record.proposalReason = "BLOCKED";
        record.blockingReason = "UNRESOLVED_SEMANTIC_GROUP";
      }
      blockedGroups.push({ countryIso2: group[0].countryIso2, slug: group[0].slug, geonamesIds: targets.map((record) => record.geonamesId).sort((a, b) => a - b), reason: "UNRESOLVED_SEMANTIC_GROUP" });
      continue;
    }
    for (const [index, record] of targets.entries()) {
      record.proposedSlug = proposal.proposals[index];
      record.slug = proposal.proposals[index];
      record.proposalReason = proposal.method === "admin1" ? "ADMIN1" : "ADMIN1_ADMIN2";
    }
  }

  const finalCollisionGroups = findCollisionGroups(records.filter((record) => record.proposedSlug));
  for (const group of finalCollisionGroups) {
    const newRecords = group.filter((record) => !record.existing);
    ensure(newRecords.length > 0, `Existing canonical TripDex slugs collide: ${group[0].countryIso2}:${group[0].slug}.`);
    for (const record of newRecords) {
      if (record.proposalReason === "BLOCKED") continue;
      record.proposedSlug = null;
      record.proposalReason = "BLOCKED";
      record.blockingReason = "FINAL_SLUG_COLLISION";
    }
    blockedGroups.push({ countryIso2: group[0].countryIso2, slug: group[0].slug, geonamesIds: newRecords.map((record) => record.geonamesId).sort((a, b) => a - b), reason: "FINAL_SLUG_COLLISION" });
  }

  const safeRecords = records.filter((record) => record.proposedSlug);
  const safeSlugCollisionGroups = findCollisionGroups(safeRecords);
  ensure(safeSlugCollisionGroups.length === 0, "Materialization preflight produced non-unique country-scoped slugs.");
  const blockedRecords = records.filter((record) => record.proposalReason === "BLOCKED");
  const sortedRecords = records.sort(compareRecords);
  return {
    publicationCandidateCount: publicationCandidates.length,
    existingIdentityCount: countByReason(sortedRecords, "EXISTING"),
    newIdentityCount: sortedRecords.filter((record) => !record.existing).length,
    proposalCounts: { BASE: countByReason(sortedRecords, "BASE"), ADMIN1: countByReason(sortedRecords, "ADMIN1"), ADMIN1_ADMIN2: countByReason(sortedRecords, "ADMIN1_ADMIN2"), OVERRIDE: countByReason(sortedRecords, "OVERRIDE"), BLOCKED: blockedRecords.length },
    blockedCounts: { unresolvedSemanticGroup: blockedRecords.filter((record) => record.blockingReason === "UNRESOLVED_SEMANTIC_GROUP").length, finalSlugCollision: blockedRecords.filter((record) => record.blockingReason === "FINAL_SLUG_COLLISION").length },
    safeMaterializationCandidateCount: safeRecords.length,
    newUuidCount: safeRecords.filter((record) => !record.existing).length,
    baseSlugCollisionGroupCount: base.slugCollisionGroups.length,
    baseSlugCollisionRecordCount: base.slugCollisionRecordCount,
    blockedGroups: blockedGroups.sort((left, right) => left.countryIso2.localeCompare(right.countryIso2, "en") || left.slug.localeCompare(right.slug, "en")),
    records: sortedRecords,
  };
}

export function materializeCityIdentities({ cities, publicationCandidates, overrides, admin1Mappings, admin2Mappings, createId = randomUUID }) {
  const analysis = admin1Mappings && admin2Mappings
    ? preflightCityIdentityMaterialization({ cities, publicationCandidates, overrides, admin1Mappings, admin2Mappings })
    : analyzeCityIdentityMaterialization({ cities, publicationCandidates, overrides });
  ensure(
    admin1Mappings && admin2Mappings ? analysis.proposalCounts.BLOCKED === 0 : analysis.materializable,
    "City identity materialization is blocked by unresolved country-scoped slug collisions or missing slugs.",
  );
  const cityByGeoNamesId = new Map(cities.map((city) => [city.geonamesId, city]));
  const recordsByGeoNamesId = new Map(analysis.records.map((record) => [record.geonamesId, record]));
  return publicationCandidates.map((candidate) => {
    const existingCity = cityByGeoNamesId.get(candidate.geonamesId);
    if (existingCity) return existingCity;
    const record = recordsByGeoNamesId.get(candidate.geonamesId);
    return { id: createId(), iso2: candidate.countryIso2, name: candidate.name, slug: record.proposedSlug ?? record.slug, latitude: candidate.latitude, longitude: candidate.longitude, geonamesId: candidate.geonamesId, catalogReason: "conservative-publication" };
  });
}

function argumentValue(argumentsByName, name) { const value = argumentsByName.get(name); if (!value) throw new Error(`Missing ${name}.`); return resolve(value); }

export async function run(argumentsList) {
  const argumentsByName = new Map(); for (let index = 0; index < argumentsList.length; index += 2) argumentsByName.set(argumentsList[index], argumentsList[index + 1]);
  const publicationPath = argumentValue(argumentsByName, "--publication"); const outputPath = argumentValue(argumentsByName, "--output");
  const citiesPath = resolve(argumentsByName.get("--cities") ?? DEFAULT_CITIES_PATH); const overridesPath = resolve(argumentsByName.get("--overrides") ?? DEFAULT_OVERRIDES_PATH);
  const [publication, cities, overrideArtifact] = await Promise.all([readFile(publicationPath, "utf8").then(JSON.parse), readFile(citiesPath, "utf8").then(JSON.parse), readFile(overridesPath, "utf8").then(JSON.parse)]);
  ensure(overrideArtifact.version === 1, "Unsupported city slug override artifact version.");
  const analysis = analyzeCityIdentityMaterialization({ cities, publicationCandidates: publication.publicationCandidates, overrides: overrideArtifact.overrides });
  await writeFile(outputPath, `${JSON.stringify(analysis, null, 2)}\n`);
  console.log(`Analyzed ${analysis.publicationCandidateCount} publication candidates: ${analysis.slugCollisionGroups.length} country-scoped slug collision groups.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) run(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
