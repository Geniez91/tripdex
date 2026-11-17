<script setup lang="ts">
import type { FeatureCollection, Geometry } from "geojson";
import {
  EGeographicMapContext,
  type MapProperties,
} from "~/types/interfaces/map";
import type { Country } from "~/types/tripdex";
import {
  mergeCountryAtlasCities,
  reconcileCountryAtlasSelection,
  visitedCountryCityCards,
} from "~/services/countryAtlasCities";
import { getWorldGeometry } from "~/services/api/geography";
import CountryPersonalHistory from "~/components/CountryPersonalHistory.vue";
import CityPlaceExploration from "~/components/CityPlaceExploration.vue";

const MapLibreGeographicMap = defineAsyncComponent(() => import("~/components/maps/MapLibreGeographicMap.vue"));
const props = defineProps<{ country: Country | null }>();
const config = useRuntimeConfig();
const api = useTripdexApi();
const auth = useAuth();
const countryId = computed<string | null>(() => props.country?.id ?? null);
const authenticated = computed(() => auth.status.value === "authenticated");
const ownerId = computed(() => authenticated.value ? auth.profile.value?.id : undefined);
const { cities: mapCatalogCities, failed: mapCitiesFailed } = useCountryAtlasMapCities(
  countryId,
  config.public.apiBase,
);
const { cities: catalogCities, loading, failed, reload } = useCountryCities(
  countryId,
  config.public.apiBase,
);
const { data: world, error: worldError, refresh: refreshWorld } = useLazyAsyncData<FeatureCollection<Geometry, MapProperties>>(
  "country-atlas-world",
  (_nuxtApp, { signal }) => getWorldGeometry(signal),
  { server: false },
);
const {
  visits: ownerVisits,
  loading: ownerLoading,
  failed: ownerFailed,
  reload: reloadOwnerVisits,
} = useCountryAtlasOwnerVisits(countryId, ownerId, api);
const mapModuleReady = ref(false);
const selectedCityId = ref<string | null>(null);
const selectedCity = computed(() => catalogCities.value.find((city) => city.id === selectedCityId.value) ?? null);
const visitedCityCards = computed(() => visitedCountryCityCards(ownerVisits.value, catalogCities.value));
const failedCityImages = ref<Record<string, boolean>>({});
const cityExplorer = ref<HTMLElement | null>(null);

const atlasCities = computed(() =>
  mergeCountryAtlasCities(mapCatalogCities.value, ownerVisits.value),
);
const mapCities = computed(() => atlasCities.value);

watch(countryId, () => {
  selectedCityId.value = null;
  failedCityImages.value = {};
});
watch(catalogCities, (nextCities) => {
  if (!loading.value) selectedCityId.value = reconcileCountryAtlasSelection(selectedCityId.value, nextCities);
});

function selectCity(cityId: string): void {
  selectedCityId.value = cityId;
}

function markCityImageFailed(cityId: string): void {
  failedCityImages.value[cityId] = true;
}

async function openVisitedCity(cityId: string): Promise<void> {
  if (!catalogCities.value.some((city) => city.id === cityId)) return;
  selectCity(cityId);
  await nextTick();
  cityExplorer.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}
</script>

