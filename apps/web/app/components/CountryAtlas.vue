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
import MapLibreGeographicMap from "~/components/maps/MapLibreGeographicMap.vue";
import CityPlaceExploration from "~/components/CityPlaceExploration.vue";

const props = defineProps<{ country: Country | null }>();
const config = useRuntimeConfig();
const api = useTripdexApi();
const auth = useAuth();
const countryId = computed<string | null>(() => props.country?.id ?? null);
const authenticated = computed(() => auth.status.value === "authenticated");
const { cities: mapCatalogCities, failed: mapCitiesFailed } = useCountryAtlasMapCities(
  countryId,
  config.public.apiBase,
);
const { cities: catalogCities, loading, failed, reload } = useCountryCities(
  countryId,
  config.public.apiBase,
);
const { data: world, error: worldError, refresh: refreshWorld } = await useAsyncData<FeatureCollection<Geometry, MapProperties>>(
  "country-atlas-world",
  (_nuxtApp, { signal }) => getWorldGeometry(signal),
  { server: false },
);
const {
  visits: ownerVisits,
  loading: ownerLoading,
  failed: ownerFailed,
  reload: reloadOwnerVisits,
} = useCountryAtlasOwnerVisits(countryId, authenticated, api);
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
        <MapLibreGeographicMap
          v-if="world"
          :map-context="EGeographicMapContext.CountryAtlas"
          :cities="mapCities"
          :countries="[country]"
          :world="world"
          :selected-country-id="country.id"
          @select-city="selectCity($event.id)"
        />
        <div v-else class="country-atlas-map-state" :role="worldError ? 'alert' : 'status'">
          <template v-if="worldError">
            Impossible de charger la carte.
            <button class="text-button" type="button" @click="refreshWorld()">Réessayer</button>
          </template>
          <template v-else>La carte prend forme…</template>
        </div>
      </ClientOnly>
      <p v-if="mapCitiesFailed" class="muted" role="status">Les repères de villes sont momentanément indisponibles sur la carte.</p>
      <section v-if="authenticated" class="country-atlas-personal" aria-labelledby="my-exploration-title">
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
          <ul class="visited-city-list" aria-label="Villes visitées">
            <li v-for="city in visitedCityCards" :key="city.id">
              <button
                class="visited-city-card"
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
                <span class="visited-city-name">{{ city.name ?? "Ville visitée" }}</span>
              </button>
              <a
                v-if="city.image && !failedCityImages[city.id]"
                class="visited-city-attribution"
                :href="city.image.attributionUrl"
                :title="city.image.attributionText"
                target="_blank"
                rel="noreferrer"
              >{{ city.image.attributionText }}</a>
            </li>
          </ul>
        </template>
        <p v-else class="muted">Aucune ville explicitement visitée n'est encore enregistrée pour ce pays.</p>
      </section>
      <section ref="cityExplorer" class="country-atlas-cities" aria-labelledby="country-atlas-cities-title">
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
        <CityPlaceExploration :city="selectedCity" />
      </section>
    </template>
  </section>
</template>

<style scoped>
.country-atlas-map-state {
  display: grid;
  min-height: clamp(400px, 48vh, 480px);
  place-items: center;
  padding: 24px;
  text-align: center;
}
.country-atlas-personal,
.country-atlas-cities {
  margin-top: 28px;
}
.country-atlas-personal h3,
.country-atlas-cities h3 {
  margin: 0 0 8px;
}
.country-atlas-cities .muted { margin: 8px 0 12px; }
.country-city-selector { max-width: 420px; }
.visited-city-count { margin: 0 0 12px; color: rgb(var(--v-theme-muted)); font-size: 14px; }
.visited-city-list { display: grid; grid-auto-flow: column; grid-auto-columns: 168px; gap: 12px; margin: 0; padding: 0 0 6px; overflow-x: auto; list-style: none; }
.visited-city-card { display: block; width: 100%; padding: 0; border: 0; background: none; color: rgb(var(--v-theme-ink)); cursor: pointer; text-align: left; }
.visited-city-card:disabled { cursor: default; }
.visited-city-card:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 3px; border-radius: 8px; }
.visited-city-visual { position: relative; display: grid; height: 108px; place-items: center; border-radius: 9px; background: linear-gradient(145deg, rgba(var(--v-theme-primary), 0.11), rgba(var(--v-theme-primary), 0.04)); color: rgb(var(--v-theme-primary)); }
.visited-city-photo { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; object-fit: cover; }
.visited-city-check { position: absolute; z-index: 1; right: 8px; top: 8px; display: grid; width: 28px; height: 28px; place-items: center; border: 2px solid rgb(var(--v-theme-surface)); border-radius: 50%; background: #6d9479; color: white; }
.visited-city-attribution { display: block; max-width: 168px; margin-top: 5px; overflow: hidden; color: rgb(var(--v-theme-muted)); font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
.visited-city-name { display: block; margin-top: 7px; font-size: 14px; font-weight: 650; line-height: 1.3; overflow-wrap: anywhere; }
@media (max-width: 600px) {
  .visited-city-attribution { max-width: 150px; }
  .country-atlas-map-state { min-height: clamp(300px, 40svh, 360px); }
  .visited-city-list { grid-auto-columns: 150px; }
}
</style>
