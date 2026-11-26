import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { renderToString } from "vue/server-renderer";
import * as Vue from "vue";
import { compileScript, parse } from "@vue/compiler-sfc";

const appRoot = new URL("../../app/", import.meta.url);
const readApp = (path) => readFileSync(new URL(path, appRoot), "utf8");

function loadModule(path, dependencies = {}) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readApp(path), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      module,
      exports: module.exports,
      require: (name) => dependencies[name] ?? {},
      ...dependencies,
    },
  );
  return module.exports;
}

test("owner visited-city API service scopes and encodes countryId", async () => {
  let request;
  const api = {
    get: async (...args) => {
      request = args;
      return { countryId: "country/id", visitedCities: [] };
    },
  };
  const service = loadModule("services/api/city-exploration.ts");
  const controller = new AbortController();

  await service.getVisitedCities(api, "country/id", controller.signal);

  assert.equal(request[0], "/me/visited-cities?countryId=country%2Fid");
  assert.equal(request[1].signal, controller.signal);
});

test("Country Atlas merges only explicit owner visit facts into supported cities", () => {
  const atlas = loadModule("services/countryAtlasCities.ts");
  const cities = [
    {
      id: "city-visited",
      countryId: "country-a",
      name: "Visited",
      slug: "visited",
    },
    {
      id: "city-supported",
      countryId: "country-a",
      name: "Supported",
      slug: "supported",
    },
  ];

  const anonymous = atlas.mergeCountryAtlasCities(cities, null);
  const owner = atlas.mergeCountryAtlasCities(cities, [
    { cityId: "city-visited", visitCount: 2 },
  ]);

  assert.equal(anonymous[0].visitCount, undefined);
  assert.equal(anonymous[1].visitCount, undefined);
  assert.equal(owner[0].visitCount, 2);
  assert.equal(owner[1].visitCount, undefined);
});

