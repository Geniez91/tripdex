import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as Vue from "vue";
import { compileScript, parse } from "@vue/compiler-sfc";

const appRoot = new URL("../../app/", import.meta.url);

function loadExploration(discoverPlaces) {
  const source = readFileSync(new URL("components/CityPlaceExploration.vue", appRoot), "utf8");
  const { descriptor, errors } = parse(source);
  assert.deepEqual(errors, []);
  const compiled = compileScript(descriptor, { id: "city-place-exploration", inlineTemplate: true });
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(compiled.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    module,
    exports: module.exports,
    ...Vue,
    require: name => name === "vue" ? Vue : name === "~/services/api/places" ? { discoverPlaces } : {},
    useTripdexApi: () => ({}),
    AbortController,
  });
  return module.exports.default;
}

function mount(component) {
  const node = tag => ({ tag, props: {}, style: {}, children: [], parent: null, text: "" });
  const renderer = Vue.createRenderer({
    createElement: node,
    createText: text => ({ ...node("#text"), text }),
    createComment: text => ({ ...node("#comment"), text }),
    insert(element, parent, anchor) {
      if (element.parent) element.parent.children = element.parent.children.filter(child => child !== element);
      element.parent = parent;
      const index = anchor ? parent.children.indexOf(anchor) : -1;
      if (index < 0) parent.children.push(element);
      else parent.children.splice(index, 0, element);
    },
    remove(element) {
      if (element.parent) element.parent.children = element.parent.children.filter(child => child !== element);
    },
    setText(element, value) { element.text = value; },
    setElementText(element, value) { element.text = value; element.children = []; },
    patchProp(element, key, _previous, value) { element.props[key] = value; },
    parentNode: element => element.parent,
    nextSibling: element => {
      const siblings = element.parent?.children ?? [];
      return siblings[siblings.indexOf(element) + 1] ?? null;
    },
  });
  const root = node("root");
  const city = Vue.ref(null);
  const app = renderer.createApp({ render: () => Vue.h(component, { city: city.value }) });
  for (const name of ["VRow", "VCol", "VIcon"]) {
    app.component(name, { setup: (_, { slots }) => () => Vue.h("div", slots.default?.()) });
  }
  app.mount(root);
  const all = () => {
    const result = [];
    const visit = current => { result.push(current); current.children.forEach(visit); };
    visit(root);
    return result;
  };
  const text = () => all().map(item => item.text).join(" ");
  return { app, city, all, text };
}

test("selected canonical city discovers and renders compact read-only Place cards", async () => {
  const requests = [];
  const exploration = mount(loadExploration(async (_api, countryId, cityId, signal) => {
    requests.push({ countryId, cityId, signal });
    return {
      groups: {
        "sights-landmarks": [
          { provider: "geoapify", externalId: "eiffel", name: "Tour Eiffel", address: null,
            description: "Monument de Paris.", image: { thumbnailUrl: "https://example.test/eiffel.jpg", attributionUrl: "https://commons.wikimedia.org/wiki/File:Eiffel.jpg", attributionText: "Wikimedia Commons" } },
          { provider: "geoapify", externalId: "arch", name: "Arc de triomphe", address: null },
        ],
        "culture-museums": [], "nature-parks": [], "heritage": [],
      },
      unavailableGroups: [],
    };
  }));
  try {
    assert.equal(requests.length, 0);
    exploration.city.value = { id: "paris", countryId: "france", name: "Paris" };
    await Vue.nextTick();
    await new Promise(resolve => setTimeout(resolve, 0));
    await Vue.nextTick();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].countryId, "france");
    assert.equal(requests[0].cityId, "paris");
    assert.match(exploration.text(), /Paris.*Sites & monuments.*Tour Eiffel.*Monument de Paris/s);
    assert.match(exploration.text(), /Tour Eiffel.*Arc de triomphe/s);
    const media = exploration.all().filter(item => item.props.class === "city-place-image");
    assert.equal(media.length, 2);
    assert.ok(media.every(item => item.props.cols === "12" && item.props.sm === "5"));
    const copy = exploration.all().filter(item => item.props.class?.split(" ").includes("city-place-copy"));
    assert.deepEqual(copy.map(item => item.children.find(child => child.tag === "strong")?.text), ["Tour Eiffel", "Arc de triomphe"]);
    assert.ok(copy.every(item => item.props.cols === "12" && item.props.sm === "7"));
    assert.equal(exploration.all().filter(item => item.tag === "img").length, 1);
    assert.equal(exploration.all().filter(item => item.props.class === "city-place-placeholder").length, 1);
    assert.match(exploration.text(), /Wikimedia Commons/);
    assert.ok(exploration.all().some(item => item.tag === "a" && item.props.href === "https://commons.wikimedia.org/wiki/File:Eiffel.jpg"));
    exploration.all().find(item => item.tag === "img").props.onError();
    await Vue.nextTick();
    const fallbacks = exploration.all().filter(item => item.props.class === "city-place-placeholder");
    assert.equal(fallbacks.length, 2);
    assert.ok(fallbacks.every(item => item.props["aria-hidden"] === "true" && media.includes(item.parent)));
    assert.match(exploration.text(), /Tour Eiffel.*Monument de Paris.*Arc de triomphe/s);
    assert.doesNotMatch(exploration.text(), /Wikimedia Commons/);
  } finally { exploration.app.unmount(); }
});

test("changing city clears stale Place content and aborts its request", async () => {
  const requests = [];
  const exploration = mount(loadExploration((_api, countryId, cityId, signal) => new Promise(resolve => {
    requests.push({ countryId, cityId, signal, resolve });
  })));
  try {
    exploration.city.value = { id: "paris", countryId: "france", name: "Paris" };
    await Vue.nextTick();
    exploration.city.value = { id: "lyon", countryId: "france", name: "Lyon" };
    await Vue.nextTick();
    assert.equal(requests[0].signal.aborted, true);
    assert.equal(requests[1].cityId, "lyon");
    requests[0].resolve({ groups: { "sights-landmarks": [{ provider: "geoapify", externalId: "stale", name: "Lieu périmé", address: null }] }, unavailableGroups: [] });
    await Vue.nextTick();
    assert.doesNotMatch(exploration.text(), /Lieu périmé/);
    requests[1].resolve({ groups: { "sights-landmarks": [{ provider: "geoapify", externalId: "new", name: "Lieu lyonnais", address: null }] }, unavailableGroups: [] });
    await new Promise(resolve => setTimeout(resolve, 0));
    await Vue.nextTick();
    assert.match(exploration.text(), /Lyon.*Lieu lyonnais/s);
  } finally { exploration.app.unmount(); }
});
