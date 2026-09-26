import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(
  new URL("../../app/services/maplibreSpike.ts", import.meta.url),
  "utf8",
);
const module = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  { module, exports: module.exports },
);
const {
  MAPLIBRE_SPIKE_DEMO_ROUTE_STOPS,
  demoRouteLineString,
  geometryBounds,
  getSpikeCityVisibilityTier,
  toMapLibreCityFeatures,
} = module.exports;

test("canonical city records become stable GeoJSON point features", () => {
  const cities = [{
    id: "city-fr-paris",
    iso2: "FR",
    name: "Paris",
    slug: "paris",
    latitude: 48.8566,
    longitude: 2.3522,
  }];

  const result = toMapLibreCityFeatures(cities);

  assert.equal(result.features.length, 1);
  assert.equal(JSON.stringify(result.features[0].geometry.coordinates), JSON.stringify([2.3522, 48.8566]));
  assert.equal(JSON.stringify(result.features[0].properties), JSON.stringify({ id: "city-fr-paris", iso2: "FR", name: "Paris", slug: "paris", spikeVisibilityTier: getSpikeCityVisibilityTier("city-fr-paris") }));
});

test("temporary density tiers are deterministic and bounded", () => {
  for (const id of ["city-fr-paris", "city-us-new-york", "city-jp-tokyo"]) {
    const tier = getSpikeCityVisibilityTier(id);
    assert.equal(tier, getSpikeCityVisibilityTier(id));
    assert.ok(tier >= 0 && tier <= 2);
  }
});

test("demo-only ordered stops form a LineString in declared order", () => {
  const line = demoRouteLineString();

  assert.equal(line.coordinates.length, MAPLIBRE_SPIKE_DEMO_ROUTE_STOPS.length);
  assert.equal(JSON.stringify(line.coordinates[0]), JSON.stringify([-9.1393, 38.7223]));
  assert.equal(JSON.stringify(line.coordinates.at(-1)), JSON.stringify([139.6917, 35.6895]));
});

test("country geometry bounds include every polygon coordinate", () => {
  const bounds = geometryBounds({
    type: "Polygon",
    coordinates: [[[2, 48], [4, 48], [4, 50], [2, 50], [2, 48]]],
  });

  assert.equal(JSON.stringify(bounds), JSON.stringify([[2, 48], [4, 50]]));
});

test("the committed materialized catalog yields all 11,610 City features", () => {
  const catalog = JSON.parse(readFileSync(
    new URL("../../../api/src/prisma/data/cities.json", import.meta.url),
    "utf8",
  ));
  const features = toMapLibreCityFeatures(catalog);

  assert.equal(features.features.length, 11610);
  assert.equal(features.features[0].properties.id, catalog[0].id);
});
