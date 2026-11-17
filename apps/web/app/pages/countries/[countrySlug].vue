<script setup lang="ts">
import type { Country } from "~/types/tripdex";
import { getCountries } from "~/services/api/countries";
import CountryAtlasExperience from "~/components/CountryAtlasExperience.vue";

const config = useRuntimeConfig();
const route = useRoute();
const { data: explorerCountries } = useNuxtData<Country[]>("explorer-countries");
const {
  data: countries,
  status,
  refresh,
} = useLazyAsyncData<Country[]>(
  "country-atlas-countries",
  (_nuxtApp, { signal }) => {
    const catalog = explorerCountries.value;
    return catalog?.some(item => item.slug === route.params.countrySlug)
      ? Promise.resolve(catalog)
      : getCountries(config.public.apiBase, signal);
  },
  { server: false },
);
const country = computed(() =>
  (countries.value ?? explorerCountries.value)?.find(item => item.slug === route.params.countrySlug),
);

watch([country, status, () => route.params.countrySlug], ([resolved, state]) => {
  if (!resolved && state === "success") {
    showError(createError({ statusCode: 404, statusMessage: "Country not found" }));
  }
}, { immediate: true });
</script>

<template>
  <main class="country-atlas-page">
    <NuxtLink to="/">← World Explorer</NuxtLink>
    <CountryAtlasExperience v-if="country" :key="country.id" :country="country" />
    <div v-else-if="status === 'error'" class="country-entry-state">
      <p role="alert">Impossible de charger ce pays pour le moment.</p>
      <VBtn variant="text" color="primary" @click="refresh()">Réessayer</VBtn>
    </div>
    <div v-else class="country-entry-state" role="status">
      <VSkeletonLoader type="heading" aria-hidden="true" />
      <p>Ouverture du pays…</p>
    </div>
  </main>
</template>

<style scoped>
.country-atlas-page { padding: 28px 0 48px; }
.country-atlas-page > a { margin-left: 20px; color: rgb(var(--v-theme-primary)); font-weight: 650; }
.country-entry-state { margin: 24px 20px; }
.country-entry-state :deep(.v-skeleton-loader) {
  max-inline-size: 18rem;
  background: transparent;
}
</style>
