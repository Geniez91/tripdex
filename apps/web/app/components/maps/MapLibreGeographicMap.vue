<script setup lang="ts">
import type { FeatureCollection, Geometry } from "geojson";
import type { FilterSpecification, GeoJSONSource, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import type { ICityMapFeatureProperties, ICityMapResponse } from "~/types/interfaces/city-map";
import {
  EGeographicMapContext,
  type MapCountryAppearance,
  type MapProperties,
} from "~/types/interfaces/map";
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
  mapContext: EGeographicMapContext;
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
let disposed = false;
let memoryImageVersion = 0;
let selectedMemoryImageId: string | null = null;
const memoryImages = new Map<string, { imageId: string; imageUrl: string }>();

const MAP_STYLE = { version: 8, projection: { type: "globe" }, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": "#eaf5f8" } }] } satisfies StyleSpecification;
const MAP_COLORS = { land: "#f7f3e8", outline: "#9bb0b6", selected: "#27677c", cityText: "#102f3c", cityHalo: "#fffefa" };
const MAPLIBRE_WORLD_CIRCUMFERENCE = 512;
const WORLD_GLOBE_OCCUPANCY = .82;
const CITY_PRESENTATION = [
  { tier: "major", pointMinzoom: 0, pointRadius: 6, labelMinzoom: 0, labelSize: 14 },
  { tier: "regional", pointMinzoom: 5, pointRadius: 5, labelMinzoom: 6.5, labelSize: 13 },
  { tier: "local", pointMinzoom: 7.5, pointRadius: 4, labelMinzoom: 9.5, labelSize: 12 },
] as const;

function cityLayerFilter(
  countryId: string | null,
  tier: (typeof CITY_PRESENTATION)[number]["tier"],
): FilterSpecification {
  return [
    "all",
    ["==", ["get", "countryId"], countryId ?? ""],
    ["==", ["get", "mapTier"], tier],
  ];
}

function isCountryAtlas(): boolean {
  return props.mapContext === EGeographicMapContext.CountryAtlas;
}

function countryIdForIso3(iso3: unknown): string | null {
  return typeof iso3 === "string"
    ? props.countries.find((country) => country.iso3 === iso3)?.id ?? null
    : null;
}

function resolveColor(color: string): string | undefined {
  const container = element.value;
  if (!container) return;

  // Read theme variables inside Vuetify's theme scope. An invalid value stays transparent.
  const sample = document.createElement("span");
  sample.style.backgroundColor = color;
  container.appendChild(sample);
  const resolved = getComputedStyle(sample).backgroundColor;
  sample.remove();

  // CSS color-mix() computes to color(srgb ...), which MapLibre cannot parse.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.fillStyle = "transparent";
  context.fillStyle = resolved;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
  if (red === undefined || green === undefined || blue === undefined || alpha === undefined || alpha === 0) return;
  return "rgba(" + [red, green, blue, alpha / 255].join(", ") + ")";
}

function mapCountryData(world: FeatureCollection<Geometry, MapProperties>): FeatureCollection<Geometry, MapProperties> {
  return {
    ...world,
    features: world.features.map((feature) => {
      const appearance = feature.properties.iso3
        ? props.countryAppearances?.[feature.properties.iso3]
        : undefined;
      return {
        ...feature,
        properties: {
          ...feature.properties,
          mapFill: appearance ? resolveColor(appearance.fill) : undefined,
        },
      };
    }),
  };
}
function setSourceData(id: string, data: FeatureCollection): void {
  const source = map?.getSource<GeoJSONSource>(id);
  if (source?.type === "geojson") source.setData(data);
}

function worldFlowData(): FeatureCollection { return { type: "FeatureCollection", features: (props.worldFlows ?? []).flatMap((flow) => { const origin = props.world.features.find((feature) => feature.properties.iso3 === flow.originIso3); const destination = props.world.features.find((feature) => feature.properties.iso3 === flow.destinationIso3); return origin && destination && flow.originIso3 !== flow.destinationIso3 ? [{ type: "Feature", geometry: { type: "LineString", coordinates: [origin.properties.label, destination.properties.label] }, properties: { travelers: flow.travelers } }] : []; }) }; }
function memoryKey(memory: CountryMemory): string {
  return JSON.stringify([memory.countryCode, memory.contestId, memory.winnerSubmissionId]);
}

function worldMemoryData(): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: (props.communityMemories ?? []).flatMap((memory) => {
      const country = props.world.features.find((feature) => feature.properties.iso3 === memory.countryCode);
      const key = memoryKey(memory);
      const image = memoryImages.get(key);
      return country && image ? [{
        type: "Feature",
        geometry: { type: "Point", coordinates: country.properties.label },
        properties: { memoryKey: key, imageId: image.imageId },
      }] : [];
    }),
  };
}

