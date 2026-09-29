<script setup lang="ts">
import type { FeatureCollection, Geometry } from "geojson";
import type { Map as MapLibreMap } from "maplibre-gl";
import type { ICityMapFeatureProperties, ICityMapResponse } from "~/types/interfaces/city-map";
import type { MapCountryAppearance, MapProperties } from "~/types/interfaces/map";
import type { Country } from "~/types/tripdex";
import type { CommunityFlow } from "~/types/interfaces/community-map";
import type { CountryMemory } from "~/types/interfaces/photo-contests";
import { toCityMapGeoJson } from "~/services/cityMapGeoJson";

const props = defineProps<{
  cities: ICityMapResponse[];
  countries: Array<Pick<Country, "id" | "iso3">>;
  world: FeatureCollection<Geometry, MapProperties>;
  selectedCountryId: string | null;
  countryAppearances?: Record<string, MapCountryAppearance>;
  communityMemories?: CountryMemory[];
  worldFlows?: CommunityFlow[];
}>();
const emit = defineEmits<{
  'select-country': [countryId: string | null];
  'select-city': [city: ICityMapFeatureProperties];
  'hover-country': [countryId: string | null, point: { clientX: number; clientY: number } | null];
  'select-memory': [memory: CountryMemory | null];
}>();
const element = ref<HTMLElement | null>(null);
let map: MapLibreMap | null = null;
let mapReady = false;
let lastCameraSelection: string | null | undefined;
let countryProjection = false;

function countryIdForIso3(iso3: unknown): string | null {
  return typeof iso3 === "string"
    ? props.countries.find((country) => country.iso3 === iso3)?.id ?? null
    : null;
}

function resolveColor(color: string): string {
  const sample = document.createElement("span");
  sample.style.color = color;
  document.body.appendChild(sample);
  const resolved = getComputedStyle(sample).color;
  sample.remove();
  return resolved;
}

function mapCountryData(world: FeatureCollection<Geometry, MapProperties>): FeatureCollection<Geometry, MapProperties> {
  return {
    ...world,
    features: world.features.map((feature) => ({
      ...feature,
      properties: {
        ...feature.properties,
        mapFill: feature.properties.iso3
          ? props.countryAppearances?.[feature.properties.iso3]
            ? resolveColor(props.countryAppearances[feature.properties.iso3].fill)
            : undefined
          : undefined,
      },
    })),
  };
}
function setSourceData(id: string, data: FeatureCollection): void {
  const source = map?.getSource(id);
  if (source?.type === "geojson") source.setData(data);
}

function worldFlowData(): FeatureCollection { return { type: "FeatureCollection", features: (props.worldFlows ?? []).flatMap((flow) => { const origin = props.world.features.find((feature) => feature.properties.iso3 === flow.originIso3); const destination = props.world.features.find((feature) => feature.properties.iso3 === flow.destinationIso3); return origin && destination && flow.originIso3 !== flow.destinationIso3 ? [{ type: "Feature", geometry: { type: "LineString", coordinates: [origin.properties.label, destination.properties.label] }, properties: { travelers: flow.travelers } }] : []; }) }; }
function worldMemoryData(): FeatureCollection { return { type: "FeatureCollection", features: (props.communityMemories ?? []).flatMap((memory, index) => { const country = props.world.features.find((feature) => feature.properties.iso3 === memory.countryCode); return country ? [{ type: "Feature", geometry: { type: "Point", coordinates: country.properties.label }, properties: { memoryIndex: index, imageId: "community-memory-" + index } }] : []; }) }; }
async function loadMemoryImages(): Promise<void> { if (!map) return; await Promise.all((props.communityMemories ?? []).map(async (memory, index) => { const imageId = "community-memory-" + index; if (map?.hasImage?.(imageId)) return; try { const image = await map?.loadImage?.(memory.imageUrl); if (image && !map?.hasImage(imageId)) map?.addImage?.(imageId, image.data, { pixelRatio: 2 }); } catch {} })); }

function focusCountry(countryId: string | null): void {
  const country = props.countries.find((item) => item.id === countryId);
  const feature = country && props.world.features.find((item) => item.properties.iso3 === country.iso3);
  if (!map) return;
  if (!feature) {
    map.flyTo({ center: [0, 18], zoom: 1.25, essential: true });
    return;
  }
  map.flyTo({ center: feature.properties.label, zoom: 5, essential: true });
}

function updateSelectedCountry(countryId: string | null): void {
  const iso3 = props.countries.find((country) => country.id === countryId)?.iso3 ?? "";
  map?.setFilter("selected-country", ["==", ["get", "iso3"], iso3]);
  const cityFilter = countryId ? ["==", ["get", "countryId"], countryId] : ["==", ["get", "countryId"], ""]; map?.setFilter("city-points", cityFilter); map?.setFilter("city-labels", cityFilter); const worldVisibility = countryId === null ? "visible" : "none"; map?.setLayoutProperty?.("community-flows", "visibility", worldVisibility); map?.setLayoutProperty?.("community-memories", "visibility", worldVisibility);
}

