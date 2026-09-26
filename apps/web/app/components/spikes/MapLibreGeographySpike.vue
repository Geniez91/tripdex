<script setup lang="ts">
import type { FeatureCollection, Geometry } from "geojson";
import type { FilterSpecification, Map as MapLibreMap } from "maplibre-gl";
import type { MapProperties } from "~/types/interfaces/map";
import type {
  IMapLibreCatalogCity,
  IMapLibreCityFeatureProperties,
} from "~/types/interfaces/maplibre-spike";
import type { Country } from "~/types/tripdex";
import {
  demoRouteLineString,
  geometryBounds,
  toMapLibreCityFeatures,
} from "~/services/maplibreSpike";

const props = defineProps<{
  cities: IMapLibreCatalogCity[];
  countries: Array<Pick<Country, "iso2" | "iso3" | "name">>;
  world: FeatureCollection<Geometry, MapProperties>;
}>();

const mapElement = ref<HTMLElement | null>(null);
const selectedCountryIso3 = ref<string | null>(null);
const selectedCity = ref<IMapLibreCityFeatureProperties | null>(null);
const sourceReadyInMs = ref<number | null>(null);
const mapFailed = ref(false);
let map: MapLibreMap | null = null;
let cityFeatures: ReturnType<typeof toMapLibreCityFeatures> | null = null;

const selectedCountry = computed<Pick<Country, "iso2" | "iso3" | "name"> | null>(() =>
  props.countries.find((country) => country.iso3 === selectedCountryIso3.value) ?? null,
);
const selectedCountryCityCount = computed(() =>
  selectedCountry.value
    ? props.cities.filter((city) => city.iso2 === selectedCountry.value?.iso2).length
    : props.cities.length,
);

function cityLayerFilter(maxTier: number): FilterSpecification {
  const countryFilter: FilterSpecification = selectedCountry.value
    ? ["==", ["get", "iso2"], selectedCountry.value.iso2]
    : ["has", "id"];
  return ["all", ["<=", ["get", "spikeVisibilityTier"], maxTier], countryFilter];
}

function refreshCityLayerFilters(): void {
  if (!map) return;
  const layers: [string, number][] = [
    ["tripdex-city-points-regional", 0],
    ["tripdex-city-points-country", 1],
    ["tripdex-city-points-local", 2],
    ["tripdex-city-labels-regional", 0],
    ["tripdex-city-labels-country", 1],
    ["tripdex-city-labels-local", 2],
  ];
  for (const [layer, tier] of layers) map.setFilter(layer, cityLayerFilter(tier));
}

function focusCountry(iso3: string): void {
  const feature = props.world.features.find((item) => item.properties.iso3 === iso3);
  if (!map || !feature) return;
  const bounds = geometryBounds(feature.geometry);
  if (!bounds || bounds[0][0] === bounds[1][0] || bounds[0][1] === bounds[1][1]) {
    map.flyTo({ center: feature.properties.label, zoom: 5.5, essential: true });
    return;
  }
  map.fitBounds(bounds, { padding: 48, maxZoom: 6.5, duration: 650, essential: true });
}

function selectCountry(iso3: string | null): void {
  selectedCountryIso3.value = iso3;
  selectedCity.value = null;
  refreshCityLayerFilters();
  if (iso3) focusCountry(iso3);
  else map?.flyTo({ center: [0, 18], zoom: 1.25, essential: true });
}

function addCityLayer(
  id: string,
  type: "circle" | "symbol",
  minzoom: number,
  tier: number,
): void {
  if (!map) return;
  const base = {
    id,
    type,
    source: "tripdex-cities",
    minzoom,
    filter: cityLayerFilter(tier),
  } as const;
  if (type === "circle") {
    map.addLayer({
      ...base,
      type: "circle",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], minzoom, 2.5, 10, 5],
        "circle-color": "#27677c",
        "circle-opacity": 0.78,
        "circle-stroke-width": 1,
        "circle-stroke-color": "#fffefa",
      },
    });
    return;
  }
  map.addLayer({
    ...base,
    type: "symbol",
    layout: {
      "text-field": ["get", "name"],
      "text-font": ["Open Sans Regular"],
      "text-size": ["interpolate", ["linear"], ["zoom"], minzoom, 10, 10, 13],
      "text-offset": [0, 0.8],
      "text-anchor": "top",
      "text-allow-overlap": false,
      "text-ignore-placement": false,
    },
    paint: {
      "text-color": "#182c40",
      "text-halo-color": "#fffefa",
      "text-halo-width": 1.2,
    },
  });
}

