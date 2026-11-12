<script setup lang="ts">
import type { Country } from "~/types/tripdex";
import type { MapCountryAppearance } from "~/types/interfaces/map";
const props = defineProps<{
  countries: Country[];
  visitedIso3: string[];
  loading: boolean;
  available: boolean;
}>();
const { data: residence } = useResidence();
const home = computed(() => residence.value?.residenceCountry ?? null);
const selectedIso3 = ref<string | null>(null);
const visitedCountry = computed(() => {
  const iso3 = selectedIso3.value;
  if (!props.available || props.loading || !iso3 || !props.visitedIso3.includes(iso3)) return null;
  return props.countries.find((country) => country.iso3 === iso3) ?? null;
});
const residenceColor = "#B97864";
const appearances = computed<Record<string, MapCountryAppearance>>(() => {
  const visited = new Set(props.visitedIso3);
  return Object.fromEntries(props.countries.map(country => {
    const isHome = country.id === home.value?.id;
    const visitLabel = visited.has(country.iso3) ? "Visité" : "À découvrir";
    return [country.iso3, {
      fill: isHome ? residenceColor : visited.has(country.iso3)
        ? "rgb(var(--v-theme-map-visited))" : "rgb(var(--v-theme-map-land))",
      description: isHome ? `Ton pays de résidence · ${visitLabel}` : visitLabel,
    }];
  }));
});
</script>
<template>
  <WorldMap class="personal-map" :countries="countries" :visited-iso3="visitedIso3"
    :loading="loading" :available="available" :appearances="appearances"
    @select="selectedIso3 = $event">
    <template #legend>
      <div class="map-legend">
        <span><i aria-hidden="true" />À découvrir</span>
        <span><i class="legend-visited" aria-hidden="true" />Visité</span>
        <span v-if="home"><i :style="{ background: residenceColor }" aria-hidden="true" />Résidence · {{ home.name }}</span>
      </div>
    </template>
    <template #country-details>
      <div v-if="available && !loading && visitedIso3.length" class="personal-map-history">
        <NuxtLink
          v-if="visitedCountry"
          :to="`/countries/${visitedCountry.slug}`"
          class="personal-map-history-link"
        >Voir mon exploration · {{ visitedCountry.name }}</NuxtLink>
        <p v-else>Sélectionnez un pays visité pour retrouver vos voyages.</p>
      </div>
    </template>
  </WorldMap>
</template>
<style scoped>
/* Keep residence identifiable even when the same country is also visited. */
.personal-map :deep(.map-country.customized),
.personal-map :deep(.map-marker.customized) { fill: var(--country-fill); }
.map-legend { flex-wrap: wrap; }
.personal-map-history { padding: 4px 8px 0; font-size: 13px; }
.personal-map-history p { margin: 0; padding-block: 12px; color: rgb(var(--v-theme-muted)); }
.personal-map-history-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: rgb(var(--v-theme-primary));
  overflow-wrap: anywhere;
}
.personal-map-history-link:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
</style>
