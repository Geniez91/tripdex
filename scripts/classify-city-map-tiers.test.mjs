import assert from "node:assert/strict";
import test from "node:test";
import { classifyCityMapTiers } from "./classify-city-map-tiers.mjs";

function city(id, iso2, geonamesId) { return { id, iso2, geonamesId }; }
function row(geonamesId, countryIso2, population, featureCode = "PPL") { return { geonamesId, countryIso2, population, featureCode }; }

test("classifies map tiers from capital, population, and deterministic country rank", () => {
  const cities = [
    city("capital-below-million", "AA", 1), city("top-three-million", "AA", 2), city("third-million", "AA", 3),
    city("million-outside-top-three", "BB", 4), city("bb-first", "BB", 9), city("bb-second", "BB", 10), city("bb-third", "BB", 11),
    city("half-million", "CC", 5), city("top-five-under-hundred-thousand", "CC", 7), city("cc-first", "CC", 12), city("cc-second", "CC", 13), city("cc-third", "CC", 14),
    city("top-five-hundred-thousand", "DD", 6), city("dd-first", "DD", 15), city("dd-second", "DD", 16), city("dd-third", "DD", 17), city("dd-fourth", "DD", 18), city("missing-provider", "AA", 8),
  ];
  const rows = [
    row(1, "AA", 300_000, "PPLC"), row(2, "AA", 3_000_000), row(3, "AA", 2_000_000),
    row(4, "BB", 1_000_000), row(9, "BB", 4_000_000), row(10, "BB", 3_000_000), row(11, "BB", 2_000_000),
    row(5, "CC", 500_000), row(7, "CC", 90_000), row(12, "CC", 900_000), row(13, "CC", 800_000), row(14, "CC", 700_000),
    row(6, "DD", 150_000), row(15, "DD", 600_000), row(16, "DD", 500_000), row(17, "DD", 400_000), row(18, "DD", 300_000),
  ];
  assert.deepEqual(classifyCityMapTiers({ cities, rows }), [
    { cityId: "capital-below-million", tier: "major" }, { cityId: "top-three-million", tier: "major" }, { cityId: "third-million", tier: "major" },
    { cityId: "million-outside-top-three", tier: "regional" }, { cityId: "bb-first", tier: "major" }, { cityId: "bb-second", tier: "major" }, { cityId: "bb-third", tier: "major" },
    { cityId: "half-million", tier: "regional" }, { cityId: "top-five-under-hundred-thousand", tier: "local" }, { cityId: "cc-first", tier: "regional" }, { cityId: "cc-second", tier: "regional" }, { cityId: "cc-third", tier: "regional" },
    { cityId: "top-five-hundred-thousand", tier: "regional" }, { cityId: "dd-first", tier: "regional" }, { cityId: "dd-second", tier: "regional" }, { cityId: "dd-third", tier: "regional" }, { cityId: "dd-fourth", tier: "regional" }, { cityId: "missing-provider", tier: "local" },
  ]);
});

test("uses GeoNames id to resolve equal-population country ranks", () => {
  const cities = [city("higher-geonames-id", "AA", 20), city("lower-geonames-id", "AA", 10), city("first", "AA", 1), city("second", "AA", 2)];
  const rows = [row(20, "AA", 1_000_000), row(10, "AA", 1_000_000), row(1, "AA", 3_000_000), row(2, "AA", 2_000_000)];
  assert.deepEqual(classifyCityMapTiers({ cities, rows }), [
    { cityId: "higher-geonames-id", tier: "regional" }, { cityId: "lower-geonames-id", tier: "major" },
    { cityId: "first", tier: "major" }, { cityId: "second", tier: "major" },
  ]);
});