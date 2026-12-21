import { loadDateUtility } from "./date-helpers.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import { parse, compileScript } from "@vue/compiler-sfc";
import * as Vue from "vue";
import { renderToString } from "vue/server-renderer";

const require = createRequire(import.meta.url);
const trip = {
  id: "trip-a",
  title: "Voyage test",
  startDate: "2026-03-12",
  endDate: "2026-03-28",
  countries: [
    {
      country: { id: "jp", name: "Japon", iso2: "JP" },
      position: 0,
      isRevisit: false,
    },
  ],
  cities: [
    { id: "tokyo", name: "Tokyo", countryId: "jp" },
    { id: "kyoto", name: "Kyoto", countryId: "jp" },
  ],
  places: [
    {
      id: "place-a",
      countryId: "jp",
      cityId: null,
      name: "Sensō-ji",
      latitude: 35.7148,
      longitude: 139.7967,
    },
    {
      id: "place-b",
      countryId: "jp",
      cityId: "tokyo",
      name: "Tokyo National Museum",
      latitude: 35.7188,
      longitude: 139.7765,
    },
  ],
  rating: 4,
  review: "Un souvenir réel",
  coverUrl: "https://example.test/cover.jpg",
  coverStoragePath: "cover",
  containsRevisit: false,
};
function load(path, data = trip, harness = {}) {
  const dates = loadDateUtility();
  const now = new Date("2026-03-29T23:59:59.999Z");
  const filename = new URL("../../app/" + path, import.meta.url);
  const source = readFileSync(filename, "utf8");
  const { descriptor } = parse(harness.expose
    ? source.replace("</script>", "defineExpose({ openCityAddition, selectCityCountry, cityCountryId, cityId, availableCities, confirmCityAddition, cityDialog, cityError, addingCity, selectedPlaceId, confirmPlaceRemoval, handlePlaceAdded, changeCover });</script>")
    : source);
  const compiled = compileScript(descriptor, {
    id: path,
    inlineTemplate: true,
  });
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(compiled.content, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      module,
      exports: module.exports,
      require: (id) =>
        id === "~/utils/dates"
          ? { ...dates, hasTripStarted: (startDate) => dates.hasTripStarted(startDate, now) }
          : id === "~/services/api/connections"
            ? { getProfileVisibility: async () => ({ profileVisibility: "PRIVATE" }) }
          : id.endsWith(".json")
            ? { default: require(id) }
            : id.startsWith("~/")
              ? id === "~/services/errors"
                ? {
                    statusCodeFrom: () => undefined,
                  }
                : id === "~/services/api/trips"
                  ? {
                      getTrip: async () => data,
                      addTripCity: harness.addTripCity,
                      addTripPlace: async () => ({ placeId: "place-a" }),
                      removeTripPlace: harness.removeTripPlace ?? (async () => ({ placeId: "place-a" })),
                      removeTripCover: harness.removeTripCover ?? (async () => ({})),
                      updateTripCover: async () => ({}),
                    }
                  : id === "~/components/trips/AddTripPlaceDialog.vue"
                    ? { default: harness.placeDialog ?? { template: "<div />" } }
                    : { default: load(id.slice(2), data) }
              : require(id),
      ...Vue,
      useRuntimeConfig: () => ({ app: { baseURL: "/" }, public: { apiBase: "" } }),
      useCountryCities: harness.useCountryCities ?? (() => ({
        cities: Vue.ref([]), loading: Vue.ref(false), failed: Vue.ref(false),
      })),
      useRoute: () => ({ params: { id: data.id } }),
      useTripdexApi: () => ({}),
      useTrips: harness.useTrips ?? (() => ({ invalidate: () => {} })),
      useTravelFactsInvalidation: harness.useTravelFactsInvalidation ?? (() => ({ invalidate: () => {} })),
      useSocialDataInvalidation: () => ({ visibilityKey: Vue.ref("test"), invalidateVisibility: () => {} }),
      useCommunityActivity: () => ({ invalidate: () => {} }),
      useAsyncData: async () => ({
        data: Vue.ref(data),
        status: Vue.ref("success"),
        error: Vue.ref(null),
        refresh: harness.refresh ?? (() => {}),
      }),
    },
  );
  const component = module.exports.default;
  if (harness.expose) {
    const setup = component.setup;
    component.setup = (props, context) => setup(props, { ...context, expose: harness.expose });
  }
  return component;
}
async function render(path, data = trip, props = { trip: data }, harness = {}) {
  const app = Vue.createSSRApp(load(path, data, harness), props);
  for (const name of ["VSheet", "VCard", "VBtn", "NuxtLink", "VCardTitle", "VCardText", "VCardActions", "VAutocomplete", "VSelect"])
    app.component(name, {
      setup:
        (_, { slots }) =>
        () =>
          Vue.h("div", slots.default?.()),
    });
  app.component("TripdexPreferenceActions", { render: () => null });
  app.component("VIcon", {
    props: ["icon"],
    setup: (props) => () => Vue.h("i", { "data-icon": props.icon }),
  });
  app.component("VDialog", { setup: () => () => null });
  app.component("TripCover", load("components/TripCover.vue", data));
  app.component("CoverPicker", { setup: () => () => null });
  return renderToString(app);
}

