import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseGeoNamesRows,
  verifyGeoNamesInput,
} from "./prepare-city-candidates.mjs";

export const CITY_PUBLICATION_SELECTOR_VERSION = "2";

const DEFAULT_DECISIONS_PATH = "data/city-catalog-pplx-reviews.json";
const DEFAULT_RECONCILIATIONS_PATH = "data/city-catalog-source-reconciliations.json";
const DEFAULT_GEOGRAPHY_SOURCES_PATH = "data/geography-sources.json";
const REVIEW_DECISIONS = new Set(["KEEP", "REJECT"]);

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function compareCandidates(left, right) {
  return (
    left.countryIso2.localeCompare(right.countryIso2, "en") ||
    left.name.localeCompare(right.name, "en") ||
    left.geonamesId - right.geonamesId
  );
}

function candidateFromRow(row) {
  return {
    geonamesId: row.geonamesId,
    name: row.name,
    asciiname: row.asciiname,
    countryIso2: row.countryIso2,
    featureCode: row.featureCode,
    admin1Code: row.admin1Code,
    admin2Code: row.admin2Code,
    latitude: row.latitude,
    longitude: row.longitude,
    population: row.population,
  };
}

export function validatePplxReviewDecisions(decisions, reviewCandidates) {
  ensure(Array.isArray(decisions), "PPLX review decisions must be an array.");
  const candidatesByGeoNamesId = new Map(
    reviewCandidates.map((candidate) => [candidate.geonamesId, candidate]),
  );
  const decisionsByGeoNamesId = new Map();
  for (const decision of decisions) {
    ensure(
      Number.isInteger(decision.geonamesId) && decision.geonamesId > 0,
      "Invalid PPLX review GeoNames id.",
    );
    ensure(
      REVIEW_DECISIONS.has(decision.decision),
      `Invalid PPLX review decision: ${decision.geonamesId}.`,
    );
    ensure(
      !decisionsByGeoNamesId.has(decision.geonamesId),
      `Duplicate PPLX review decision: ${decision.geonamesId}.`,
    );
    ensure(
      candidatesByGeoNamesId.has(decision.geonamesId),
      `Unknown or stale PPLX review GeoNames id: ${decision.geonamesId}.`,
    );
    decisionsByGeoNamesId.set(decision.geonamesId, decision.decision);
  }
  return decisionsByGeoNamesId;
}

export function validateSourceReconciliations({
  reconciliations,
  baselineRows,
  publicationRows,
  canonicalGeoNamesIds,
}) {
  ensure(Array.isArray(reconciliations), "City source reconciliations must be an array.");
  const baselineByGeoNamesId = new Map(
    baselineRows.map((row) => [row.geonamesId, row]),
  );
  const publicationGeoNamesIds = new Set(
    publicationRows.map((row) => row.geonamesId),
  );
  const reconciledToByGeoNamesId = new Map();

  for (const reconciliation of reconciliations) {
    const sourceGeoNamesId = reconciliation.sourceGeoNamesId;
    const preferredGeoNamesId = reconciliation.preferredGeoNamesId;
    ensure(
      Number.isInteger(sourceGeoNamesId) && sourceGeoNamesId > 0,
      "Invalid reconciled GeoNames source id.",
    );
    ensure(
      Number.isInteger(preferredGeoNamesId) && preferredGeoNamesId > 0,
      "Invalid preferred GeoNames source id.",
    );
    ensure(
      sourceGeoNamesId !== preferredGeoNamesId,
      `City source reconciliation cannot target itself: ${sourceGeoNamesId}.`,
    );
    ensure(
      !reconciledToByGeoNamesId.has(sourceGeoNamesId),
      `Duplicate city source reconciliation: ${sourceGeoNamesId}.`,
    );
    const source = baselineByGeoNamesId.get(sourceGeoNamesId);
    const preferred = baselineByGeoNamesId.get(preferredGeoNamesId);
    ensure(source, `Unknown or stale reconciled GeoNames source id: ${sourceGeoNamesId}.`);
    ensure(preferred, `Unknown or stale preferred GeoNames source id: ${preferredGeoNamesId}.`);
    ensure(
      !canonicalGeoNamesIds.has(sourceGeoNamesId),
      `Existing canonical TripDex city cannot be reconciled: ${sourceGeoNamesId}.`,
    );
    ensure(
      publicationGeoNamesIds.has(sourceGeoNamesId),
      `Reconciled GeoNames source is not publication-eligible: ${sourceGeoNamesId}.`,
    );
    ensure(
      publicationGeoNamesIds.has(preferredGeoNamesId),
      `Preferred GeoNames source is not publication-eligible: ${preferredGeoNamesId}.`,
    );
    ensure(
      source.countryIso2 === preferred.countryIso2,
      `City source reconciliation crosses countries: ${sourceGeoNamesId}.`,
    );
    reconciledToByGeoNamesId.set(sourceGeoNamesId, preferredGeoNamesId);
  }

  for (const sourceGeoNamesId of reconciledToByGeoNamesId.keys()) {
    const visited = new Set();
    let currentGeoNamesId = sourceGeoNamesId;
    while (reconciledToByGeoNamesId.has(currentGeoNamesId)) {
      ensure(
        !visited.has(currentGeoNamesId),
        `City source reconciliation cycle: ${sourceGeoNamesId}.`,
      );
      visited.add(currentGeoNamesId);
      currentGeoNamesId = reconciledToByGeoNamesId.get(currentGeoNamesId);
    }
  }
  for (const preferredGeoNamesId of reconciledToByGeoNamesId.values()) {
    ensure(
      !reconciledToByGeoNamesId.has(preferredGeoNamesId),
      `Preferred GeoNames source is itself reconciled: ${preferredGeoNamesId}.`,
    );
  }
  return reconciledToByGeoNamesId;
}