function synchronizeMemoryImages(): void {
  const instance = map;
  if (!instance || !mapReady || disposed) return;
  const current = new Map((props.communityMemories ?? []).map((memory) => [memoryKey(memory), memory]));

  // A renewed URL replaces the previous image immediately; never fall back to
  // media retained from an older projection, even if the new load fails.
  for (const [key, image] of memoryImages) {
    if (current.get(key)?.imageUrl === image.imageUrl) continue;
    memoryImages.delete(key);
    if (instance.hasImage(image.imageId)) instance.removeImage(image.imageId);
  }
  if (selectedMemoryImageId && ![...memoryImages.values()].some((image) => image.imageId === selectedMemoryImageId)) {
    selectedMemoryImageId = null;
    emit("select-memory", null);
  }

  for (const [key, memory] of current) {
    if (memoryImages.has(key)) continue;
    // Opaque local versions keep signed URLs out of feature properties and IDs.
    const image = { imageId: `community-memory-${++memoryImageVersion}`, imageUrl: memory.imageUrl };
    memoryImages.set(key, image);
    void instance.loadImage(image.imageUrl).then((loaded) => {
      if (disposed || map !== instance || memoryImages.get(key) !== image) return;
      instance.addImage(image.imageId, loaded.data, { pixelRatio: 2 });
    }).catch(() => {
      // Photo enrichment is optional; failed current media remains absent.
    });
  }
  setSourceData("community-memories", worldMemoryData());
}

function selectMemory(properties: Record<string, unknown> | undefined): void {
  const key = properties?.memoryKey;
  const imageId = properties?.imageId;
  const image = typeof key === "string" ? memoryImages.get(key) : undefined;
  const memory = image && image.imageId === imageId
    ? props.communityMemories?.find((item) => memoryKey(item) === key)
    : undefined;
  selectedMemoryImageId = memory && typeof imageId === "string" ? imageId : null;
  emit("select-memory", memory ?? null);
}

function countryBounds(feature: { geometry: Geometry }): [[number, number], [number, number]] | null {
  if (feature.geometry.type === "GeometryCollection") return null;
  const coordinates: [number, number][] = [];
  const visit = (value: unknown): void => { if (!Array.isArray(value)) return; if (typeof value[0] === "number" && typeof value[1] === "number") coordinates.push([value[0], value[1]]); else value.forEach(visit); };
  visit(feature.geometry.coordinates);
  if (!coordinates.length) return null;
  const longitudes = coordinates.map(([longitude]) => longitude); const latitudes = coordinates.map(([, latitude]) => latitude);
  return [[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]];
}

function countryFitPadding(): { top: number; right: number; bottom: number; left: number } {
  const padding = element.value && element.value.clientWidth <= 600 ? 24 : 32;
  return { top: padding, right: padding, bottom: padding, left: padding };
}

function countryFitMaxZoom(): number {
  return isCountryAtlas() ? 8 : 5.5;
}

function worldInitialZoom(): number {
  if (!element.value) return 1.5;
  const diameter = Math.min(element.value.clientWidth, element.value.clientHeight) * WORLD_GLOBE_OCCUPANCY;
  return Math.log2((diameter * Math.PI) / MAPLIBRE_WORLD_CIRCUMFERENCE);
}

function focusWorldCountry(countryId: string): void {
  const country = props.countries.find((item) => item.id === countryId);
  const feature = country && props.world.features.find((item) => item.properties.iso3 === country.iso3);
  if (!feature || !map) return;
  map.flyTo({ center: feature.properties.label, zoom: map.getZoom(), essential: true });
}

function focusCountry(countryId: string | null): void {
  const country = props.countries.find((item) => item.id === countryId);
  const feature = country && props.world.features.find((item) => item.properties.iso3 === country.iso3);
  if (!map) return;
  if (!feature) {
    map.flyTo({ center: [0, 18], zoom: 1.25, essential: true });
    return;
  }
  const bounds = countryBounds(feature);
  if (bounds) { map.fitBounds(bounds, { padding: countryFitPadding(), maxZoom: countryFitMaxZoom(), essential: true }); return; }
  map.flyTo({ center: feature.properties.label, zoom: 4, essential: true });
}

function updateSelectedCountry(countryId: string | null): void {
  const iso3 = props.countries.find((country) => country.id === countryId)?.iso3 ?? "";
  map?.setFilter("selected-country", ["==", ["get", "iso3"], iso3]);
  for (const presentation of CITY_PRESENTATION) {
    map?.setFilter(`city-points-${presentation.tier}`, cityLayerFilter(countryId, presentation.tier));
    map?.setFilter(`city-labels-${presentation.tier}`, cityLayerFilter(countryId, presentation.tier));
  }
  const worldVisibility = props.mapContext === EGeographicMapContext.WorldExplorer
    ? "visible"
    : "none";
  map?.setLayoutProperty?.("community-flows", "visibility", worldVisibility);
  map?.setLayoutProperty?.("community-memories", "visibility", worldVisibility);
}

