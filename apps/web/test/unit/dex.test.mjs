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

async function render(status, collection) {
  const module = { exports: {} };
  vm.runInNewContext(js, {
    module, exports: module.exports, require: (id) => id === "vue" ? Vue : {},
    computed: Vue.computed, useAuth: () => ({ profile: Vue.ref({ id: "owner" }) }),
    useTripdexApi: () => ({}),
    useAsyncData: () => ({ data: Vue.ref(collection), status: Vue.ref(status), refresh() {} }),
  });
  const app = Vue.createSSRApp(module.exports.default);
  app.component("VIcon", { render: () => null });
  app.component("VBtn", { render() { return Vue.h("button", this.$slots.default()); } });
  return renderToString(app);
}

test("Dex shows ordered parks and factual progress and has a private navigation entry", async () => {
  const html = await render("success", {
    name: "Universal Theme Parks", inclusionRule: "Parcs ouverts au public",
    visitedCount: 1, totalCount: 2, completed: false,
    members: [
      { placeId: "a", name: "Universal Studios Florida", country: "États-Unis", visited: true },
      { placeId: "b", name: "Universal Epic Universe", country: "États-Unis", visited: false },
    ],
  });
  assert.match(html, /Universal Theme Parks/);
  assert.match(html, /Parcs ouverts au public/);
  assert.match(html, /1 \/ 2/);
  assert.match(html, /Universal Studios Florida.*Visité.*Universal Epic Universe.*Non visité/s);
  assert.match(read("utils/navigation.ts"), /id: "dex".*to: "\/dex"/);
  assert.match(read("middleware/auth.global.ts"), /privatePrefixes.*"\/dex"/);
});

test("Dex distinguishes loading, error and empty data", async () => {
  assert.match(await render("pending", null), /role="status".*Chargement/);
  assert.match(await render("error", null), /role="alert".*Réessayer/);
  assert.match(await render("success", null), /Aucune collection disponible/);
});
