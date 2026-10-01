import assert from "node:assert/strict";
import test from "node:test";
import { validateCityMapTiers } from "./validate-city-map-tiers.mjs";

const cities = [{ id: "one" }, { id: "two" }, { id: "three" }];
const tiers = [{ cityId: "one", tier: "major" }, { cityId: "two", tier: "regional" }, { cityId: "three", tier: "local" }];

test("rejects map tier provenance from a stale provider input", () => {
  assert.throws(() => validateCityMapTiers({ cities, tiers, input: { sha256: "stale" }, citySource: { sha256: "current" } }), /map tier artifact source checksum differs/);
});

test("rejects duplicate map tier city identities", () => {
  assert.throws(() => validateCityMapTiers({ cities, tiers: [{ cityId: "one", tier: "major" }, { cityId: "one", tier: "regional" }, { cityId: "three", tier: "local" }], input: { sha256: "current" }, citySource: { sha256: "current" } }), /Duplicate city map tier city id/);
});