import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeCityIdentityMaterialization,
  citySlug,
  materializeCityIdentities,
  preflightCityIdentityMaterialization,
  validateSlugOverrides,
} from "./materialize-city-identities.mjs";
import { prepareConservativeCityPublication } from "./prepare-conservative-city-publication.mjs";

function candidate({ geonamesId, name, countryIso2 = "AA" }) {
  return {
    geonamesId,
    name,
    asciiname: name,
    countryIso2,
    featureCode: "PPL",
    admin1Code: "01",
    admin2Code: "001",
    latitude: 1,
    longitude: 2,
    population: 60000,
  };
}

const existingCity = {
  id: "legacy-opaque-id",
  iso2: "AA",
  name: "Existing Product Name",
  slug: "existing-product-slug",
  latitude: 1,
  longitude: 2,
  geonamesId: 1,
  catalogReason: "legacy-non-capital",
};

test("uses the existing city slug semantics", () => {
  assert.equal(citySlug("S\u00e3o Tom\u00e9 & Pr\u00edncipe"), "sao-tome-principe");
});

test("preserves canonical identities and materializes opaque UUIDs only once", () => {
  const candidates = [
    candidate({ geonamesId: 1, name: "Changed Source Name" }),
    candidate({ geonamesId: 2, name: "New City" }),
  ];
  const analysis = analyzeCityIdentityMaterialization({
    cities: [existingCity],
    publicationCandidates: candidates,
    overrides: [],
  });
  assert.equal(analysis.existingIdentityCount, 1);
  assert.equal(analysis.newIdentityCount, 1);
  assert.equal(analysis.records.find((record) => record.geonamesId === 1).slug, "existing-product-slug");

  const first = materializeCityIdentities({
    cities: [existingCity],
    publicationCandidates: candidates,
    overrides: [],
    createId: () => "8a0ad4ce-6911-4d7e-a269-ef98742bf402",
  });
  assert.equal(first[0], existingCity);
  assert.equal(first[1].id, "8a0ad4ce-6911-4d7e-a269-ef98742bf402");
  assert.equal(first[1].slug, "new-city");
  assert.equal(first[1].catalogReason, "conservative-publication");

  const second = materializeCityIdentities({
    cities: first,
    publicationCandidates: candidates,
    overrides: [],
    createId: () => {
      throw new Error("new identity should not be assigned");
    },
  });
  assert.deepEqual(second, first);
});

test("blocks country-scoped collisions before UUID generation", () => {
  let generated = false;
  assert.throws(
    () => materializeCityIdentities({
      cities: [],
      publicationCandidates: [
        candidate({ geonamesId: 2, name: "S\u00e3o Paulo" }),
        candidate({ geonamesId: 3, name: "Sao Paulo" }),
      ],
      overrides: [],
      createId: () => {
        generated = true;
        return "must-not-be-used";
      },
    }),
    /unresolved country-scoped slug collisions/,
  );
  assert.equal(generated, false);
});

test("uses an explicit override to resolve a collision", () => {
  const candidates = [
    candidate({ geonamesId: 2, name: "S\u00e3o Paulo" }),
    candidate({ geonamesId: 3, name: "Sao Paulo" }),
  ];
  const materialized = materializeCityIdentities({
    cities: [],
    publicationCandidates: candidates,
    overrides: [{ geonamesId: 3, slug: "sao-paulo-interior" }],
    createId: (() => {
      let index = 0;
      return () => `f41e20cc-1bf5-4444-9999-00000000000${index++}`;
    })(),
  });
  assert.deepEqual(materialized.map((city) => city.slug), ["sao-paulo", "sao-paulo-interior"]);
  assert.equal(new Set(materialized.map((city) => `AA:${city.slug}`)).size, materialized.length);
});

test("rejects duplicate, stale, and non-unique slug overrides", () => {
  const candidates = [candidate({ geonamesId: 2, name: "New City" })];
  assert.throws(
    () => validateSlugOverrides([
      { geonamesId: 2, slug: "new-city-a" },
      { geonamesId: 2, slug: "new-city-b" },
    ], candidates),
    /Duplicate city slug override/,
  );
  assert.throws(
    () => validateSlugOverrides([{ geonamesId: 99, slug: "unknown" }], candidates),
    /Unknown or stale city slug override/,
  );
  assert.throws(
    () => materializeCityIdentities({
      cities: [],
      publicationCandidates: [
        candidate({ geonamesId: 2, name: "First" }),
        candidate({ geonamesId: 3, name: "Second" }),
      ],
      overrides: [
        { geonamesId: 2, slug: "same" },
        { geonamesId: 3, slug: "same" },
      ],
    }),
    /unresolved country-scoped slug collisions/,
  );
});

function adminMappings(entries) {
  const admin1 = new Map();
  const admin2 = new Map();
  for (const entry of entries) {
    admin1.set(`AA:${entry.admin1}`, { name: entry.admin1Name, asciiname: entry.admin1Name });
    if (entry.admin2) admin2.set(`AA:${entry.admin1}:${entry.admin2}`, { name: entry.admin2Name, asciiname: entry.admin2Name });
  }
  return { admin1, admin2 };
}

function preflight(candidates, mappings, overrides = [], cities = []) {
  return preflightCityIdentityMaterialization({
    cities,
    publicationCandidates: candidates,
    overrides,
    admin1Mappings: mappings.admin1,
    admin2Mappings: mappings.admin2,
  });
}

