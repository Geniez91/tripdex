import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { compileScript, parse } from "@vue/compiler-sfc";
import { renderToString } from "@vue/server-renderer";
import * as Vue from "vue";
import ts from "typescript";

const read = path => readFileSync(new URL("../../app/" + path, import.meta.url), "utf8");
function compile(file) {
const script = compileScript(parse(read(file)).descriptor, {
  id: "profile-preferences", inlineTemplate: true,
});
return ts.transpileModule(script.content.replaceAll("import.meta.client", "false"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
}

async function render(view, overrides = {}, category) {
  const entry = (entityId, name) => ({
    entityId, name, countryIso2: "US", countrySlug: "united-states", city: null,
    favorite: true, wantToGo: true,
  });
  const entries = {
    countries: [entry("country", "United States")],
    cities: [entry("city", "Orlando")],
    places: [entry("park", "Universal Studios Florida")],
    ...overrides,
  };
  const module = { exports: {} };
  vm.runInNewContext(compile("components/ListPreferenceDetail.vue"), {
    ...Vue, module, exports: module.exports,
    require: id => id === "vue" ? Vue : {
      __esModule: true, default: { props: ["iso2"], render() { return Vue.h("i", { "data-flag": this.iso2 }); } },
    },
    useRoute: () => ({ query: { category } }),
    useAuth: () => ({ status: Vue.ref("authenticated") }),
    usePreferences: () => ({
      entries: Vue.ref(entries), status: Vue.ref("success"), pending: () => false,
      flags: (kind, id) => entries[kind].find(row => row.entityId === id),
    }),
  });
  const app = Vue.createSSRApp(module.exports.default, { view });
  for (const name of ["VBtn", "VRow", "VCol", "NuxtLink", "VIcon"]) {
    app.component(name, { props: ["tag"], render() { return Vue.h(this.tag || "span", this.$slots.default?.()); } });
  }
  return renderToString(app);
}

test("À faire counts only countries and places, defaults to countries and excludes cities", async () => {
  const html = await render("want-to-go");
  assert.match(html, /Pays · 1/);
  assert.match(html, /Lieux · 1/);
  assert.match(html, /United States/);
  assert.doesNotMatch(html, /Villes|Orlando/);
  assert.match(await render("want-to-go", { countries: [] }), /Aucun pays à faire/);
});

test("Favoris groups all three entity kinds without inferring factual visits", async () => {
  const html = await render("favorites");
  for (const label of ["United States", "Orlando", "Universal Studios Florida"]) assert.ok(html.includes(label));
  assert.doesNotMatch(html, /Visité/);
  assert.doesNotMatch(await render("favorites", { cities: [] }), /Villes/);

});

test("À faire restores the Lieux category from the URL and defaults unknown categories", async () => {
  const places = await render("want-to-go", {}, "places");
  assert.match(places, /Universal Studios Florida/);
  assert.doesNotMatch(places, /United States|Orlando/);
  assert.match(await render("want-to-go", {}, "unknown"), /United States/);
});

test("the Profile routes select the same list implementation", () => {
  for (const view of ["favorites", "want-to-go"]) {
    assert.ok(read("pages/profile/" + view + ".vue").includes('view="' + view + '"'));
  }
});