<template>
  <section class="country-atlas" aria-live="polite">
    <p v-if="!country" class="muted">Choisissez un pays pour explorer ses villes.</p>
    <template v-else>
      <ClientOnly>
        <Suspense v-if="world" @resolve="mapModuleReady = true">
          <MapLibreGeographicMap
            :map-context="EGeographicMapContext.CountryAtlas"
            :cities="mapCities"
            :countries="[country]"
            :world="world"
            :selected-country-id="country.id"
            @select-city="selectCity($event.id)"
          />
        </Suspense>
        <div v-if="!world || !mapModuleReady" class="country-atlas-map-state" :role="worldError ? 'alert' : 'status'">
          <template v-if="worldError">
            Impossible de charger la carte.
            <button class="text-button" type="button" @click="refreshWorld()">Réessayer</button>
          </template>
          <template v-else>La carte prend forme…</template>
        </div>
      </ClientOnly>
      <p v-if="mapCitiesFailed" class="muted" role="status">Les repères de villes sont momentanément indisponibles sur la carte.</p>
      <section v-if="authenticated" class="country-atlas-personal country-atlas-section mt-6 mt-md-10 pt-6 pt-md-8" aria-labelledby="my-exploration-title">
        <h3 id="my-exploration-title">Mon exploration</h3>
        <p v-if="ownerLoading" class="muted" role="status">
          Chargement de vos villes visitées…
        </p>
        <p v-else-if="ownerFailed" class="muted" role="status">
          Vos villes visitées ne sont pas disponibles pour le moment.
          <button class="text-button" type="button" @click="reloadOwnerVisits()">Réessayer</button>
        </p>
        <template v-else-if="ownerVisits?.length">
          <p class="visited-city-count">{{ ownerVisits.length }} {{ ownerVisits.length === 1 ? "ville visitée" : "villes visitées" }}</p>
          <VRow tag="ul" class="visited-city-list ma-0 pa-0" density="comfortable" aria-label="Villes visitées">
            <VCol v-for="city in visitedCityCards" :key="city.id" tag="li" cols="12" sm="6" lg="4" class="d-flex">
              <div class="visited-city-card">
                <button
                  class="visited-city-action"
                  type="button"
                  :disabled="!city.name"
                  :aria-label="city.name ? `Explorer ${city.name}, ville visitée` : 'Ville visitée, nom indisponible'"
                  @click="openVisitedCity(city.id)"
                >
                  <span class="visited-city-visual" aria-hidden="true">
                    <img
                      v-if="city.image && !failedCityImages[city.id]"
                      class="visited-city-photo"
                      :src="city.image.thumbnailUrl"
                      alt=""
                      loading="lazy"
                      @error="markCityImageFailed(city.id)"
                    >
                    <VIcon v-else icon="mdi-city-variant-outline" size="38" />
                    <span class="visited-city-check"><VIcon icon="mdi-check" size="19" /></span>
                  </span>
                  <span class="visited-city-details">
                    <span class="visited-city-name" :title="city.name ?? undefined">{{ city.name ?? "Ville visitée" }}</span>
                    <span class="visited-city-status">Visitée</span>
                  </span>
                </button>
                <a
                  v-if="city.image && !failedCityImages[city.id]"
                  class="visited-city-attribution"
                  :href="city.image.attributionUrl"
                  :title="city.image.attributionText"
                  target="_blank"
                  rel="noreferrer"
                >
                  <span class="visited-city-credit">Photo : {{ city.image.attributionText }}</span>
                  <VIcon icon="mdi-arrow-top-right" size="12" aria-hidden="true" />
                </a>
              </div>
            </VCol>
          </VRow>
        </template>
        <p v-else class="muted country-exploration-empty">Aucune ville explicitement visitée n'est encore enregistrée pour ce pays.</p>
        <CountryPersonalHistory
          v-if="auth.profile.value && countryId"
          :key="auth.profile.value.id + ':' + countryId"
          :country-id="countryId"
        />
      </section>
      <section ref="cityExplorer" class="country-atlas-cities country-atlas-section mt-6 mt-md-10 pt-6 pt-md-8" aria-labelledby="country-atlas-cities-title">
        <h3 id="country-atlas-cities-title">Explorer les villes</h3>
        <p class="muted">Choisissez une ville pour découvrir ses lieux, sans l’ajouter à votre carnet.</p>
        <p v-if="loading" class="muted" role="status">Chargement des villes de {{ country.name }}…</p>
        <div v-else-if="failed" class="feedback error" role="alert">
          Impossible de charger les villes.
          <button class="text-button" type="button" @click="reload()">Réessayer</button>
        </div>
        <p v-else-if="!catalogCities.length" class="muted" role="status">Aucune ville disponible pour {{ country.name }}.</p>
        <VAutocomplete
          v-else
          v-model="selectedCityId"
          :items="catalogCities"
          item-title="name"
          item-value="id"
          label="Rechercher une ville"
          placeholder="Choisir une ville"
          clearable
          hide-details
          density="comfortable"
          variant="outlined"
          class="country-city-selector"
        />
        <TripdexPreferenceActions v-if="selectedCity" :key="selectedCity.id" kind="cities" :entity-id="selectedCity.id"
          :eligibility="ownerLoading || ownerFailed || !ownerVisits ? 'unknown' : ownerVisits.some(city => city.cityId === selectedCity?.id) ? 'visited' : 'unvisited'" />
        <CityPlaceExploration :city="selectedCity" />
      </section>
    </template>
  </section>