test("preflights base, admin1, admin2, and override slugs without UUIDs", () => {
  const mappings = adminMappings([
    { admin1: "01", admin1Name: "North", admin2: "001", admin2Name: "One" },
    { admin1: "02", admin1Name: "South", admin2: "002", admin2Name: "Two" },
    { admin1: "01", admin1Name: "North", admin2: "002", admin2Name: "Two" },
  ]);
  const admin1 = preflight([
    candidate({ geonamesId: 2, name: "Spring", countryIso2: "AA" }),
    candidate({ geonamesId: 3, name: "Spring", countryIso2: "AA" }),
    candidate({ geonamesId: 4, name: "Ordinary", countryIso2: "AA" }),
  ].map((value, index) => ({ ...value, admin1Code: index === 1 ? "02" : "01" })), mappings);
  assert.deepEqual(admin1.proposalCounts, { BASE: 1, ADMIN1: 2, ADMIN1_ADMIN2: 0, OVERRIDE: 0, BLOCKED: 0 });
  assert.deepEqual(admin1.records.filter((record) => record.proposalReason === "ADMIN1").map((record) => record.proposedSlug), ["spring-north", "spring-south"]);
  assert.equal(admin1.records.every((record) => record.id == null), true);

  const admin2 = preflight([
    { ...candidate({ geonamesId: 5, name: "Harbor" }), admin1Code: "01", admin2Code: "001" },
    { ...candidate({ geonamesId: 6, name: "Harbor" }), admin1Code: "01", admin2Code: "002" },
  ], mappings);
  assert.deepEqual(admin2.proposalCounts, { BASE: 0, ADMIN1: 0, ADMIN1_ADMIN2: 2, OVERRIDE: 0, BLOCKED: 0 });
  assert.deepEqual(admin2.records.map((record) => record.proposedSlug), ["harbor-north-one", "harbor-north-two"]);

  const overridden = preflight([
    candidate({ geonamesId: 7, name: "Lake" }),
    candidate({ geonamesId: 8, name: "Lake" }),
  ], mappings, [{ geonamesId: 8, slug: "lake-south" }]);
  assert.deepEqual(overridden.proposalCounts, { BASE: 1, ADMIN1: 0, ADMIN1_ADMIN2: 0, OVERRIDE: 1, BLOCKED: 0 });
});

test("blocks unresolved groups atomically and detects second-order slug collisions", () => {
  const mappings = adminMappings([{ admin1: "01", admin1Name: "Bar", admin2: "001", admin2Name: "One" }, { admin1: "02", admin1Name: "Baz", admin2: "002", admin2Name: "Two" }]);
  const unresolved = preflight([
    { ...candidate({ geonamesId: 2, name: "Twin" }), admin1Code: "01", admin2Code: "001" },
    { ...candidate({ geonamesId: 3, name: "Twin" }), admin1Code: "01", admin2Code: "001" },
    candidate({ geonamesId: 4, name: "Safe" }),
  ], mappings);
  assert.equal(unresolved.proposalCounts.BLOCKED, 2);
  assert.equal(unresolved.blockedCounts.unresolvedSemanticGroup, 2);
  assert.deepEqual(unresolved.records.filter((record) => record.proposalReason === "BLOCKED").map((record) => record.geonamesId), [2, 3]);
  assert.equal(unresolved.safeMaterializationCandidateCount, 1);

  const secondOrder = preflight([
    { ...candidate({ geonamesId: 5, name: "Foo" }), admin1Code: "01", admin2Code: "001" },
    { ...candidate({ geonamesId: 6, name: "Foo" }), admin1Code: "02", admin2Code: "002" },
    candidate({ geonamesId: 7, name: "Foo Bar" }),
  ], mappings);
  assert.equal(secondOrder.blockedCounts.finalSlugCollision, 2);
  assert.deepEqual(secondOrder.records.filter((record) => record.proposalReason === "BLOCKED").map((record) => record.geonamesId), [5, 7]);
});

test("preflight preserves existing product identity despite provider changes deterministically", () => {
  const mappings = adminMappings([{ admin1: "01", admin1Name: "Changed Province", admin2: "001", admin2Name: "Changed District" }]);
  const inputs = [{ ...candidate({ geonamesId: 1, name: "Provider Renamed" }), admin1Code: "01", admin2Code: "001" }];
  const first = preflight(inputs, mappings, [], [existingCity]);
  const second = preflight(inputs, mappings, [], [existingCity]);
  assert.deepEqual(first, second);
  assert.equal(first.records[0].id, "legacy-opaque-id");
  assert.equal(first.records[0].proposedSlug, "existing-product-slug");
  assert.equal(first.newUuidCount, 0);
});

test("preflight receives the source-reconciled publication set", () => {
  const publication = prepareConservativeCityPublication({
    countries: [{ iso2: "AA" }],
    legacyCities: [],
    rows: [
      { ...candidate({ geonamesId: 9, name: "Duplicate" }), featureClass: "P" },
      { ...candidate({ geonamesId: 10, name: "Duplicate" }), featureClass: "P" },
    ],
    decisions: [],
    reconciliations: [{ sourceGeoNamesId: 9, preferredGeoNamesId: 10 }],
    input: { dataset: "fixture" },
  });
  const mappings = adminMappings([{ admin1: "01", admin1Name: "North", admin2: "001", admin2Name: "One" }]);
  const output = preflight(publication.publicationCandidates, mappings);
  assert.equal(output.publicationCandidateCount, 1);
  assert.equal(output.safeMaterializationCandidateCount, 1);
  assert.equal(output.records[0].geonamesId, 10);
});