function synchronizeSelectedCountry(countryId: string | null): void {
  if (!mapReady) return;
  updateSelectedCountry(countryId);
  if (props.mapContext === EGeographicMapContext.WorldExplorer) {
    if (countryId && lastCameraSelection !== countryId) focusWorldCountry(countryId);
    lastCameraSelection = countryId;
    return;
  }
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
  if (disposed || !element.value) return;
  maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
  map = new maplibre.Map({
    container: element.value,
    center: [0, 18],
    zoom: worldInitialZoom(),
    attributionControl: false,
    style: MAP_STYLE,
  });
  map.addControl(new maplibre.NavigationControl(), "top-right");
  const instance = map;
  map.on("load", () => {
    if (disposed || map !== instance) return;
    map?.addSource("countries", { type: "geojson", data: mapCountryData(props.world) });
    map?.addLayer({ id: "countries", type: "fill", source: "countries", paint: { "fill-color": ["to-color", ["get", "mapFill"], MAP_COLORS.land], "fill-opacity": 1 } });
    map?.addLayer({ id: "country-outline", type: "line", source: "countries", paint: { "line-color": MAP_COLORS.outline, "line-width": .8 } });
    map?.addLayer({ id: "selected-country", type: "line", source: "countries", filter: ["==", ["get", "iso3"], ""], paint: { "line-color": MAP_COLORS.selected, "line-width": 2.4 } });
    map?.addSource("cities", { type: "geojson", data: toCityMapGeoJson(props.cities) });
    for (const presentation of CITY_PRESENTATION) {
      map?.addLayer({
        id: `city-points-${presentation.tier}`,
        type: "circle",
        source: "cities",
        minzoom: presentation.pointMinzoom,
        filter: cityLayerFilter(null, presentation.tier),
        layout: { visibility: isCountryAtlas() ? "visible" : "none" },
        paint: { "circle-radius": presentation.pointRadius, "circle-color": MAP_COLORS.selected, "circle-stroke-color": MAP_COLORS.cityHalo, "circle-stroke-width": 1.5 },
      });
    }
    // MapLibre places symbol layers in reverse style order, so declare weaker
    // anchors first and reserve collision space for major labels first.
    for (const presentation of [...CITY_PRESENTATION].reverse()) {
      map?.addLayer({
        id: `city-labels-${presentation.tier}`,
        type: "symbol",
        source: "cities",
        minzoom: presentation.labelMinzoom,
        filter: cityLayerFilter(null, presentation.tier),
        layout: { visibility: isCountryAtlas() ? "visible" : "none", "text-field": ["get", "name"], "text-size": presentation.labelSize, "text-offset": [0, 1.1], "text-anchor": "top", "text-allow-overlap": false },
        paint: { "text-color": MAP_COLORS.cityText, "text-halo-color": MAP_COLORS.cityHalo, "text-halo-width": 2 },
      });
    }
    map?.addSource("community-flows", { type: "geojson", data: worldFlowData() });
    map?.addLayer({ id: "community-flows", type: "line", source: "community-flows", paint: { "line-color": MAP_COLORS.selected, "line-opacity": .6, "line-width": 2 } });
    map?.addSource("community-memories", { type: "geojson", data: worldMemoryData() });
    map?.addLayer({ id: "community-memories", type: "symbol", source: "community-memories", layout: { "icon-image": ["get", "imageId"], "icon-size": .32, "icon-allow-overlap": true }, paint: { "icon-halo-color": "#e8ba59", "icon-halo-width": 2 } });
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
    for (const presentation of CITY_PRESENTATION) for (const kind of ["points", "labels"] as const) map?.on("click", `city-${kind}-${presentation.tier}`, (event) => {
      const city = event.features?.[0]?.properties;
      if (typeof city?.id !== "string" || typeof city.countryId !== "string" || typeof city.name !== "string" || typeof city.slug !== "string" || !["major", "regional", "local"].includes(city.mapTier)) return;
      emit("select-city", { id: city.id, countryId: city.countryId, name: city.name, slug: city.slug, mapTier: city.mapTier });
    });
    map?.on("click", "community-memories", (event) => selectMemory(event.features?.[0]?.properties));
    mapReady = true;
    synchronizeMemoryImages();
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
watch(() => props.communityMemories, synchronizeMemoryImages, { deep: true, flush: "sync" });
onBeforeUnmount(() => {
  disposed = true;
  mapReady = false;
  for (const image of memoryImages.values()) {
    if (map?.hasImage(image.imageId)) map.removeImage(image.imageId);
  }
  memoryImages.clear();
  if (selectedMemoryImageId) emit("select-memory", null);
  selectedMemoryImageId = null;
  map?.remove();
  map = null;
});
</script>

<template><div ref="element" class="maplibre-geographic-map" :class="{ 'country-atlas-map': isCountryAtlas() }" /></template>

<style>
@import "maplibre-gl/dist/maplibre-gl.css";
</style>

<style scoped>
.maplibre-geographic-map { height: min(72vh, 820px); min-height: 560px; }
.maplibre-geographic-map.country-atlas-map { height: clamp(400px, 48vh, 480px); min-height: 400px; }
@media (max-width: 600px) {
  .maplibre-geographic-map { height: 62vh; min-height: 440px; }
  .maplibre-geographic-map.country-atlas-map { height: clamp(300px, 40svh, 360px); min-height: 300px; }
}
</style>
