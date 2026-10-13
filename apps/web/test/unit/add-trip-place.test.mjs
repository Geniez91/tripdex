import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const app = new URL("../../app/", import.meta.url);
const read = path => readFileSync(new URL(path, app), "utf8");

function load(path) {
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { module, exports: module.exports, URLSearchParams });
  return module.exports;
}

test("Place API uses discovery, materialization, then owner Trip association contracts", async () => {
  const places = load("services/api/places.ts");
  const trips = load("services/api/trips.ts");
  const calls = [];
  const api = {
    get: async (path, options) => { calls.push(["get", path, options]); return { groups: {}, unavailableGroups: [] }; },
    post: async (path, options) => { calls.push(["post", path, options]); return { placeId: "place-a" }; },
  };
  await places.discoverPlaces(api, "country-a", "city-a");
  await places.materializePlace(api, { provider: "geoapify", externalId: "external-a", expectedCountryId: "country-a" });
  await trips.addTripPlace(api, "trip-a", "place-a");
  assert.deepEqual(calls.map(call => call[1]), ["/places/discover?countryId=country-a&cityId=city-a", "/places/materialize", "/me/trips/trip-a/places"]);
  assert.equal(JSON.stringify(calls[1][2].body), JSON.stringify({ provider: "geoapify", externalId: "external-a", expectedCountryId: "country-a" }));
  assert.equal(JSON.stringify(calls[2][2].body), JSON.stringify({ placeId: "place-a" }));
});

test("Add Place dialog retains correct association retries and communicates successful multi-adds", () => {
  const source = read("components/trips/AddTripPlaceDialog.vue");
  assert.match(source, /useCountryCities\(countryId/);
  assert.match(source, /discoverPlaces\(api, countryId\.value, cityId\.value/);
  assert.match(source, /expectedCountryId: countryId\.value/);
  assert.match(source, /await addTripPlace\(api, props\.trip\.id, placeId\)/);
  assert.match(source, /materialized\.value\[key\] \? "Le lieu est prêt/);
  assert.match(source, /success\.value = selected\.name/);
  assert.match(source, /a été ajouté au voyage\. Vous pouvez ajouter un autre lieu ou terminer/);
  assert.match(source, /success\.value = ""/);
  assert.match(source, /<VIcon icon="mdi-check-circle" size="18" \/>Ajouté au voyage/);
  assert.match(source, /v-if="!added\.includes\(keyFor\(item\)\)"/);
  assert.match(source, /@click="close">Terminer<\/VBtn>/);
  assert.match(source, /Aucun lieu trouvé dans cette catégorie/);
  assert.match(source, /temporairement indisponibles/);
  assert.match(source, /Ajouté au voyage/);
  assert.doesNotMatch(source, /places\/search/);
  assert.doesNotMatch(source, /TripCity/);
  assert.doesNotMatch(source, /item\.name\s*===|item\.latitude\s*===|item\.address\s*===/);
});

test("Trip detail exposes Add Place while preserving the owner Places section", () => {
  const source = read("pages/trips/[id].vue");
  assert.match(source, /Ajouter un lieu/);
  assert.match(source, /<AddTripPlaceDialog/);
  assert.match(source, /@added="handlePlaceAdded"/);
  assert.match(source, /await refresh\(\)/);
  assert.match(source, /tripsCache\.invalidate\(\)/);
});