test("Country Atlas keeps map-tier-bearing records on its cartographic data path", () => {
  const atlas = readApp("components/CountryAtlas.vue");
  const composable = readApp("composables/useCountryAtlasMapCities.ts");
  assert.match(atlas, /useCountryAtlasMapCities/);
  assert.match(atlas, /const mapCities = computed\(\(\) => atlasCities\.value\)/);
  assert.match(atlas, /:map-context="EGeographicMapContext\.CountryAtlas"/);
  assert.match(composable, /getCityMap\(/);
  assert.match(composable, /requestedCountryId/);
});

test("owner visit request keeps the latest country when an earlier response resolves late", async () => {
  const requests = [];
  const service = {
    getVisitedCities: (_api, countryId, signal) =>
      new Promise((resolve, reject) => {
        requests.push({ countryId, signal, resolve, reject });
      }),
  };
  const countryId = Vue.ref("country-a");
  const ownerId = Vue.ref("owner-a");
  const scope = Vue.effectScope();
  const state = scope.run(() => {
    const module = { exports: {} };
    vm.runInNewContext(
      ts.transpileModule(readApp("composables/useCountryAtlasOwnerVisits.ts"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
      {
        module,
        exports: module.exports,
        require: (name) =>
          name === "~/services/api/city-exploration" ? service : {},
        ref: Vue.ref,
        watch: Vue.watch,
        onBeforeUnmount: () => {},
        AbortController,
      },
    );
    return module.exports.useCountryAtlasOwnerVisits(
      countryId,
      ownerId,
      {},
    );
  });
  try {
    assert.equal(requests[0].countryId, "country-a");
    countryId.value = "country-b";
    await Vue.nextTick();
    assert.equal(requests[0].signal.aborted, true);
    assert.equal(requests[1].countryId, "country-b");
    requests[1].resolve({
      countryId: "country-b",
      visitedCities: [{ cityId: "city-b", visitCount: 1 }],
    });
    await Promise.resolve();
    await Vue.nextTick();
    requests[0].resolve({
      countryId: "country-a",
      visitedCities: [{ cityId: "city-a", visitCount: 1 }],
    });
    await Promise.resolve();
    await Vue.nextTick();
    assert.deepEqual(JSON.parse(JSON.stringify(state.visits.value)), [
      { cityId: "city-b", visitCount: 1 },
    ]);
    assert.equal(state.loading.value, false);

    ownerId.value = "owner-b";
    await Vue.nextTick();
    assert.equal(requests[1].signal.aborted, true);
    assert.equal(requests[2].countryId, "country-b");
    assert.equal(state.visits.value, null);

    ownerId.value = undefined;
    await Vue.nextTick();
    assert.equal(state.visits.value, null);
    assert.equal(state.loading.value, false);
  } finally {
    scope.stop();
  }
});

test("owner visit request reports a recoverable error without classifying cities", async () => {
  let rejectRequest;
  const countryId = Vue.ref("country-a");
  const ownerId = Vue.ref("owner-a");
  const scope = Vue.effectScope();
  const state = scope.run(() => {
    const module = { exports: {} };
    vm.runInNewContext(
      ts.transpileModule(readApp("composables/useCountryAtlasOwnerVisits.ts"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
      {
        module,
        exports: module.exports,
        require: (name) =>
          name === "~/services/api/city-exploration"
            ? {
                getVisitedCities: () =>
                  new Promise((_resolve, reject) => {
                    rejectRequest = reject;
                  }),
              }
            : {},
        ref: Vue.ref,
        watch: Vue.watch,
        onBeforeUnmount: () => {},
        AbortController,
      },
    );
    return module.exports.useCountryAtlasOwnerVisits(
      countryId,
      ownerId,
      {},
    );
  });
  try {
    rejectRequest(new Error("offline"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await Vue.nextTick();
    assert.equal(state.failed.value, true);
    assert.equal(state.visits.value, null);
  } finally {
    scope.stop();
  }
});
test("city coordinate projection returns finite points across hemispheres", async () => {
  const d3 = await import("d3-geo");
  const projection = loadModule("services/cityMapProjection.ts", {
    "d3-geo": d3,
  }).createWorldProjection({ width: 1000, height: 500 });
  const { projectCityCoordinates } = loadModule(
    "services/cityMapProjection.ts",
    { "d3-geo": d3 },
  );
  const cities = [
    projectCityCoordinates(projection, 2.3522, 48.8566),
    projectCityCoordinates(projection, 139.6917, 35.6895),
    projectCityCoordinates(projection, 151.2093, -33.8688),
  ];

  for (const point of cities) {
    assert.ok(point);
    assert.ok(Number.isFinite(point[0]) && Number.isFinite(point[1]));
  }
  assert.notDeepEqual(cities[0], cities[1]);
  assert.notDeepEqual(cities[1], cities[2]);
  assert.equal(projectCityCoordinates(projection, undefined, 48.8566), null);
});

test("Country Atlas selection is reconciled against the selected country city list", () => {
  const atlas = loadModule("services/countryAtlasCities.ts");
  const currentCities = [
    { id: "city-a", countryId: "country-a", name: "A", slug: "a" },
  ];

  assert.equal(
    atlas.reconcileCountryAtlasSelection("city-a", currentCities),
    "city-a",
  );
  assert.equal(atlas.reconcileCountryAtlasSelection("city-a", []), null);
  assert.equal(atlas.reconcileCountryAtlasSelection(null, currentCities), null);
});

test("visited city cards use only explicit TripCity facts and retain missing-name visits", () => {
  const atlas = loadModule("services/countryAtlasCities.ts");
  const cities = [
    { id: "city-new-york", name: "New York" },
    { id: "city-los-angeles", name: "Los Angeles" },
    { id: "city-san-francisco", name: "San Francisco" },
  ];
  const visits = [
    { cityId: "city-san-francisco", visitCount: 2, city: { id: "city-san-francisco", name: "San Francisco" }, image: { thumbnailUrl: "https://upload.wikimedia.org/sf.jpg", attributionUrl: "https://commons.wikimedia.org/wiki/File:SF.jpg", attributionText: "Author - CC BY-SA" } },
    { cityId: "city-new-york", visitCount: 1 },
    { cityId: "city-unavailable", visitCount: 1, city: { id: "city-unavailable", name: "Unavailable" } },
    { cityId: "city-no-name", visitCount: 1 },
  ];

  assert.deepEqual(
    JSON.parse(JSON.stringify(atlas.visitedCountryCityCards(visits, cities))),
    [
      { id: "city-new-york", name: "New York" },
      { id: "city-san-francisco", name: "San Francisco", image: visits[0].image },
      { id: "city-unavailable", name: "Unavailable" },
      { id: "city-no-name", name: null },
    ],
  );
  assert.deepEqual(Array.from(atlas.visitedCountryCityCards(null, cities)), []);
});

test("visited city card selects the existing Explorer city and scrolls to it", async () => {
  const source = readApp("components/CountryAtlas.vue");
  const { descriptor } = parse(source);
  const script = descriptor.scriptSetup.content.replace(/import[\s\S]*?from\s+["'][^"']+["'];/g, "");
  const module = { exports: {} };
  const catalogCities = Vue.ref([{ id: "city-new-york", name: "New York" }]);
  let scrolls = 0;
  const compiled = ts.transpileModule(`(async () => { ${script}\n return { openVisitedCity, selectedCityId, cityExplorer }; })()`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const state = await vm.runInNewContext(compiled, {
    ...Vue,
    module,
    exports: module.exports,
    defineAsyncComponent: () => ({}),
    defineProps: () => ({ country: { id: "country-us" } }),
    useRuntimeConfig: () => ({ public: { apiBase: "" } }),
    useTripdexApi: () => ({}),
    useAuth: () => ({ status: Vue.ref("authenticated"), profile: Vue.ref(undefined) }),
    useCountryAtlasMapCities: () => ({ cities: Vue.ref([]), failed: Vue.ref(false) }),
    useCountryCities: () => ({ cities: catalogCities, loading: Vue.ref(false), failed: Vue.ref(false), reload: () => {} }),
    useLazyAsyncData: () => ({ data: Vue.ref(null), error: Vue.ref(null), refresh: () => {} }),
    useCountryAtlasOwnerVisits: () => ({ visits: Vue.ref([]), loading: Vue.ref(false), failed: Vue.ref(false), reload: () => {} }),
    mergeCountryAtlasCities: () => [],
    reconcileCountryAtlasSelection: (cityId) => cityId,
    visitedCountryCityCards: () => [],
    getWorldGeometry: () => ({}),
  });
  state.cityExplorer.value = { scrollIntoView: () => { scrolls++; } };

  await state.openVisitedCity("city-new-york");
  assert.equal(state.selectedCityId.value, "city-new-york");
  assert.equal(scrolls, 1);
  await state.openVisitedCity("city-not-in-country");
  assert.equal(state.selectedCityId.value, "city-new-york");
  assert.equal(scrolls, 1);
});

test("Country Atlas components compile with full-width MapLibre composition", () => {
  for (const path of [
    "components/CountryAtlas.vue",
    "components/CityPlaceExploration.vue",
    "components/CountryAtlasCityMarkers.vue",
    "components/community/CommunityCountryPanelContent.vue",
    "components/community/CommunityExplorer.vue",
    "components/maps/MapLibreGeographicMap.vue",
    "components/CountryAtlasExperience.vue",
    "components/WorldMap.vue",
    "pages/countries/[countrySlug].vue",
  ]) {
    const source = readApp(path);
    const { descriptor, errors } = parse(source);
    assert.deepEqual(errors, []);
    assert.doesNotThrow(() =>
      compileScript(descriptor, { id: path, inlineTemplate: true }),
    );
  }

  const atlas = readApp("components/CountryAtlas.vue");
  const markers = readApp("components/CountryAtlasCityMarkers.vue");
  assert.match(atlas, /useCountryCities/);
  assert.match(atlas, /<VAutocomplete/);
  assert.match(atlas, /:items="catalogCities"/);
  assert.match(atlas, /<CityPlaceExploration :city="selectedCity"/);
  assert.match(atlas, /Explorer les villes/);
  assert.doesNotMatch(atlas, /Villes prises en charge|country-atlas-list|v-for="city in atlasCities"/);
  assert.match(atlas, /MapLibreGeographicMap/);
  assert.match(atlas, /country-atlas/);
  assert.match(atlas, /@select-city="selectCity\(\$event\.id\)"/);
  assert.doesNotMatch(atlas, /<WorldMap|CountryAtlasCityMarkers/);
  assert.match(atlas, /Mon exploration/);
  assert.match(atlas, /ownerVisits\.length === 1 \? "ville visitée" : "villes visitées"/);
  assert.match(atlas, /v-for="city in visitedCityCards"/);
  assert.match(atlas, /mdi-check/);
  assert.match(atlas, /v-if="city\.image && !failedCityImages\[city\.id\]"/);
  assert.match(atlas, /:src="city\.image\.thumbnailUrl"/);
  assert.match(atlas, /@error="markCityImageFailed\(city\.id\)"/);
  assert.match(atlas, /<VIcon v-else icon="mdi-city-variant-outline"/);
  assert.match(atlas, /object-fit: cover/);
  assert.match(atlas, /:href="city\.image\.attributionUrl"/);
  assert.match(atlas, /\{\{ city\.image\.attributionText \}\}/);
  assert.match(atlas, /\.visited-city-check[^}]+top: 8px/);
  assert.match(atlas, /city\.name \?\? "Ville visitée"/);
  assert.match(atlas, /@click="openVisitedCity\(city\.id\)"/);
  const card = atlas.match(/<VCol v-for="city in visitedCityCards"[^>]*>[\s\S]*?<\/VCol>/)?.[0];
  assert.ok(card);
  assert.match(atlas, /<VRow tag="ul"/);
  assert.match(card, /tag="li" cols="12" sm="6" lg="4"/);
  assert.match(card, /class="visited-city-status">Visitée</);
  assert.match(card, /<button\b[^>]*@click="openVisitedCity\(city\.id\)"[\s\S]*?<\/button>\s*<a\b[^>]*target="_blank"/);
  assert.equal(card.match(/@click=/g)?.length, 1);
  assert.match(atlas, /Aucune ville explicitement visitée/);
  assert.doesNotMatch(atlas, /villes visitées sur|ville visitée sur/i);
  assert.match(atlas, /clamp\(400px, 48vh, 480px\)/);
  assert.match(atlas, /clamp\(300px, 40svh, 360px\)/);
  const experience = readApp("components/CountryAtlasExperience.vue");
  const panelContent = readApp("components/community/CommunityCountryPanelContent.vue");
  const countryRoute = readApp("pages/countries/[countrySlug].vue");
  assert.match(experience, /CommunityCountryPanelContent/);
  assert.match(experience, /import CountryAtlas from/);
  assert.match(experience, /How are these data calculated\?/);
  assert.doesNotMatch(experience, /COUNTRY ATLAS/);
  assert.match(panelContent, /v-if="!page"/);
  assert.match(countryRoute, /NuxtLink to="\/"/);
  assert.match(countryRoute, /CountryAtlasExperience v-if="country"/);
  assert.match(countryRoute, /showError\(createError/);
  assert.doesNotMatch(countryRoute, /throw createError|country!/);
  assert.match(markers, /Ville prise en charge/);
  assert.ok(markers.includes("Ville visit\\u00e9e"));
  assert.doesNotMatch(`${atlas}\n${markers}`, /completion|remaining|X\/Y/i);
});

test("World Explorer keeps distinct globe and Country Atlas camera semantics", () => {
  const explorer = readApp("pages/index.vue");
  const community = readApp("components/community/CommunityExplorer.vue");
  const map = readApp("components/maps/MapLibreGeographicMap.vue");

  assert.match(explorer, /v-model:selected-country-iso3="selectedCountryIso3"/);
  assert.doesNotMatch(explorer, /CountryAtlasExperience/);
  assert.doesNotMatch(explorer, /SupportedCitiesBrowser/);
  assert.doesNotMatch(community, /country-focus/);
  assert.match(community, /<NuxtLink v-if="selectedWorldCountry"[^>]*selectedWorldCountry\.slug/);
  assert.doesNotMatch(community, /CommunityCountryPanel|panelIso3|countryDetails/);
  assert.match(map, /MAPLIBRE_WORLD_CIRCUMFERENCE = 512/);
  assert.match(map, /WORLD_GLOBE_OCCUPANCY = \.82/);
  assert.match(map, /zoom: worldInitialZoom\(\)/);
  assert.match(map, /props\.mapContext === EGeographicMapContext\.WorldExplorer/);
  assert.match(map, /focusWorldCountry\(countryId\)/);
  assert.match(map, /zoom: map\.getZoom\(\)/);
  assert.match(map, /watch\(\(\) => props\.world, \(world\) => setSourceData/);
  assert.match(map, /maxZoom: countryFitMaxZoom\(\)/);
  assert.match(map, /return isCountryAtlas\(\) \? 8 : 5\.5/);
  assert.match(map, /\.country-atlas-map \{ height: clamp\(400px, 48vh, 480px\); min-height: 400px; \}/);
  assert.match(map, /\.country-atlas-map \{ height: clamp\(300px, 40svh, 360px\); min-height: 300px; \}/);
});

test("Country history filters repeat visits while retaining country-only Trips in the full list", async () => {
  const source = readApp("components/CountryPersonalHistory.vue");
  const { descriptor, errors } = parse(source);
  assert.deepEqual(errors, []);
  compileScript(descriptor, { id: "country-history", inlineTemplate: true });
  assert.match(source, /encodeURIComponent\(trip.id\)/);
  assert.match(readApp("components/CountryAtlas.vue"), /v-if="auth.profile.value && countryId"/);
  const script = descriptor.scriptSetup.content.replace(/import[\s\S]*?from\s+["'][^"']+["'];/g, "");
  const compiled = ts.transpileModule(
    script + "\n({ load, cityId, cities, visibleTrips, loading, failed })",
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const city = { id: "tokyo", name: "Tokyo" };
  let attempts = 0;
  let requestSignal;
  let dispose;
  const state = vm.runInNewContext(compiled, {
    ...Vue,
    AbortController,
    defineProps: () => ({ countryId: "japan" }),
    useTripdexApi: () => ({}),
    onMounted: () => {},
    onBeforeUnmount: callback => { dispose = callback; },
    getCountryHistory: async (_, countryId, signal) => {
      requestSignal = signal;
      assert.equal(countryId, "japan");
      if (++attempts === 1) throw new Error("unavailable");
      return {
        countryId, savedPlaceCount: 0, visitedCityCount: 1,
        trips: [
          { id: "new", cities: [city] },
          { id: "repeat", cities: [city] },
          { id: "country-only", cities: [] },
        ],
      };
    },
  });
  await state.load();
  assert.equal(state.failed.value, true);
  assert.equal(state.loading.value, false);
  await state.load();
  assert.equal(state.failed.value, false);
  assert.deepEqual(Array.from(state.cities.value, item => item.id), ["tokyo"]);
  assert.deepEqual(Array.from(state.visibleTrips.value, item => item.id), ["new", "repeat", "country-only"]);
  state.cityId.value = "tokyo";
  assert.deepEqual(Array.from(state.visibleTrips.value, item => item.id), ["new", "repeat"]);
  state.cityId.value = null;
  assert.equal(state.visibleTrips.value.length, 3);
  dispose();
  assert.equal(requestSignal.aborted, true);
});

test("Country history renders factual counts, optional metadata and named Trip links", async () => {
  const source = readApp("components/CountryPersonalHistory.vue")
    .replace("shallowRef<ICountryHistory | null>(null)", "shallowRef(fixture)")
    .replace("const loading = ref(true)", "const loading = ref(false)");
  const { descriptor } = parse(source);
  const script = compileScript(descriptor, { id: "history-presentation", inlineTemplate: true });
  const module = { exports: {} };
  const fixture = {
    visitedCityCount: 2,
    savedPlaceCount: 7,
    trips: [
      { id: "trip/one", title: "A long trip", coverUrl: "https://example.test/trip.jpg", startDate: "2026-01-01", endDate: null, rating: 4.5,
        cities: [{ id: "tokyo", name: "Tokyo" }, { id: "kyoto", name: "Kyoto" }] },
      { id: "old", title: "Old trip", coverUrl: null, startDate: "2025-01-01", endDate: null, rating: null, cities: [] },
    ],
  };
  vm.runInNewContext(ts.transpileModule(script.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    ...Vue, module, exports: module.exports, fixture, useTripdexApi: () => ({}),
    require: (id) => id === "vue" ? Vue : id === "~/utils/dates"
      ? loadModule("utils/dates.ts") : {},
  });
  const app = Vue.createSSRApp(module.exports.default, { countryId: "jp" });
  const coverFile = parse(readApp("components/TripCover.vue")).descriptor;
  const cover = compileScript(coverFile, { id: "history-cover", inlineTemplate: true });
  const coverModule = { exports: {} };
  vm.runInNewContext(ts.transpileModule(cover.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    ...Vue, module: coverModule, exports: coverModule.exports, require: () => Vue,
  });
  app.component("TripCover", coverModule.exports.default);
  app.component("VSelect", { render: () => null });
  app.component("VIcon", {
    props: ["icon"],
    render() { return Vue.h("i", { "data-icon": this.icon }); },
  });
  app.component("NuxtLink", {
    props: ["to"],
    setup: (props, { slots }) => () => Vue.h("a", { href: props.to.path }, slots.default()),
  });
  const html = await renderToString(app);
  for (const value of ["Mes voyages</h4>", "2 voyages", "2 villes visitées", "7 lieux enregistrés",
    "A long trip", "Tokyo · Kyoto", "1 janvier 2026", "4.5/5", "Voir le voyage : A long trip",
    "/trips/trip%2Fone", "Old trip", "/trips/old"]) assert.ok(html.includes(value), value);
  const [firstTrip, oldTrip] = html.match(/<article\b.*?<\/article>/g);
  assert.match(firstTrip, /<img src="https:\/\/example\.test\/trip\.jpg"/);
  assert.match(oldTrip, /data-icon="mdi-image-outline"/);
  assert.doesNotMatch(oldTrip, /<img\b/);
  assert.equal(html.split('class="country-history-rating"').length - 1, 1);
  assert.equal(html.split('class="country-history-cities"').length - 1, 1);
});

function countryComponent(path, bindings, imports) {
  const { descriptor } = parse(readApp(path));
  const script = compileScript(descriptor, { id: path, inlineTemplate: true });
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(script.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    ...Vue, ...bindings, module, exports: module.exports,
    require: id => id === "vue" ? Vue : { default: imports[id] },
  });
  return module.exports.default;
}

test("Country entry renders before the catalog, then resolves slugs without false 404s", async () => {
  const countries = [{ id: "fr", iso3: "FRA", slug: "france", name: "France" },
    { id: "jp", iso3: "JPN", slug: "japan", name: "Japon" }];
  const errors = [];
  async function render(slug, status, data, explorer) {
    const page = countryComponent("pages/countries/[countrySlug].vue", {
      useRoute: () => ({ params: { countrySlug: slug } }),
      useRuntimeConfig: () => ({ public: { apiBase: "" } }),
      useNuxtData: () => ({ data: Vue.ref(explorer) }),
      useLazyAsyncData: () => Object.assign(new Promise(() => {}), {
        data: Vue.ref(data), status: Vue.ref(status), refresh() {},
      }),
      showError: error => errors.push(error.statusCode),
      createError: error => error,
    }, {
      "~/components/CountryAtlasExperience.vue": {
        props: ["country"],
        render() { return Vue.h("h1", this.country.name); },
      },
    });
    const app = Vue.createSSRApp(page);
    for (const tag of ["NuxtLink", "VSkeletonLoader", "VBtn"]) {
      app.component(tag, { render() { return Vue.h("span", this.$slots.default?.()); } });
    }
    return renderToString(app);
  }
  assert.match(await render("france", "idle"), /Ouverture du pays/);
  assert.match(await render("france", "pending"), /Ouverture du pays/);
  assert.match(await render("france", "success", countries), /<h1>France<\/h1>/);
  assert.match(await render("japan", "pending", undefined, countries), /<h1>Japon<\/h1>/);
  assert.doesNotMatch(await render("usa", "pending"), /France|Japon/);
  assert.match(await render("france", "error"), /Impossible de charger ce pays/);
  assert.deepEqual(errors, []);
  await render("unknown", "success", countries);
  assert.deepEqual(errors, [404]);
});

test("Country identity and section entry points render while community and owner data are unresolved", async () => {
  const unresolved = () => Object.assign(new Promise(() => {}), { data: Vue.ref(), status: Vue.ref("pending") });
  const experience = countryComponent("components/CountryAtlasExperience.vue", {
    useRuntimeConfig: () => ({ public: { apiBase: "" } }),
    useAuth: () => ({ profile: Vue.ref({ id: "owner" }) }),
    useTripdexApi: () => ({}),
    useTravelFactsInvalidation: () => ({ cacheKey: Vue.ref("1:0") }),
    useAsyncData: unresolved,
    useLazyAsyncData: unresolved,
  }, {
    "~/components/CountryAtlas.vue": { render: () => Vue.h("p", "Atlas") },
    "~/components/tripdex/CountryFlag.vue": { render: () => Vue.h("i") },
    "~/components/community/CommunityCountryPanelContent.vue": { render: () => null },
  });
  const app = Vue.createSSRApp(experience, { country: { id: "jp", iso2: "JP", iso3: "JPN", name: "Japon" } });
  app.component("TripdexPreferenceActions", {
    props: ["eligibility"],
    render() { return Vue.h("span", { "data-eligibility": this.eligibility }); },
  });
  const html = await renderToString(app);
  assert.match(html, /<h1 id="country-atlas-title">.*Japon<\/h1>/);
  assert.match(html, /data-eligibility="unknown"/);
  assert.match(html, /<p>Atlas<\/p>/);
  assert.match(html, /<h3>Community<\/h3>/);
});
