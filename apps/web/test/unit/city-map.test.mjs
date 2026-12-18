import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load(path, dependencies = {}) {
  const source = readFileSync(new URL(`../../app/${path}`, import.meta.url), "utf8");
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { URL, module, exports: module.exports, require: name => dependencies[name] ?? {}, ...dependencies });
  return module.exports;
}

test("city map API requests the dedicated global reference endpoint", async () => {
  let request;
  const apiUrl = load("services/api/api-url.ts").apiUrl;
  const service = load("services/api/city-map.ts", {
    "./api-url": { apiUrl },
    $fetch: async (...args) => { request = args; return []; },
  });
  const controller = new AbortController();
  await service.getCityMap("https://api.tripdex.test", controller.signal);
  assert.equal(new URL(request[0]).pathname, "/cities/map");
  assert.equal(request[1].signal, controller.signal);
});

test("city map API scopes Country Atlas requests without changing the map contract", async () => {
  let request;
  const apiUrl = load("services/api/api-url.ts").apiUrl;
  const service = load("services/api/city-map.ts", {
    "./api-url": { apiUrl },
    $fetch: async (...args) => { request = args; return []; },
  });
  await service.getCityMap("https://api.tripdex.test", undefined, "country/id");
  const url = new URL(request[0]);
  assert.equal(url.pathname, "/cities/map");
  assert.equal(url.searchParams.get("countryId"), "country/id");
});

test("city map records retain canonical identity and map tier in GeoJSON properties", () => {
  const { toCityMapGeoJson } = load("services/cityMapGeoJson.ts");
  const result = toCityMapGeoJson([{
    id: "city-jp-tokyo", countryId: "country-jp", name: "Tokyo", slug: "tokyo",
    latitude: 35.6762, longitude: 139.6503, mapTier: "major",
  }]);
  assert.equal(JSON.stringify(result.features[0].geometry.coordinates), JSON.stringify([139.6503, 35.6762]));
  assert.equal(JSON.stringify(result.features[0].properties), JSON.stringify({
    id: "city-jp-tokyo", countryId: "country-jp", name: "Tokyo", slug: "tokyo", mapTier: "major",
  }));
});