test("Hero renders real cover, title, cities, dates and ordinary passport stamp", async () => {
  // Arrange
  const data = { ...trip };
  // Act
  const html = await render("components/trips/TripHero.vue", data);
  // Assert
  for (const value of [
    data.coverUrl,
    data.title,
    "Tokyo · Kyoto",
    "12 mars 2026 → 28 mars 2026",
    "Japon",
    "4 / 5",
    "Tampon de voyage",
  ])
    assert.ok(html.includes(value), value);
  assert.ok(!html.includes("revisit-stamp"));
});
test("Hero fallback and revisit stamp depend on the supplied backend flag", async () => {
  // Arrange
  const data = {
    ...trip,
    coverUrl: null,
    countries: [{ ...trip.countries[0], isRevisit: true }],
    containsRevisit: true,
  };
  // Act
  const html = await render("components/trips/TripHero.vue", data);
  // Assert
  assert.ok(html.includes("Souvenir sans photographie"));
  assert.ok(html.includes("revisit-stamp"));
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes('class="travel-stamp"'));
});
test("metadata is one surface containing countries, city count, dates, duration and rating", async () => {
  // Arrange
  const data = { ...trip };
  // Act
  const html = await render("components/trips/TripMetadata.vue", data);
  // Assert
  for (const value of ["Japon", "2 villes", "Dates", "Durée", "Note", "4 / 5"])
    assert.ok(html.includes(value), value);
});
test("detail renders numbered real cities without images and memory with ISO2 flag", async () => {
  // Arrange
  const data = { ...trip };
  // Act
  const html = await render("pages/trips/[id].vue", data);
  const cities = html.slice(
    html.indexOf('class="city-list"'),
    html.indexOf('class="trip-memory"'),
  );
  // Assert
  assert.ok(html.includes("Modifier la couverture"));
  assert.ok(html.includes("/country-flags/jp.svg"));
  const memory = html.slice(html.indexOf('id="memory-title"'));
  assert.ok(memory.includes("/country-flags/jp.svg"));
  assert.ok(html.includes(data.review));
  assert.ok(html.includes("<blockquote"));
  assert.equal((cities.match(/class="city-number"/g) || []).length, 2);
  assert.ok(cities.includes("Tokyo") && cities.includes("Kyoto"));
  assert.ok(!cities.includes("<img") && !cities.includes("\u2192"));
});
test("detail renders unordered recorded Place names without coordinates or City identifiers", async () => {
  // Arrange
  const data = { ...trip };
  // Act
  const html = await render("pages/trips/[id].vue", data);
  const places = html.slice(
    html.indexOf('class="recorded-places"'),
    html.indexOf('class="trip-memory"'),
  );
  // Assert
  assert.ok(places.includes("Lieux enregistrés"));
  assert.ok(places.includes("Sensō-ji"));
  assert.ok(places.includes("Tokyo National Museum"));
  assert.equal((places.match(/class="place-row"/g) || []).length, 2);
  for (const value of ["35.7148", "139.7967", "cityId", "place-number"])
    assert.ok(!places.includes(value), value);
});
test("detail renders a lazy Place thumbnail and a placeholder for a missing image", async () => {
  const data = {
    ...trip,
    places: [
      { ...trip.places[0], image: {
        thumbnailUrl: "https://upload.wikimedia.org/thumb.jpg",
        attributionUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
        attributionText: "Author - CC BY-SA 4.0",
      } },
      trip.places[1],
    ],
  };
  const html = await render("pages/trips/[id].vue", data);
  const places = html.slice(html.indexOf('class="recorded-places"'), html.indexOf('class="trip-memory"'));
  assert.ok(places.includes('src="https://upload.wikimedia.org/thumb.jpg"'));
  assert.ok(places.includes('loading="lazy"'));
  assert.ok(places.includes("Author - CC BY-SA 4.0"));
  assert.ok(places.includes("place-image-placeholder"));
});
test("detail keeps the Places section visible with a neutral empty state", async () => {
  // Arrange
  const data = { ...trip, places: [] };
  // Act
  const html = await render("pages/trips/[id].vue", data);
  // Assert
  assert.ok(html.includes("Lieux enregistrés"));
  assert.ok(html.includes("Aucun lieu enregistré pour le moment."));
  assert.ok(html.includes("Ajouter un lieu"));
});
test("blank memory is absent and missing ISO2 uses generic destination icon", async () => {
  // Arrange
  const blank = { ...trip, review: "  ", coverUrl: null };
  const unknown = {
    ...trip,
    countries: [
      {
        country: { id: "jp", name: "Destination", iso2: "?" },
        position: 0,
        isRevisit: false,
      },
    ],
  };
  // Act
  const emptyHtml = await render("pages/trips/[id].vue", blank);
  const fallbackHtml = await render("pages/trips/[id].vue", unknown);
  // Assert
  assert.ok(!emptyHtml.includes('class="trip-memory"'));
  assert.ok(emptyHtml.includes("Ajouter une couverture"));
  assert.match(fallbackHtml, /id="memory-title"[^]*?data-icon="mdi-earth"/);
});
test("multi-country metadata shows each flag while memory uses the globe", async () => {
  // Arrange
  const data = {
    ...trip,
    countries: [
      ...trip.countries,
      {
        country: { id: "us", name: "United States", iso2: "us" },
        position: 1,
        isRevisit: false,
      },
    ],
  };
  // Act
  const html = await render("pages/trips/[id].vue", data);
  const memory = html.slice(html.indexOf('id="memory-title"'));
  // Assert
  assert.ok(
    html.includes("/country-flags/jp.svg") &&
      html.includes("/country-flags/us.svg"),
  );
  assert.ok(html.includes("Japon") && html.includes("United States"));
  assert.ok(memory.includes('data-icon="mdi-earth"'));
  assert.ok(!memory.includes("/country-flags/"));
  assert.ok(!html.includes('class="travel-stamp"'));
  assert.ok(!html.includes('class="revisit-stamp"'));
});

