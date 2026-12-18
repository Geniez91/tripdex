import assert from "node:assert/strict";
import test from "node:test";
import {
  haversineKilometers,
  prepareCitySlugCollisionReview,
} from "./prepare-city-slug-collision-review.mjs";
import { analyzeCityIdentityMaterialization } from "./materialize-city-identities.mjs";

function candidate({
  geonamesId,
  name,
  countryIso2 = "AA",
  admin1Code = "01",
  admin2Code = "001",
  latitude = 1,
  longitude = 2,
}) {
  return {
    geonamesId,
    name,
    asciiname: name,
    countryIso2,
    featureCode: "PPL",
    admin1Code,
    admin2Code,
    latitude,
    longitude,
    population: 60000,
  };
}

const existingCity = {
  id: "canonical-city-id",
  iso2: "AA",
  name: "Existing City",
  slug: "shared",
  latitude: 1,
  longitude: 2,
  geonamesId: 1,
  catalogReason: "legacy-non-capital",
};

function queue() {
  return prepareCitySlugCollisionReview({
    countries: [{ iso2: "AA", name: "Alpha" }],
    cities: [existingCity],
    publicationCandidates: [
      candidate({ geonamesId: 1, name: "Changed source name" }),
      candidate({ geonamesId: 2, name: "Shared", longitude: 3 }),
      candidate({ geonamesId: 3, name: "Other" }),
    ],
    overrides: [],
    pplxDecisions: [{ geonamesId: 2, decision: "KEEP" }],
  });
}

test("uses the materialization collision groups without inferring editorial outcomes", () => {
  const output = queue();
  const analysis = analyzeCityIdentityMaterialization({
    cities: [existingCity],
    publicationCandidates: [
      candidate({ geonamesId: 1, name: "Changed source name" }),
      candidate({ geonamesId: 2, name: "Shared", longitude: 3 }),
      candidate({ geonamesId: 3, name: "Other" }),
    ],
    overrides: [],
  });
  assert.equal(output.unresolvedSlugCollisions.collisionGroupCount, analysis.slugCollisionGroups.length);
  assert.equal(output.unresolvedSlugCollisions.involvedRecordCount, analysis.slugCollisionRecordCount);
  assert.equal(output.groups[0].proposedSlug, "shared");
  assert.equal(output.groups[0].countryName, "Alpha");
  assert.equal(output.groups[0].candidates[0].existingCanonicalCity, true);
  assert.equal(output.groups[0].candidates[0].existingTripdexId, "canonical-city-id");
  assert.equal(output.groups[0].candidates[1].pplxReviewDecision, "KEEP");
  assert.equal(Object.hasOwn(output.groups[0], "classification"), false);
  assert.equal(Object.hasOwn(output.groups[0], "recommendation"), false);
});

test("computes deterministic Haversine distance evidence", () => {
  const kilometers = haversineKilometers(
    { latitude: 0, longitude: 0 },
    { latitude: 0, longitude: 1 },
  );
  assert.ok(Math.abs(kilometers - 111.195) < 0.001);
  const output = queue();
  assert.deepEqual(output, queue());
  assert.deepEqual(output.groups[0].pairwiseDistances, [
    { leftGeonamesId: 1, rightGeonamesId: 2, kilometers: 111.178 },
  ]);
});

test("reports admin and distance summary evidence without categorizing groups", () => {
  const output = queue();
  assert.deepEqual(output.groups[0].adminContext, {
    admin1Codes: ["01"],
    admin2Codes: ["001"],
    distinctAdmin1Regions: 1,
    distinctAdmin2Regions: 1,
    allCandidatesShareAdmin1: true,
    allCandidatesShareAdminContext: true,
  });
  assert.deepEqual(output.unresolvedSlugCollisions.groupSizeDistribution, [
    { candidateCount: 2, groupCount: 1 },
  ]);
  assert.equal(output.unresolvedSlugCollisions.groupsWithExistingCanonicalCity, 1);
  assert.equal(output.unresolvedSlugCollisions.groupsWithSharedAdminContext, 1);
});
