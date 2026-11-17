<script setup lang="ts">
import type { Country } from "~/types/tripdex";
import { getCountries } from "~/services/api/countries";
import ProgressionDashboard from "~/components/progression/ProgressionDashboard.vue";

const config = useRuntimeConfig();
const { data: countries, error: catalogError, refresh: refreshCatalog } = useLazyAsyncData<Country[]>(
  "atlas-country-catalog",
  (_app, { signal }) => getCountries(config.public.apiBase, signal),
  { server: false, default: () => [] },
);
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
