import assert from "node:assert/strict";
import test from "node:test";
import {
  prepareConservativeCityPublication,
} from "./prepare-conservative-city-publication.mjs";

const countries = [{ iso2: "AA" }];
const legacyCities = [
  { id: "legacy-city", iso2: "AA", name: "Legacy", slug: "legacy", geonamesId: 4 },
];

function row({ geonamesId, name, featureCode = "PPL", population = 60000 }) {
  return {
    geonamesId,
    name,
    asciiname: name,
    countryIso2: "AA",
    featureClass: "P",
    featureCode,
    admin1Code: "01",
    admin2Code: "001",
    latitude: geonamesId,
    longitude: geonamesId,
    population,
  };
}

const rows = [
  row({ geonamesId: 1, name: "Automatic" }),
  row({ geonamesId: 2, name: "Review", featureCode: "PPLX" }),
  row({ geonamesId: 3, name: "Capital", featureCode: "PPLC", population: 1 }),
  row({ geonamesId: 4, name: "Legacy", population: 1 }),
];

function prepare(decisions = []) {
  return prepareConservativeCityPublication({
    countries,
    legacyCities,
    rows,
    decisions,
    input: { dataset: "fixture" },
  });
}

test("partitions conservative publication candidates deterministically", () => {
  const first = prepare();
  const second = prepare();
  assert.deepEqual(first, second);
  assert.equal(first.baselineCandidateCount, 4);
  assert.equal(first.publicationCandidateCount, 3);
  assert.equal(first.pplxReviewCandidateCount, 1);
  assert.deepEqual(first.reviewDecisionCounts, { KEEP: 0, REJECT: 0, PENDING: 1 });
  assert.deepEqual(first.publicationCandidates.map((candidate) => candidate.geonamesId), [1, 3, 4]);
  assert.equal(first.preservedCanonicalCities[0].id, "legacy-city");
  assert.equal(first.preservedCanonicalCities[0].slug, "legacy");
  assert.equal(first.preservedCanonicalCities[0].foundInPinnedInput, true);
});

test("includes only explicitly kept PPLX candidates", () => {
  const kept = prepare([{ geonamesId: 2, decision: "KEEP" }]);
  const rejected = prepare([{ geonamesId: 2, decision: "REJECT" }]);
  assert.deepEqual(kept.reviewDecisionCounts, { KEEP: 1, REJECT: 0, PENDING: 0 });
  assert.deepEqual(kept.publicationCandidates.map((candidate) => candidate.geonamesId), [1, 3, 4, 2]);
  assert.deepEqual(rejected.reviewDecisionCounts, { KEEP: 0, REJECT: 1, PENDING: 0 });
  assert.deepEqual(rejected.publicationCandidates.map((candidate) => candidate.geonamesId), [1, 3, 4]);
});

test("rejects duplicate and unknown PPLX decisions", () => {
  assert.throws(
    () => prepare([{ geonamesId: 2, decision: "KEEP" }, { geonamesId: 2, decision: "REJECT" }]),
    /Duplicate PPLX review decision/,
  );
  assert.throws(
    () => prepare([{ geonamesId: 99, decision: "KEEP" }]),
    /Unknown or stale PPLX review GeoNames id/,
  );
});