</template>

<style scoped>
.country-atlas-map-state {
  display: grid;
  min-height: clamp(400px, 48vh, 480px);
  background: rgba(var(--v-theme-outline), 0.16);
  box-shadow: inset 0 0 0 1px rgb(var(--v-theme-outline));
  color: rgb(var(--v-theme-muted));
  place-items: center;
  padding: 24px;
  text-align: center;
}
.country-atlas-section {
  border-top: 1px solid rgb(var(--v-theme-outline));
}
.country-atlas-personal h3,
.country-atlas-cities h3 {
  margin: 0 0 8px;
  font: 600 clamp(22px, 2.5vw, 28px)/1.2 Georgia, serif;
}
.country-atlas-cities .muted { margin: 8px 0 12px; }
.country-exploration-empty { margin: 0; padding: 12px 16px; border-inline-start: 2px solid rgb(var(--v-theme-outline)); background: rgb(var(--v-theme-surface)); }
.country-city-selector { max-width: 420px; }
.visited-city-count { margin: 0 0 12px; color: rgb(var(--v-theme-muted)); font-size: 14px; }
.visited-city-list { list-style: none; }
.visited-city-card {
  display: grid;
  width: 100%;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  grid-template-rows: auto 29px;
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-ink), 0.12);
  border-radius: 12px;
  background: rgb(var(--v-theme-surface));

}
.visited-city-action {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: rgb(var(--v-theme-ink));
  cursor: pointer;
  text-align: left;
}
.visited-city-action:disabled { cursor: default; }
.visited-city-action:not(:disabled):hover .visited-city-name { color: rgb(var(--v-theme-primary)); }
.visited-city-action:focus-visible,
.visited-city-attribution:focus-visible {
  position: relative;
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: -2px;
}
.visited-city-visual {
  position: relative;
  display: grid;
  aspect-ratio: 16 / 10;
  place-items: center;
  background: linear-gradient(145deg, rgba(var(--v-theme-primary), 0.11), rgba(var(--v-theme-primary), 0.04));
  color: rgb(var(--v-theme-primary));
}
.visited-city-photo { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.visited-city-check { position: absolute; z-index: 1; right: 8px; top: 8px; display: grid; width: 28px; height: 28px; place-items: center; border: 2px solid rgb(var(--v-theme-surface)); border-radius: 50%; background: rgb(var(--v-theme-visited)); color: rgb(var(--v-theme-on-visited)); }
.visited-city-details { display: grid; gap: 3px; padding: 10px 12px 8px; }
.visited-city-name,
.visited-city-credit { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.visited-city-name { font-size: 18px; font-weight: 700; line-height: 1.3; }
.visited-city-status { color: rgb(var(--v-theme-muted)); font-size: 12px; }
.visited-city-attribution {
  display: flex;
  min-height: 28px;
  align-items: center;
  gap: 3px;
  padding: 0 12px;
  border-top: 1px solid rgba(var(--v-theme-ink), 0.08);
  color: rgb(var(--v-theme-muted));
  font-size: 11px;
  text-decoration: none;
}
.visited-city-attribution:hover { text-decoration: underline; }
.visited-city-attribution .v-icon { flex-shrink: 0; }
@media (max-width: 600px) {
  .country-atlas-map-state { min-height: clamp(300px, 40svh, 360px); }
}
</style>
