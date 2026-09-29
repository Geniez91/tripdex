<script setup lang="ts">
import type { FeatureCollection, Geometry } from "geojson";
import type { Map as MapLibreMap } from "maplibre-gl";
import type { ICityMapFeatureProperties, ICityMapResponse } from "~/types/interfaces/city-map";
import type { MapProperties } from "~/types/interfaces/map";
import type { Country } from "~/types/tripdex";
import { toCityMapGeoJson } from "~/services/cityMapGeoJson";

const props = defineProps<{
  cities: ICityMapResponse[];
  countries: Array<Pick<Country, "id" | "iso3">>;
  world: FeatureCollection<Geometry, MapProperties>;
  selectedCountryId: string | null;
}>();
const emit = defineEmits<{
  'select-country': [countryId: string | null];
  'select-city': [city: ICityMapFeatureProperties];
}>();
const element = ref<HTMLElement | null>(null);
let map: MapLibreMap | null = null;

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

onMounted(async () => {
  if (!element.value) return;
  const maplibre = await import("maplibre-gl");
  maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
  map = new maplibre.Map({
    container: element.value,
    center: [0, 18],
    zoom: 1.25,
    attributionControl: false,
    style: { version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": "#dcecf2" } }] },
  });
  map.on("load", () => {
    map?.addSource("countries", { type: "geojson", data: props.world });
    map?.addLayer({ id: "countries", type: "fill", source: "countries", paint: { "fill-color": "#d9e8e1", "fill-opacity": .9 } });
    map?.addLayer({ id: "country-outline", type: "line", source: "countries", paint: { "line-color": "#79929b", "line-width": .7 } });
    map?.addSource("cities", { type: "geojson", data: toCityMapGeoJson(props.cities) });
    map?.addLayer({ id: "city-points", type: "circle", source: "cities", minzoom: 4, paint: { "circle-radius": 3, "circle-color": "#27677c" } });
    map?.addLayer({ id: "city-labels", type: "symbol", source: "cities", minzoom: 7, layout: { "text-field": ["get", "name"], "text-size": 11, "text-allow-overlap": false } });
    map?.on("click", "countries", (event) => {
      const iso3 = event.features?.[0]?.properties?.iso3;
      emit("select-country", props.countries.find((item) => item.iso3 === iso3)?.id ?? null);
    });
    for (const layer of ["city-points", "city-labels"]) map?.on("click", layer, (event) => {
      const city = event.features?.[0]?.properties;
      if (
        typeof city?.id !== "string" ||
        typeof city.countryId !== "string" ||
        typeof city.name !== "string" ||
        typeof city.slug !== "string"
      ) return;
      emit("select-city", {
        id: city.id,
        countryId: city.countryId,
        name: city.name,
        slug: city.slug,
      });
    });
    focusCountry(props.selectedCountryId);
  });
});
watch(() => props.selectedCountryId, focusCountry);
onBeforeUnmount(() => map?.remove());
</script>

<template><div ref="element" class="maplibre-geographic-map" /></template>

<style scoped>
@import "maplibre-gl/dist/maplibre-gl.css";
.maplibre-geographic-map { min-height: 480px; }
</style>