test("CountryFlag renders local SVGs for JP, US, FR and lowercase codes with accessible names", async () => {
  // Arrange
  const codes = ["JP", "US", "FR", "us"];
  // Act
  const results = await Promise.all(
    codes.map((iso2) =>
      render("components/tripdex/CountryFlag.vue", trip, {
        iso2,
        name: "Destination",
      }),
    ),
  );
  // Assert
  results.forEach((html, index) => {
    assert.ok(
      html.includes(`/country-flags/${codes[index].toLowerCase()}.svg`),
    );
    assert.ok(html.includes('alt="Drapeau : Destination"'));
    assert.ok(!html.includes("mdi-earth"));
    assert.doesNotMatch(html, /[\u{1F1E6}-\u{1F1FF}]/u);
  });
});

test("CountryFlag falls back safely for missing, malformed and unknown codes", async () => {
  // Arrange
  const codes = [undefined, null, "", "JPN", "?", "ZZ", "../jp"];
  // Act
  const results = await Promise.all(
    codes.map((iso2) =>
      render("components/tripdex/CountryFlag.vue", trip, { iso2 }),
    ),
  );
  // Assert
  results.forEach((html) => {
    assert.ok(html.includes('data-icon="mdi-earth"'));
    assert.ok(!html.includes("<img"));
  });
});

