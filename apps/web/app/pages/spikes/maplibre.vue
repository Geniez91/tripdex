<script setup lang="ts">
import type { FeatureCollection, Geometry } from "geojson";
import type { ICityMapFeatureProperties } from "~/types/interfaces/city-map";
import type { MapProperties } from "~/types/interfaces/map";
import MapLibreGeographicMap from "~/components/maps/MapLibreGeographicMap.vue";
import { getCityMap } from "~/services/api/city-map";
import { getCountries } from "~/services/api/countries";
import { getWorldGeometry } from "~/services/api/geography";

const config = useRuntimeConfig();
const selectedCountryId = ref<string | null>(null);
const selectedCity = ref<ICityMapFeatureProperties | null>(null);
const { data: cities, status: citiesStatus } = await useAsyncData(
  "maplibre-spike-cities",
  (_nuxtApp, { signal }) => getCityMap(config.public.apiBase, signal),
  { server: false, deep: false },
);
const { data: countries, status: countriesStatus } = await useAsyncData(
  "maplibre-spike-countries",
  (_nuxtApp, { signal }) => getCountries(config.public.apiBase, signal),
  { server: false, deep: false },
);
const { data: world, status: worldStatus } = await useAsyncData<
  FeatureCollection<Geometry, MapProperties>
>(
  "maplibre-spike-world",
  (_nuxtApp, { signal }) => getWorldGeometry(signal),
  { server: false, deep: false },
);
</script>

<template>
  <main class="maplibre-spike-page">
    <ClientOnly>
      <MapLibreGeographicMap
        v-if="citiesStatus === 'success' && countriesStatus === 'success' && worldStatus === 'success' && cities && countries && world"
        :cities="cities"
        :countries="countries"
        :world="world"
        :selected-country-id="selectedCountryId"
        @select-city="selectedCity = $event"
        @select-country="selectedCountryId = $event"
      />
      <p v-if="selectedCity" role="status">
        Selected city: {{ selectedCity.name }} ({{ selectedCity.slug }})
      </p>
      <template #fallback>
        <p role="status">Loading MapLibre demonstration...</p>
      </template>
    </ClientOnly>
  </main>
</template>

<style scoped>
.maplibre-spike-page { padding-inline: 24px; }
@media (max-width: 600px) {
  .maplibre-spike-page { padding-inline: 16px; }
}
</style>
