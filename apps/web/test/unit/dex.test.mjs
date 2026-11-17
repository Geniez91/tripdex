import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { parse, compileScript } from "@vue/compiler-sfc";
import { renderToString } from "@vue/server-renderer";
import * as Vue from "vue";
import ts from "typescript";

const read = (path) => readFileSync(new URL("../../app/" + path, import.meta.url), "utf8");
const descriptor = parse(read("pages/dex.vue")).descriptor;
const script = compileScript(descriptor, { id: "dex", inlineTemplate: true });
const js = ts.transpileModule(script.content, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;

async function render(status, collection, images = {}, failedIds = [], response = null) {
  const module = { exports: {} };
  let readCollection;
  vm.runInNewContext(js.replaceAll("import.meta.client", "false"), {
    module, exports: module.exports, require: (id) => id === "vue" ? Vue : id.endsWith("CountryFlag.vue") ? {
      __esModule: true, default: { props: ["iso2", "name"], render() { return Vue.h("span", { "data-flag": this.iso2 }, this.name); } },
    } : { getDex: async () => response },
    shallowRef: () => Vue.shallowRef(images), ref: () => Vue.ref(new Set(failedIds)), watch() {},
    computed: Vue.computed, useAuth: () => ({ profile: Vue.ref({ id: "owner" }) }),
    useTripdexApi: () => ({}),
    useAsyncData: (_, load) => {
      readCollection = load;
      return { data: Vue.ref(collection), status: Vue.ref(status), refresh() {} };
    },
  });
  const app = Vue.createSSRApp(module.exports.default);
  for (const component of ["VRow", "VCol"]) {
    app.component(component, { props: ["tag"], render() { return Vue.h(this.tag || "div", this.$slots.default()); } });
  }
  app.component("TripdexPreferenceActions", { render: () => null });
  app.component("VIcon", { props: ["icon"], render() { return Vue.h("i", { "data-icon": this.icon }); } });
  app.component("VBtn", { render() { return Vue.h("button", this.$slots.default()); } });
  const html = await renderToString(app);
  return response ? (await readCollection()).collection : html;
}

test("Dex shows ordered parks and factual progress and has a private navigation entry", async () => {
  const catalog = JSON.parse(readFileSync(new URL("../../../api/src/prisma/data/universal-parks.json", import.meta.url), "utf8"));
  const collection = {
    name: "Universal Theme Parks", inclusionRule: "Parcs ouverts au public",
    visitedCount: 3, totalCount: 9, completed: false,
    members: catalog.members.map((park, index) => ({
      placeId: String(index), name: park.name, country: park.iso2, countryIso2: park.iso2, city: null, visited: index < 3,
    })),
  };
  const image = { thumbnailUrl: "https://example.test/photo.jpg", attributionUrl: "https://example.test/credit", attributionText: "Auteur · CC BY" };
  const html = await render("success", collection, { 0: image, 1: image }, ["1"]);
  assert.match(html, /Universal Theme Parks/);
  assert.match(html, /Parcs ouverts au public/);
  assert.match(html, /3 \/ 9/);
  assert.match(html, /Sélectionnée/);
  const cards = [...html.matchAll(/<li\b.*?<\/li>/gs)].map(([card]) => card);
  assert.equal(cards.length, 9);
  for (const [index, card] of cards.entries()) {
    assert.ok(card.includes(collection.members[index].name));
    assert.ok(card.includes('data-flag="' + collection.members[index].countryIso2 + '"'));
    assert.match(card, index < 3 ? /> Visité/ : />Non visité/);
  }
  assert.match(cards[0], /photo\.jpg.*Auteur · CC BY/s);
  assert.doesNotMatch(cards[1], /photo\.jpg/);
  assert.match(cards[1], /mdi-image-outline/);
  assert.match(cards[8], /mdi-image-outline/);
  assert.match(read("utils/navigation.ts"), /id: "dex".*to: "\/dex"/);
  assert.match(read("middleware/auth.global.ts"), /privatePrefixes.*"\/dex"/);
});

test("Dex distinguishes loading, error and empty data", async () => {
  assert.match(await render("pending", null), /role="status".*Chargement/);
  assert.match(await render("error", null), /role="alert".*Réessayer/);
  assert.match(await render("success", null), /Aucune collection disponible/);
});

test("Dex keeps Universal visible as the compatibility default even when Disney comes first", async () => {
  const universal = { slug: "universal-theme-parks", name: "Universal Theme Parks" };
  const response = { collections: [{ slug: "disney-parks", name: "Disney Parks" }, universal] };
  assert.equal(await render("pending", null, {}, [], response), universal);
});