function addMapLayers(): void {
  if (!map || !cityFeatures) return;
  map.addSource("tripdex-countries", { type: "geojson", data: props.world });
  map.addLayer({
    id: "tripdex-country-fill",
    type: "fill",
    source: "tripdex-countries",
    paint: { "fill-color": "#d9e8e1", "fill-opacity": 0.9 },
  });
  map.addLayer({
    id: "tripdex-country-outline",
    type: "line",
    source: "tripdex-countries",
    paint: { "line-color": "#79929b", "line-width": 0.7 },
  });
  map.addLayer({
    id: "tripdex-selected-country",
    type: "line",
    source: "tripdex-countries",
    filter: ["==", ["get", "iso3"], ""],
    paint: { "line-color": "#e6a63b", "line-width": 3 },
  });
  map.addSource("tripdex-cities", { type: "geojson", data: cityFeatures });
  addCityLayer("tripdex-city-points-regional", "circle", 3, 0);
  addCityLayer("tripdex-city-points-country", "circle", 5, 1);
  addCityLayer("tripdex-city-points-local", "circle", 7, 2);
  addCityLayer("tripdex-city-labels-regional", "symbol", 5, 0);
  addCityLayer("tripdex-city-labels-country", "symbol", 7, 1);
  addCityLayer("tripdex-city-labels-local", "symbol", 9, 2);
  map.addSource("tripdex-demo-route", {
    type: "geojson",
    data: {
      type: "Feature",
      properties: { purpose: "technical-spike-demo-only" },
      geometry: demoRouteLineString(),
    },
  });
  map.addLayer({
    id: "tripdex-demo-route-line",
    type: "line",
    source: "tripdex-demo-route",
    paint: { "line-color": "#e6a63b", "line-width": 3, "line-dasharray": [2, 1] },
  });
}

function bindInteractions(): void {
  if (!map) return;
  map.on("mouseenter", "tripdex-country-fill", () => {
    map?.getCanvas().style.setProperty("cursor", "pointer");
  });
  map.on("mouseleave", "tripdex-country-fill", () => {
    map?.getCanvas().style.removeProperty("cursor");
  });
  map.on("click", "tripdex-country-fill", (event) => {
    const iso3 = event.features?.[0]?.properties?.iso3;
    if (typeof iso3 === "string") selectCountry(iso3);
  });
  const cityLayers = [
    "tripdex-city-points-regional",
    "tripdex-city-points-country",
    "tripdex-city-points-local",
    "tripdex-city-labels-regional",
    "tripdex-city-labels-country",
    "tripdex-city-labels-local",
  ];
  for (const layer of cityLayers) {
    map.on("click", layer, (event) => {
      const properties = event.features?.[0]?.properties;
      if (!properties?.id || !properties.iso2 || !properties.name || !properties.slug) return;
      selectedCity.value = {
        id: properties.id,
        iso2: properties.iso2,
        name: properties.name,
        slug: properties.slug,
        spikeVisibilityTier: Number(properties.spikeVisibilityTier),
      };
    });
  }
}

onMounted(async () => {
  if (!mapElement.value) return;
  const startedAt = performance.now();
  try {
    const maplibre = await import("maplibre-gl");
    maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
    cityFeatures = toMapLibreCityFeatures(props.cities);
    map = new maplibre.Map({
      container: mapElement.value,
      center: [0, 18],
      zoom: 1.25,
      minZoom: 1,
      maxZoom: 12,
      attributionControl: false,
      // Deliberately tile-free: this proves the renderer and TripDex geometry
      // without presenting a demo tile server as a production provider.
      style: {
        version: 8,
        sources: {},
        layers: [{ id: "tripdex-background", type: "background", paint: { "background-color": "#dcecf2" } }],
      },
    });
    map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      addMapLayers();
      bindInteractions();
      sourceReadyInMs.value = Math.round(performance.now() - startedAt);
    });
  } catch {
    mapFailed.value = true;
  }
});

