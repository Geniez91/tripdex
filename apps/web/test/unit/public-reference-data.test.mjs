import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { ref, shallowRef } from "vue";

const app = new URL("../../app/", import.meta.url);
const read = path => readFileSync(new URL(path, app), "utf8");

function harness(path, dependency, transport) {
  const records = new Map();
  const calls = [];
  const useAsyncData = (key, handler, options) => {
    if (records.has(key)) return records.get(key).state;
    const data = (options.deep === false ? shallowRef : ref)(options.default?.());
    const status = ref("idle");
    const error = ref(null);
    const record = { options, pending: null };
    const execute = async () => {
      status.value = "pending";
      error.value = null;
      try {
        data.value = await handler({}, { signal: new AbortController().signal });
        status.value = "success";
      } catch (cause) {
        error.value = cause;
        status.value = "error";
      }
    };
    const refresh = () => (record.pending = execute());
    record.state = { data, status, error, refresh };
    records.set(key, record);
    record.pending = execute();
    return record.state;
  };
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(read(path), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      module,
      exports: module.exports,
      require: name => name === dependency ? transport(calls) : {},
      useAsyncData,
      useRuntimeConfig: () => ({ public: { apiBase: "https://api.test" } }),
    },
  );
  return { exported: module.exports, records, calls };
}

test("simultaneous Country catalog consumers share one canonical request and can retry", async () => {
  let fail = true;
  const h = harness(
    "composables/useCountryCatalog.ts",
    "~/services/api/countries",
    calls => ({
      getCountries: async (baseURL, signal) => {
        calls.push({ baseURL, signal });
        if (fail) throw new Error("offline");
        return [{ id: "fr", name: "France" }];
      },
    }),
  );

  const first = h.exported.useCountryCatalog();
  const second = h.exported.useCountryCatalog();
  await h.records.get("public-country-catalog").pending;
  assert.equal(first, second);
  assert.equal(h.calls.length, 1);
  assert.equal(first.status.value, "error");

  fail = false;
  await second.refresh();
  assert.equal(h.calls.length, 2);
  assert.equal(first.status.value, "success");
  assert.equal(first.data.value[0].name, "France");
  assert.equal(h.records.get("public-country-catalog").options.server, false);
  assert.equal(h.records.get("public-country-catalog").options.deep, false);
});

test("simultaneous maps share one immutable world geometry request and can retry", async () => {
  let fail = true;
  const world = { type: "FeatureCollection", features: [] };
  const h = harness(
    "composables/useWorldGeometry.ts",
    "~/services/api/geography",
    calls => ({
      getWorldGeometry: async signal => {
        calls.push({ signal });
        if (fail) throw new Error("offline");
        return world;
      },
    }),
  );

  const first = h.exported.useWorldGeometry();
  const second = h.exported.useWorldGeometry();
  await h.records.get("public-world-geometry").pending;
  assert.equal(first, second);
  assert.equal(h.calls.length, 1);
  assert.equal(first.status.value, "error");

  fail = false;
  await first.refresh();
  assert.equal(h.calls.length, 2);
  assert.equal(first.data.value, world);
  assert.equal(h.records.get("public-world-geometry").options.server, false);
  assert.equal(h.records.get("public-world-geometry").options.deep, false);
});

test("all equivalent consumers use the shared public composables", () => {
  for (const path of [
    "pages/index.vue",
    "pages/map/index.vue",
    "pages/countries/[countrySlug].vue",
    "components/profile/ResidenceEditor.vue",
    "components/profile/TravelComparison.vue",
  ]) {
    assert.match(read(path), /useCountryCatalog\(\)/, path);
  }
  for (const path of [
    "components/WorldMap.vue",
    "components/CountryAtlas.vue",
    "components/community/CommunityExplorer.vue",
  ]) {
    assert.match(read(path), /useWorldGeometry\(\)/, path);
  }
  const consumers = [
    "pages/index.vue",
    "pages/map/index.vue",
    "pages/countries/[countrySlug].vue",
    "components/profile/ResidenceEditor.vue",
    "components/profile/TravelComparison.vue",
    "components/WorldMap.vue",
    "components/CountryAtlas.vue",
    "components/community/CommunityExplorer.vue",
  ].map(read).join("\n");
  assert.doesNotMatch(consumers, /getCountries\(|getWorldGeometry\(/);
});
