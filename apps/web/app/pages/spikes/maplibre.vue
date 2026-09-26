<script setup lang="ts">
import type { FeatureCollection, Geometry } from "geojson";
import type { MapProperties } from "~/types/interfaces/map";
import cities from "../../../../api/src/prisma/data/cities.json";
import countries from "../../../../api/src/prisma/data/countries.json";
import MapLibreGeographySpike from "~/components/spikes/MapLibreGeographySpike.vue";
import { getWorldGeometry } from "~/services/api/geography";

// Direct catalog imports are limited to this removable spike. Production needs a
// backend geographic data contract, preferably country- or viewport-scoped.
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
      <MapLibreGeographySpike
        v-if="worldStatus === 'success' && world"
        :cities="cities"
        :countries="countries"
        :world="world"
      />
      <template #fallback>
        <p role="status">Chargement du démonstrateur MapLibre…</p>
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
