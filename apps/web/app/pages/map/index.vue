<script setup lang="ts">
import ProgressionDashboard from "~/components/progression/ProgressionDashboard.vue";

const { data: countries, error: catalogError, refresh: refreshCatalog } = useCountryCatalog();
const { visitedCountries, loading, status, error, refresh } = useAtlasVisitedCountries();
const visitedIso3 = computed(() => visitedCountries.value.map(country => country.iso3));
</script>

<template>
  <div>
    <p v-if="catalogError" role="alert">
      Impossible de charger le référentiel des pays.
      <button class="text-button" type="button" @click="refreshCatalog()">Réessayer</button>
    </p>
    <ProgressionDashboard
      :countries="countries"
      :visited-iso3="visitedIso3"
      :map-loading="loading || (!countries.length && !catalogError)"
      :map-available="status === 'success' && countries.length > 0"
      :map-error="error ? 'Impossible de récupérer vos pays visités.' : null"
      @retry-map="refresh()"
    />
  </div>
</template>
