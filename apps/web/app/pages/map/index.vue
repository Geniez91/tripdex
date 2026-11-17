<script setup lang="ts">
import type { Country } from "~/types/tripdex";
import { getCountries } from "~/services/api/countries";
import ProgressionDashboard from "~/components/progression/ProgressionDashboard.vue";
import TravelStamp from "~/components/journal/TravelStamp.vue";

const config = useRuntimeConfig();
const { data: countries, error: catalogError, refresh: refreshCatalog } = useLazyAsyncData<Country[]>(
  "atlas-country-catalog",
  (_app, { signal }) => getCountries(config.public.apiBase, signal),
  { server: false, default: () => [] },
);
const { owner, visitedCountries, loading, status, error, refresh } = useAtlasVisitedCountries();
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
    <ClientOnly>
      <section v-if="owner" class="mt-8 mt-md-12" aria-labelledby="atlas-passport-title">
        <div class="passport-preview d-flex flex-column flex-md-row align-md-center justify-space-between ga-5 pa-4 pa-sm-6">
          <div>
            <h2 id="atlas-passport-title">Mon passeport</h2>
            <p v-if="loading" role="status">Chargement des tampons…</p>
            <p v-else-if="error" role="status">Tes tampons sont momentanément indisponibles.</p>
            <p v-else-if="!visitedCountries.length">Ton passeport attend son premier voyage.</p>
            <p v-else>{{ visitedCountries.length }} {{ visitedCountries.length === 1 ? "tampon collecté" : "tampons collectés" }}</p>
            <NuxtLink to="/map/passport" class="passport-open mt-2" :prefetch="false">
              Ouvrir mon passeport <VIcon icon="mdi-arrow-right" size="16" aria-hidden="true" />
            </NuxtLink>
          </div>
          <ul v-if="!loading && !error && visitedCountries.length" class="passport-stamps d-flex flex-wrap ga-3" aria-label="Aperçu des tampons">
            <li v-for="(country, index) in visitedCountries.slice(0, 3)" :key="country.id"
              :class="{ 'd-none d-sm-block': index === 2 }">
              <TravelStamp :destination="country.name" :seed="country.iso2" />
            </li>
          </ul>
        </div>
      </section>
    </ClientOnly>
  </div>
</template>
<style scoped>
.passport-preview { border-block: 1px solid rgb(var(--v-theme-outline)); }
.passport-preview h2 { font: 600 1.6rem Georgia, serif; }
.passport-preview p { margin-top: 0.35rem; color: rgb(var(--v-theme-muted)); }
.passport-stamps { list-style: none; padding: 0; }
.passport-open {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 44px;
  color: rgb(var(--v-theme-primary));
}
.passport-open:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
</style>