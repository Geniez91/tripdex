import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeCityIdentityMaterialization,
  citySlug,
  materializeCityIdentities,
  validateSlugOverrides,
} from "./materialize-city-identities.mjs";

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