test("cover dialog reuses the existing picker, FormData and mutation actions", () => {
  // Arrange
  const source = readFileSync(
    new URL("../../app/pages/trips/[id].vue", import.meta.url),
    "utf8",
  );
  // Act
  const pickerCount = (source.match(/<CoverPicker/g) || []).length;
  // Assert
  assert.equal(pickerCount, 1);
  for (const value of [
    '@click="coverDialog = true"',
    'v-model="cover"',
    'body.append("cover", cover.value)',
    "removeTripCover(api, trip.value.id)",
    "updateTripCover(api, trip.value.id, body)",
    '@click="changeCover()"',
    '@click="changeCover(true)"',
  ])
    assert.ok(source.includes(value), value);
});

test("Place removal stays in the Trip detail service boundary and waits for confirmation", () => {
  // Arrange
  const source = readFileSync(
    new URL("../../app/pages/trips/[id].vue", import.meta.url),
    "utf8",
  );
  // Act / Assert
  for (const value of [
    "removeTripPlace(api, trip.value.id, placeId)",
    "@click=\"openPlaceRemoval(place.id)\"",
    "@click=\"confirmPlaceRemoval\"",
    "@click=\"closePlaceRemoval\"",
    "place.id !== result.placeId",
    "travelFacts.invalidate()",
    "Retrait non confirmé.",
  ])
    assert.ok(source.includes(value), value);
});

test("Trip detail preserves a failed City selection, guards confirmation and updates the Trip used by Add Place", async () => {
  const data = {
    ...trip,
    countries: [...trip.countries, { country: { id: "fr", name: "France" } }],
    cities: [],
  };
  const city = trip.cities[0];
  const outside = { ...city, id: "outside", countryId: "outside" };
  const calls = [];
  let state;
  let placeTrip;
  let complete;
  let factInvalidations = 0;
  await render("pages/trips/[id].vue", data, {}, {
    expose: exposed => { state = exposed; },
    useCountryCities: () => ({
      cities: Vue.ref([city, outside]), loading: Vue.ref(false), failed: Vue.ref(false),
    }),
    addTripCity: async (_, tripId, cityId) => {
      calls.push([tripId, cityId]);
      if (calls.length === 1) throw new Error("unavailable");
      return new Promise(resolve => { complete = () => resolve(city); });
    },
    useTravelFactsInvalidation: () => ({ invalidate: () => { factInvalidations++; } }),
    placeDialog: {
      props: ["trip"],
      setup: props => { placeTrip = props.trip; return () => null; },
    },
  });

  state.openCityAddition();
  assert.equal(state.cityCountryId.value, null);
  state.selectCityCountry("jp");
  assert.deepEqual(state.availableCities.value.map(item => item.id), [city.id]);
  state.cityId.value = city.id;
  await state.confirmCityAddition();
  assert.equal(state.cityDialog.value, true);
  assert.match(state.cityError.value, /Ajout non confirm/);
  assert.equal(factInvalidations, 0);
  assert.equal(state.cityId.value, city.id);
  assert.equal(placeTrip.cities.length, 0);

  const pending = state.confirmCityAddition();
  assert.equal(state.addingCity.value, true);
  await state.confirmCityAddition();
  complete();
  await pending;
  assert.deepEqual(calls, [[data.id, city.id], [data.id, city.id]]);
  assert.equal(state.cityDialog.value, false);
  assert.deepEqual(Array.from(placeTrip.cities, item => item.id), [city.id]);
  assert.equal(state.availableCities.value.length, 0);
  assert.equal(factInvalidations, 1);
});

