import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { compileScript, parse } from "@vue/compiler-sfc";
import { renderToString } from "@vue/server-renderer";
import * as Vue from "vue";
import ts from "typescript";

const read = (file) => readFileSync(new URL("../../app/" + file, import.meta.url), "utf8");

function harness() {
  const module = { exports: {} };
  const scope = Vue.ref({ userId: "owner", version: 1 });
  const calls = [];
  let resolve;
  let reject;
  const api = {
    get: (path, options) => {
      if (!options) return Promise.resolve({ countries: [], cities: [], places: [] });
      calls.push({ path, method: options.method, body: { ...options.body } });
      return new Promise((yes, no) => { resolve = yes; reject = no; });
    },
  };
  const client = { exports: {} };
  const tsOptions = { compilerOptions: { module: ts.ModuleKind.CommonJS } };
  vm.runInNewContext(ts.transpileModule(read("services/api/preferences.ts"), tsOptions).outputText,
    { module: client, exports: client.exports });
  vm.runInNewContext(ts.transpileModule(read("composables/usePreferences.ts"), tsOptions).outputText, {
    module, exports: module.exports, computed: Vue.computed,
    useTripdexApi: () => api, usePrivateSession: () => ({ scope }),
    useState: (_, init) => Vue.ref(init()),
    require: (id) => id.endsWith("/errors") ? { statusCodeFrom: error => error.statusCode } : client.exports,
  });
  return { preferences: module.exports.usePreferences(), scope, calls,
    succeed: value => resolve(value), fail: value => reject(value) };
}

test("preference writes are partial, confirmed, pair-serialized and session scoped", async () => {
  const { preferences, scope, calls, succeed, fail } = harness();
  await preferences.load();
  assert.equal(preferences.flags("places", "park").favorite, false);
  const saving = preferences.set("places", "park", "wantToGo", true);
  assert.equal(preferences.pending("places", "park"), true);
  assert.equal(await preferences.set("places", "park", "favorite", true), "ignored");
  assert.deepEqual(calls, [{ path: "/me/preferences/places/park", method: "PATCH", body: { wantToGo: true } }]);
  succeed({ favorite: true, wantToGo: true });
  assert.equal(await saving, "saved");
  assert.equal(preferences.flags("places", "park").favorite, true);
  assert.equal(preferences.flags("places", "park").wantToGo, true);

  const rejected = preferences.set("places", "park", "favorite", false);
  fail({ statusCode: 422 });
  assert.equal(await rejected, "visit-required");
  assert.equal(preferences.flags("places", "park").favorite, true);
  const stale = preferences.set("places", "park", "wantToGo", false);
  scope.value = { userId: "other", version: 2 };
  succeed({ favorite: true, wantToGo: false });
  assert.equal(await stale, "ignored");
  assert.equal(preferences.flags("places", "park").favorite, false);
});

async function renderActions(kind, eligibility, flags) {
  const descriptor = parse(read("components/tripdex/PreferenceActions.vue")).descriptor;
  const script = compileScript(descriptor, { id: "preference-actions", inlineTemplate: true });
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(script.content.replaceAll("import.meta.client", "false"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    ...Vue, module, exports: module.exports, require: () => Vue,
    useAuth: () => ({ status: Vue.ref("authenticated") }),
    usePreferences: () => ({ flags: () => flags, pending: () => false, status: Vue.ref("success") }),
  });
  const app = Vue.createSSRApp(module.exports.default, { kind, entityId: "target", eligibility });
  app.component("VBtn", { props: ["disabled"], render() { return Vue.h("button", { disabled: this.disabled }, this.$slots.default()); } });
  return renderToString(app);
}

test("canonical controls explain missing visits and preserve historical Favorite removal", async () => {
  const none = { favorite: false, wantToGo: false };
  const unvisited = await renderActions("countries", "unvisited", none);
  assert.match(unvisited, /<button disabled[^>]* aria-pressed="false"[^>]*>Favori/);
  assert.match(unvisited, /Disponible après une visite enregistrée/);
  assert.match(unvisited, /<button(?! disabled)[^>]* aria-pressed="false"[^>]*>À faire/);
  const historical = await renderActions("places", "unvisited", { favorite: true, wantToGo: true });
  assert.match(historical, /<button(?! disabled)[^>]* aria-pressed="true"[^>]*>Favori/);
  assert.match(historical, /<button(?! disabled)[^>]* aria-pressed="true"[^>]*>À faire/);
  const city = await renderActions("cities", "visited", none);
  assert.match(city, /<button(?! disabled)[^>]* aria-pressed="false"[^>]*>Favori/);
  assert.doesNotMatch(city, /À faire/);
  assert.match(await renderActions("places", "verify-on-save", none), /<button(?! disabled)[^>]* aria-pressed="false"[^>]*>Favori/);
  assert.doesNotMatch(read("components/CityPlaceExploration.vue"), /PreferenceActions/);
  assert.doesNotMatch(read("components/trips/AddTripPlaceDialog.vue"), /PreferenceActions/);
});
