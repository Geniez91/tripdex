import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { parse, compileScript } from "@vue/compiler-sfc";
import * as Vue from "vue";
import ts from "typescript";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const source = read("../../app/pages/map/dex.vue");
const script = compileScript(parse(source).descriptor, { id: "dex", inlineTemplate: true });
const js = ts.transpileModule(script.content.replaceAll("import.meta.client", "true"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(filename, visitedCount) {
  const catalog = JSON.parse(read("../../../api/src/prisma/data/" + filename + ".json"));
  return {
    ...catalog, visitedCount, totalCount: catalog.members.length, completed: false,
    members: catalog.members.map((park, index) => ({
      placeId: String(index), name: park.name, country: park.iso2, countryIso2: park.iso2, city: null,
      visited: index < visitedCount,
    })),
  };
}

function mount(collections, status = "success") {
  const module = { exports: {} };
  const requests = [];
  const states = Vue.ref(collections);
  const scope = Vue.ref({ version: 1 });
  vm.runInNewContext(js, {
    ...Vue, module, exports: module.exports,
    require: id => id === "vue" ? Vue : id.endsWith("CountryFlag.vue")
      ? { __esModule: true, default: { props: ["iso2", "name"], render() { return Vue.h("i", { "data-flag": this.iso2 }); } } }
      : { getDexPhotos: (_, slug) => new Promise((resolve, reject) => requests.push({ slug, resolve, reject })) },
    useAuth: () => ({ profile: Vue.ref({ id: "owner" }) }),
    usePrivateSession: () => ({ scope }),
    useTravelFactsInvalidation: () => ({ cacheKey: Vue.ref("1:0") }),
    useTripdexApi: () => ({}),
    useAsyncData: () => ({
      data: Vue.computed(() => ({ requestKey: "private-dex:1:owner:1:0", collections: states.value })),
      status: Vue.ref(status), refresh() {},
    }),
  });
  const node = (tag, text = "") => ({ tag, text, children: [], attrs: {}, parent: null });
  const renderer = Vue.createRenderer({
    createElement: tag => node(tag), createText: text => node("#text", text),
    createComment: text => node("#comment", text),
    setText(el, text) { el.text = text; },
    setElementText(el, text) { el.text = text; el.children = []; },
    insert(el, parent, anchor) {
      if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1);
      el.parent = parent;
      const index = anchor ? parent.children.indexOf(anchor) : -1;
      if (index < 0) parent.children.push(el); else parent.children.splice(index, 0, el);
    },
    remove(el) {
      if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1);
      el.parent = null;
    },
    parentNode: el => el.parent,
    nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
    patchProp(el, key, _, value) { el.attrs[key] = value; },
  });
  const app = renderer.createApp(module.exports.default);
  for (const component of ["VRow", "VCol", "VBtn"]) {
    app.component(component, { props: ["tag"], render() { return Vue.h(this.tag || "div", this.$slots.default?.()); } });
  }
  app.component("VIcon", { render: () => Vue.h("i") });
  app.component("ClientOnly", { render() { return this.$slots.default?.(); } });
  app.component("TripdexPreferenceActions", { render: () => Vue.h("preference-action") });
  app.component("TripdexPersonalCollections", { render: () => null });
  const root = node("root");
  app.mount(root);
  const find = (tag, el = root) => el.children.flatMap(child => [
    ...(child.tag === tag ? [child] : []), ...find(tag, child),
  ]);
  const text = (el = root) => el.tag === "#comment" ? "" : el.text + el.children.map(text).join("");
  return { find, text, requests, scope, unmount: () => app.unmount(),
    choose: async index => { find("button")[index].attrs.onClick(); await Vue.nextTick(); } };
}

const image = name => ({ thumbnailUrl: "https://example.test/" + name + ".jpg",
  attributionUrl: "https://example.test/source", attributionText: "Auteur · CC BY" });
const flush = async () => { await Promise.resolve(); await Vue.nextTick(); };

test("Dex selects Universal, switches to Disney and isolates progressive images even for a shared Place ID", async () => {
  const universal = fixture("universal-parks", 3);
  const disney = fixture("disney-parks", 0);
  const view = mount([disney, universal]);
  try {
    assert.deepEqual(view.find("button").map(item => item.attrs["aria-pressed"]), [false, true]);
    assert.match(view.text(view.find("button")[0]), /Disney Parks.*0 \/ 12/);
    assert.match(view.text(view.find("button")[1]), /Universal.*3 \/ 9/);
    assert.equal(view.find("li").length, 9);
    assert.deepEqual(view.requests.map(req => req.slug), ["universal-theme-parks"]);
    assert.equal(view.find("preference-action")[0].attrs["entity-id"], universal.members[0].placeId);
    assert.equal(view.find("preference-action")[0].attrs.eligibility, "visited");
    await view.choose(0);
    assert.deepEqual(view.find("button").map(item => item.attrs["aria-pressed"]), [true, false]);
    assert.equal(view.find("li").length, 12);
    assert.match(view.text(view.find("li")[0]), /Disneyland Park \(Anaheim\).*Non visité/);
    assert.doesNotMatch(view.text(view.find("li")[0]), /Orlando|Anaheim ·/);
    assert.equal(view.find("preference-action")[0].attrs.eligibility, "unvisited");
    assert.deepEqual(view.requests.map(req => req.slug), ["universal-theme-parks", "disney-parks"]);
    view.requests[0].resolve({ 0: image("universal") });
    await flush();
    assert.equal(view.find("img").length, 0);
    view.requests[1].resolve({ 0: image("disney") });
    await flush();
    assert.match(view.find("img")[0].attrs.src, /disney\.jpg/);
    assert.equal(view.find("a")[0].attrs.href, image("disney").attributionUrl);
    await view.choose(1);
    assert.match(view.find("img")[0].attrs.src, /universal\.jpg/);
    await view.choose(0);
    assert.match(view.find("img")[0].attrs.src, /disney\.jpg/);
    assert.equal(view.requests.length, 2);
  } finally { view.unmount(); }
});

test("Dex falls back to the first collection and keeps facts and neutral imagery after photo failure", async () => {
  const view = mount([fixture("disney-parks", 0)]);
  try {
    assert.equal(view.find("button")[0].attrs["aria-pressed"], true);
    assert.equal(view.requests[0].slug, "disney-parks");
    view.requests[0].reject(new Error("Wikimedia unavailable"));
    await flush();
    assert.equal(view.find("li").length, 12);
    assert.match(view.text(), /0 \/ 12/);
    assert.equal(view.find("img").length, 0);
  } finally { view.unmount(); }
});

test("Dex distinguishes loading, error, no collections and no members", () => {
  for (const [collections, status, expected] of [
    [[], "pending", /Chargement du Dex/],
    [[], "error", /Impossible de charger le Dex/],
    [[], "success", /Aucune collection disponible/],
    [[{ ...fixture("disney-parks", 0), totalCount: 0, members: [] }], "success", /Aucun membre/],
  ]) {
    const view = mount(collections, status);
    try { assert.match(view.text(), expected); } finally { view.unmount(); }
  }
});

test("photo client requests only the selected collection slug", async () => {
  const module = { exports: {} };
  const client = ts.transpileModule(read("../../app/services/api/dex.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(client, { module, exports: module.exports });
  const get = async path => path;
  assert.equal(await module.exports.getDexPhotos({ get }, "disney-parks"), "/me/dex/photos?collection=disney-parks");
});
