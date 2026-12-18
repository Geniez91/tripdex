import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { computed, readonly, ref } from "vue";

const source = readFileSync(
  new URL("../../app/composables/useTravelFactsInvalidation.ts", import.meta.url),
  "utf8",
);

test("one confirmed factual mutation invalidates every shared owner projection once", () => {
  const counters = { trips: 0, progression: 0, achievements: 0 };
  const states = new Map();
  const scope = ref({ version: 3 });
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      module,
      exports: module.exports,
      computed,
      readonly,
      useState: (key, init) => {
        if (!states.has(key)) states.set(key, ref(init()));
        return states.get(key);
      },
      usePrivateSession: () => ({ scope }),
      useTrips: () => ({ invalidate: () => counters.trips++ }),
      useProgression: () => ({ invalidate: () => counters.progression++ }),
      useAchievements: () => ({ invalidate: () => counters.achievements++ }),
    },
  );

  const first = module.exports.useTravelFactsInvalidation();
  const second = module.exports.useTravelFactsInvalidation();
  assert.equal(first.cacheKey.value, "3:0");

  first.invalidate();

  assert.deepEqual(counters, { trips: 1, progression: 1, achievements: 1 });
  assert.equal(first.cacheKey.value, "3:1");
  assert.equal(second.cacheKey.value, "3:1");

  scope.value = { version: 4 };
  assert.equal(first.cacheKey.value, "4:1");
});

test("Atlas, Passport, Dex and Country eligibility keys include the factual revision", () => {
  const read = (path) =>
    readFileSync(new URL("../../app/" + path, import.meta.url), "utf8");

  assert.match(read("composables/useAtlasVisitedCountries.ts"), /travelFacts\.cacheKey\.value/);
  assert.match(read("pages/map/dex.vue"), /travelFacts\.cacheKey\.value/);
  assert.match(read("components/CountryAtlasExperience.vue"), /travelFacts\.cacheKey\.value/);
});