function synchronizeSelectedCountry(countryId: string | null): void {
  if (!mapReady) return;
  updateSelectedCountry(countryId);
  if (lastCameraSelection === countryId) return;
  if (lastCameraSelection === undefined && countryId === null) {
    lastCameraSelection = null;
    return;
  }
  const nextCountryProjection = countryId !== null;
  if (countryProjection !== nextCountryProjection) {
    map?.setProjection({ type: nextCountryProjection ? "mercator" : "globe" });
    countryProjection = nextCountryProjection;
  }
  focusCountry(countryId);
  lastCameraSelection = countryId;
}

onMounted(async () => {
  if (!element.value) return;
  const maplibre = await import("maplibre-gl");
  maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
  map = new maplibre.Map({
    container: element.value,
    projection: { type: "globe" },
    center: [0, 18],
    zoom: 1.25,
    attributionControl: false,
    style: { version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": "#dcecf2" } }] },
  });
  map.addControl(new maplibre.NavigationControl(), "top-right");
  map.on("load", () => {
    map?.addSource("countries", { type: "geojson", data: mapCountryData(props.world) });
    map?.addLayer({ id: "countries", type: "fill", source: "countries", paint: { "fill-color": ["coalesce", ["get", "mapFill"], "#d9e8e1"], "fill-opacity": .9 } });
    map?.addLayer({ id: "country-outline", type: "line", source: "countries", paint: { "line-color": "#79929b", "line-width": .7 } });
    map?.addLayer({ id: "selected-country", type: "line", source: "countries", filter: ["==", ["get", "iso3"], ""], paint: { "line-color": "#27677c", "line-width": 2.4 } });
    map?.addSource("cities", { type: "geojson", data: toCityMapGeoJson(props.cities) });
    map?.addLayer({ id: "city-points", type: "circle", source: "cities", filter: ["==", ["get", "countryId"], ""], paint: { "circle-radius": 5, "circle-color": "#27677c", "circle-stroke-color": "#fffefa", "circle-stroke-width": 1.5 } });
    map?.addLayer({ id: "city-labels", type: "symbol", source: "cities", filter: ["==", ["get", "countryId"], ""], layout: { "text-field": ["get", "name"], "text-size": 12, "text-offset": [0, 1], "text-anchor": "top", "text-allow-overlap": false } });
    map?.addSource("community-flows", { type: "geojson", data: worldFlowData() });
    map?.addLayer({ id: "community-flows", type: "line", source: "community-flows", paint: { "line-color": "#27677c", "line-opacity": .75, "line-width": 2 } });
    map?.addSource("community-memories", { type: "geojson", data: worldMemoryData() });
    map?.addLayer({ id: "community-memories", type: "symbol", source: "community-memories", layout: { "icon-image": ["get", "imageId"], "icon-size": .32, "icon-allow-overlap": true }, paint: { "icon-halo-color": "#e8ba59", "icon-halo-width": 2 } });
    void loadMemoryImages();
    map?.on("click", "countries", (event) => emit("select-country", countryIdForIso3(event.features?.[0]?.properties?.iso3)));
    map?.on("mouseenter", "countries", () => { if (map) map.getCanvas().style.cursor = "pointer"; });
    map?.on("mousemove", "countries", (event) => {
      const point = event.originalEvent;
      emit("hover-country", countryIdForIso3(event.features?.[0]?.properties?.iso3), { clientX: point.clientX, clientY: point.clientY });
    });
    map?.on("mouseleave", "countries", () => {
      if (map) map.getCanvas().style.cursor = "";
      emit("hover-country", null, null);
    });
    for (const layer of ["city-points", "city-labels"]) map?.on("click", layer, (event) => {
      const city = event.features?.[0]?.properties;
      if (typeof city?.id !== "string" || typeof city.countryId !== "string" || typeof city.name !== "string" || typeof city.slug !== "string") return;
      emit("select-city", { id: city.id, countryId: city.countryId, name: city.name, slug: city.slug });
    });
    map?.on("click", "community-memories", (event) => { const index = Number(event.features?.[0]?.properties?.memoryIndex); emit("select-memory", props.communityMemories?.[index] ?? null); });
    mapReady = true;
    synchronizeSelectedCountry(props.selectedCountryId);
  });
});
watch(() => props.selectedCountryId, (countryId) => {
  synchronizeSelectedCountry(countryId);
});
watch(() => props.world, (world) => setSourceData("countries", mapCountryData(world)));
watch(() => props.countryAppearances, () => setSourceData("countries", mapCountryData(props.world)));
watch(() => props.cities, (cities) => setSourceData("cities", toCityMapGeoJson(cities)));
watch(() => props.worldFlows, () => setSourceData("community-flows", worldFlowData()));
watch(() => props.communityMemories, () => { setSourceData("community-memories", worldMemoryData()); void loadMemoryImages(); }, { deep: false });
onBeforeUnmount(() => map?.remove());
</script>

<template><div ref="element" class="maplibre-geographic-map" /></template>

<style>
@import "maplibre-gl/dist/maplibre-gl.css";
</style>

<style scoped>
.maplibre-geographic-map { height: min(72vh, 820px); min-height: 560px; }
@media (max-width: 600px) {
  .maplibre-geographic-map { height: 62vh; min-height: 440px; }
}
</style>