test("Place additions and removals invalidate derived factual caches", async () => {
  const data = { ...trip, places: [...trip.places] };
  let state;
  let factInvalidations = 0;
  let detailRefreshes = 0;
  await render("pages/trips/[id].vue", data, {}, {
    expose: exposed => { state = exposed; },
    useTravelFactsInvalidation: () => ({ invalidate: () => { factInvalidations++; } }),
    refresh: async () => { detailRefreshes++; },
  });

  state.selectedPlaceId.value = "place-a";
  await state.confirmPlaceRemoval();
  assert.equal(factInvalidations, 1);

  await state.handlePlaceAdded();
  assert.equal(detailRefreshes, 1);
  assert.equal(factInvalidations, 2);
});

test("a persisted Place invalidates facts before a suspended detail refresh completes", async () => {
  let state;
  let factInvalidations = 0;
  let finishRefresh;
  const suspendedRefresh = new Promise(resolve => { finishRefresh = resolve; });
  await render("pages/trips/[id].vue", { ...trip }, {}, {
    expose: exposed => { state = exposed; },
    useTravelFactsInvalidation: () => ({ invalidate: () => { factInvalidations++; } }),
    refresh: () => suspendedRefresh,
  });

  const handling = state.handlePlaceAdded();
  assert.equal(factInvalidations, 1);
  finishRefresh();
  await handling;
  assert.equal(factInvalidations, 1);
});

test("a failed detail refresh cannot undo the persisted Place invalidation", async () => {
  let state;
  let factInvalidations = 0;
  await render("pages/trips/[id].vue", { ...trip }, {}, {
    expose: exposed => { state = exposed; },
    useTravelFactsInvalidation: () => ({ invalidate: () => { factInvalidations++; } }),
    refresh: async () => { throw new Error("detail unavailable"); },
  });

  await assert.rejects(state.handlePlaceAdded(), /detail unavailable/);
  assert.equal(factInvalidations, 1);
});

test("Journal and Trip detail keep future Trips visible without factual stamps", async () => {
  for (const component of ["journal/JournalEntry", "trips/TripHero"]) {
    for (const [startDate, isRevisit, expectedStamp] of [
      ["2026-03-30T00:00:00.000Z", false, null],
      ["2026-03-30", true, null],
      ["2026-03-29", false, "travel-stamp"],
      ["2026-03-29T00:00:00.000Z", true, "revisit-stamp"],
      ["2026-03-28", false, "travel-stamp"],
      ["2026-03-28", true, "revisit-stamp"],
    ]) {
      const data = {
        ...trip,
        startDate,
        endDate: null,
        coverUrl: null,
        countries: [{ ...trip.countries[0], isRevisit }],
      };
      const html = await render("components/" + component + ".vue", data);
      assert.ok(html.includes(data.title), component);
      if (component === "journal/JournalEntry") assert.ok(html.includes("/trips/" + data.id));
      assert.equal(html.includes('class="travel-stamp"'), expectedStamp === "travel-stamp");
      assert.equal(html.includes('class="revisit-stamp"'), expectedStamp === "revisit-stamp");
      assert.equal(html.includes("EXPLORÉ"), expectedStamp === "travel-stamp");
      if (!expectedStamp) assert.ok(!html.includes("VOYAGE RETROUVÉ"));
    }
  }
});