watch(selectedCountryIso3, (iso3) => {
  if (map) map.setFilter("tripdex-selected-country", ["==", ["get", "iso3"], iso3 ?? ""]);
});

onBeforeUnmount(() => {
  map?.remove();
  map = null;
});
</script>

<template>
  <section class="maplibre-spike" aria-labelledby="maplibre-spike-title">
    <div class="spike-heading">
      <div>
        <span class="eyebrow">TECHNICAL SPIKE</span>
        <h1 id="maplibre-spike-title">MapLibre: monde, pays et villes</h1>
        <p>
          {{ cities.length.toLocaleString("fr-FR") }} villes canoniques dans une source GeoJSON.
          Ce rendu ne dÃ©crit ni visites ni recommandations.
        </p>
      </div>
      <button type="button" class="text-button" @click="selectCountry(null)">
        Retour au monde
      </button>
    </div>

    <div class="spike-controls">
      <VAutocomplete
        :model-value="selectedCountryIso3"
        :items="countries"
        item-title="name"
        item-value="iso3"
        label="Focaliser un pays"
        clearable
        density="compact"
        variant="outlined"
        hide-details
        @update:model-value="selectCountry"
      />
      <span v-if="sourceReadyInMs !== null">
        source prÃªte en environ {{ sourceReadyInMs }} ms (dÃ©veloppement)
      </span>
    </div>

    <p v-if="mapFailed" class="feedback error" role="alert">
      MapLibre nâ€™a pas pu initialiser ce dÃ©monstrateur.
    </p>
    <div v-else ref="mapElement" class="maplibre-canvas" aria-label="DÃ©monstrateur cartographique MapLibre" />

    <aside class="spike-selection" aria-live="polite">
      <p v-if="selectedCity">
        <strong>{{ selectedCity.name }}</strong> Â· {{ selectedCity.iso2 }} Â·
        <code>{{ selectedCity.id }}</code>
      </p>
      <p v-else-if="selectedCountry">
        <strong>{{ selectedCountry.name }}</strong> Â· {{ selectedCountryCityCount.toLocaleString("fr-FR") }}
        villes canoniques dans ce pays.
      </p>
      <p v-else>SÃ©lectionnez un pays ou une ville. Les villes nâ€™apparaissent progressivement quâ€™en zoomant.</p>
      <small>
        Ligne orange: coordonnÃ©es ordonnÃ©es de dÃ©monstration (Lisbonne â†’ Paris â†’ Tokyo), jamais un itinÃ©raire TripCity.
      </small>
    </aside>
  </section>
</template>

<style scoped>
@import "maplibre-gl/dist/maplibre-gl.css";

.maplibre-spike {
  display: grid;
  gap: 14px;
  max-width: 1200px;
  margin: 0 auto;
  padding: 28px 0 42px;
}
.spike-heading,
.spike-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
}
.spike-heading h1 { margin: 6px 0; color: rgb(var(--v-theme-ink)); }
.spike-heading p,
.spike-controls span,
.spike-selection small { color: rgb(var(--v-theme-muted)); }
.spike-controls :deep(.v-input) { width: min(330px, 100%); }
.maplibre-canvas {
  min-height: min(70vh, 680px);
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: var(--tripdex-radius-lg);
  overflow: hidden;
}
.spike-selection {
  display: grid;
  gap: 4px;
  padding: 12px 16px;
  border-left: 3px solid rgb(var(--v-theme-primary));
  background: rgb(var(--v-theme-surface));
}
.spike-selection p { margin: 0; }
.spike-selection code { font-size: 11px; }
@media (max-width: 600px) {
  .spike-heading,
  .spike-controls { align-items: stretch; flex-direction: column; }
  .spike-heading .text-button { align-self: flex-start; }
  .maplibre-canvas { min-height: 500px; }
}
</style>