export function prepareConservativeCityPublication({
  countries,
  legacyCities,
  rows,
  decisions,
  reconciliations = [],
  input,
}) {
  const countryCodes = new Set(countries.map((country) => country.iso2));
  const canonicalGeoNamesIds = new Set(
    legacyCities.map((city) => city.geonamesId),
  );
  const populatedPlaces = rows.filter(
    (row) => row.featureClass === "P" && countryCodes.has(row.countryIso2),
  );
  const baselineRows = populatedPlaces.filter(
    (row) =>
      row.population >= 50000 ||
      row.featureCode === "PPLC" ||
      canonicalGeoNamesIds.has(row.geonamesId),
  );
  const baselineGeoNamesIds = new Set(
    baselineRows.map((row) => row.geonamesId),
  );
  const preservedCanonicalCities = legacyCities.map((city) => ({
    id: city.id,
    iso2: city.iso2,
    name: city.name,
    slug: city.slug,
    geonamesId: city.geonamesId,
    foundInPinnedInput: baselineGeoNamesIds.has(city.geonamesId),
  }));
  const reviewRows = baselineRows.filter(
    (row) =>
      row.featureCode === "PPLX" && !canonicalGeoNamesIds.has(row.geonamesId),
  );
  const decisionsByGeoNamesId = validatePplxReviewDecisions(
    decisions,
    reviewRows,
  );
  const publicationRowsBeforeSourceReconciliation = baselineRows.filter(
    (row) =>
      row.featureCode !== "PPLX" ||
      canonicalGeoNamesIds.has(row.geonamesId) ||
      decisionsByGeoNamesId.get(row.geonamesId) === "KEEP",
  );
  const reconciledToByGeoNamesId = validateSourceReconciliations({
    reconciliations,
    baselineRows,
    publicationRows: publicationRowsBeforeSourceReconciliation,
    canonicalGeoNamesIds,
  });
  const publicationRows = publicationRowsBeforeSourceReconciliation.filter(
    (row) => !reconciledToByGeoNamesId.has(row.geonamesId),
  );
  const pendingReviewCandidates = reviewRows
    .filter((row) => !decisionsByGeoNamesId.has(row.geonamesId))
    .map(candidateFromRow)
    .sort(compareCandidates);
  const keptReviewCandidates = reviewRows
    .filter((row) => decisionsByGeoNamesId.get(row.geonamesId) === "KEEP")
    .map(candidateFromRow)
    .sort(compareCandidates);
  const rejectedReviewCandidates = reviewRows
    .filter((row) => decisionsByGeoNamesId.get(row.geonamesId) === "REJECT")
    .map(candidateFromRow)
    .sort(compareCandidates);

  return {
    selectorVersion: CITY_PUBLICATION_SELECTOR_VERSION,
    input,
    baselineCandidateCount: baselineRows.length,
    publicationCandidateCountBeforeSourceReconciliation:
      publicationRowsBeforeSourceReconciliation.length,
    publicationCandidateCount: publicationRows.length,
    sourceReconciliationCount: reconciledToByGeoNamesId.size,
    reconciledSourceCandidates: [...reconciledToByGeoNamesId.entries()]
      .map(([sourceGeoNamesId, preferredGeoNamesId]) => ({
        sourceGeoNamesId,
        preferredGeoNamesId,
      }))
      .sort((left, right) => left.sourceGeoNamesId - right.sourceGeoNamesId),
    pplxReviewCandidateCount: reviewRows.length,
    preservedCanonicalCities,
    canonicalCitiesMissingFromPinnedInput: preservedCanonicalCities.filter(
      (city) => !city.foundInPinnedInput,
    ),
    reviewDecisionCounts: {
      KEEP: keptReviewCandidates.length,
      REJECT: rejectedReviewCandidates.length,
      PENDING: pendingReviewCandidates.length,
    },
    publicationCandidates: publicationRows
      .map(candidateFromRow)
      .sort(compareCandidates),
    pendingPplxReviewCandidates: pendingReviewCandidates,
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
  const inputPath = argumentValue(argumentsByName, "--input");
  const outputPath = argumentValue(argumentsByName, "--output");
  const countriesPath = resolve(
    argumentsByName.get("--countries") ?? "apps/api/src/prisma/data/countries.json",
  );
  const citiesPath = resolve(
    argumentsByName.get("--cities") ?? "apps/api/src/prisma/data/cities.json",
  );
  const decisionsPath = resolve(
    argumentsByName.get("--decisions") ?? DEFAULT_DECISIONS_PATH,
  );
  const reconciliationsPath = resolve(
    argumentsByName.get("--reconciliations") ?? DEFAULT_RECONCILIATIONS_PATH,
  );
  const geographySourcesPath = resolve(
    argumentsByName.get("--sources") ?? DEFAULT_GEOGRAPHY_SOURCES_PATH,
  );
  const inputBytes = await readFile(inputPath);
  const [countries, legacyCities, reviewArtifact, reconciliationArtifact, geographySources] =
    await Promise.all([
      readFile(countriesPath, "utf8").then(JSON.parse),
      readFile(citiesPath, "utf8").then(JSON.parse),
      readFile(decisionsPath, "utf8").then(JSON.parse),
      readFile(reconciliationsPath, "utf8").then(JSON.parse),
      readFile(geographySourcesPath, "utf8").then(JSON.parse),
    ]);
  ensure(reviewArtifact.version === 1, "Unsupported PPLX review artifact version.");
  ensure(
    reconciliationArtifact.version === 1,
    "Unsupported city source reconciliation artifact version.",
  );
  const inputSha256 = verifyGeoNamesInput(inputBytes, geographySources.cities);
  const output = prepareConservativeCityPublication({
    countries,
    legacyCities,
    rows: parseGeoNamesRows(inputBytes.toString("utf8")),
    decisions: reviewArtifact.decisions,
    reconciliations: reconciliationArtifact.reconciliations,
    input: {
      dataset: "GeoNames cities15000",
      filename: basename(inputPath),
      sha256: inputSha256,
      decisions: {
        filename: basename(decisionsPath),
        sha256: createHash("sha256")
          .update(await readFile(decisionsPath))
          .digest("hex"),
      },
      reconciliations: {
        filename: basename(reconciliationsPath),
        sha256: createHash("sha256")
          .update(await readFile(reconciliationsPath))
          .digest("hex"),
      },
    },
  });
  await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`);
  console.log(
    `Wrote ${output.publicationCandidateCount} publication candidates and ${output.reviewDecisionCounts.PENDING} pending PPLX reviews.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
