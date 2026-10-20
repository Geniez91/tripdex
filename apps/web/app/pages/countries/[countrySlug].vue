<script setup lang="ts">
import type { Country } from "~/types/tripdex";
import { getCountries } from "~/services/api/countries";
import CountryAtlasExperience from "~/components/CountryAtlasExperience.vue";
const config = useRuntimeConfig();
const route = useRoute();
const { data: countries } = await useAsyncData<Country[]>(
  "country-atlas-countries",
  (_nuxtApp, { signal }) => getCountries(config.public.apiBase, signal),
  { default: () => [] },
);
const country = computed(() => countries.value.find((item) => item.slug === route.params.countrySlug));
if (!country.value) showError(createError({ statusCode: 404, statusMessage: "Country not found" }));
</script>
<template><main class="country-atlas-page"><NuxtLink to="/">← World Explorer</NuxtLink><CountryAtlasExperience v-if="country" :country="country" /></main></template>
<style scoped>.country-atlas-page { padding: 28px 0 48px; } .country-atlas-page > a { margin-left:20px; color:rgb(var(--v-theme-primary)); font-weight:650; }</style>
