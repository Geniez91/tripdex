<script setup lang="ts">
import type { FeatureCollection, Geometry } from "geojson";
import type { ICityMapResponse } from "~/types/interfaces/city-map";
import type { MapProperties } from "~/types/interfaces/map";
import type { Country } from "~/types/tripdex";
import {
  mergeCountryAtlasCities,
  reconcileCountryAtlasSelection,
} from "~/services/countryAtlasCities";
import { getWorldGeometry } from "~/services/api/geography";
import MapLibreGeographicMap from "~/components/maps/MapLibreGeographicMap.vue";

const props = defineProps<{ country: Country | null }>();
const config = useRuntimeConfig();
const api = useTripdexApi();
const auth = useAuth();
const countryId = computed<string | null>(() => props.country?.id ?? null);
const authenticated = computed(() => auth.status.value === "authenticated");
const { cities, loading, failed, reload } = useCountryCities(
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

const atlasCities = computed(() =>
  mergeCountryAtlasCities(cities.value, ownerVisits.value),
);
const mapCities = computed<ICityMapResponse[]>(() =>
  atlasCities.value.flatMap((city) =>
    typeof city.latitude === "number" && typeof city.longitude === "number"
      ? [{
          id: city.id,
          countryId: city.countryId,
          name: city.name,
          slug: city.slug,
          latitude: city.latitude,
          longitude: city.longitude,
        }]
      : [],
  ),
);

watch(countryId, () => {
  selectedCityId.value = null;
});
watch(atlasCities, (nextCities) => {
  selectedCityId.value = reconcileCountryAtlasSelection(
    selectedCityId.value,
    nextCities,
  );
});

function selectCity(cityId: string): void {
  selectedCityId.value = cityId;
}
</script>

<template>
  <section class="country-atlas" aria-live="polite">
    <p v-if="!country" class="muted">
      Choisissez un pays pour voir les villes prises en charge.
    </p>
    <template v-else>
      <ClientOnly>
        <MapLibreGeographicMap
          v-if="world"
          country-atlas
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
      <p v-if="loading" class="muted" role="status">
        Chargement des villes prises en charge pour {{ country.name }}…
      </p>
      <div v-else-if="failed" class="feedback error" role="alert">
        Impossible de charger les villes prises en charge.
        <button class="text-button" type="button" @click="reload()">
          Réessayer
        </button>
      </div>
      <p v-else-if="!atlasCities.length" class="muted" role="status">
        Aucune ville prise en charge n'est actuellement disponible pour
        {{ country.name }}.
      </p>
      <template v-else>
        <section v-if="authenticated" class="country-atlas-personal" aria-labelledby="my-exploration-title">
          <h3 id="my-exploration-title">Mon exploration</h3>
          <p v-if="ownerLoading" class="muted" role="status">
            Chargement de vos villes visitées…
          </p>
          <p v-else-if="ownerFailed" class="muted" role="status">
            Vos villes visitées ne sont pas disponibles pour le moment.
            <button class="text-button" type="button" @click="reloadOwnerVisits()">Réessayer</button>
          </p>
          <p v-else-if="ownerVisits?.length" class="muted">
            {{ ownerVisits.length === 1 ? "Une ville explicitement visitée est enregistrée ici." : ownerVisits.length + " villes explicitement visitées sont enregistrées ici." }}
          </p>
          <p v-else class="muted">Aucune ville explicitement visitée n'est encore enregistrée pour ce pays.</p>
        </section>
        <section class="country-atlas-cities" aria-labelledby="country-atlas-cities-title">
          <h3 id="country-atlas-cities-title">Villes prises en charge</h3>
          <ul class="country-atlas-list" aria-label="Villes prises en charge">
            <li v-for="city in atlasCities" :key="city.id">
              <button
                type="button"
                :class="{ selected: selectedCityId === city.id, visited: city.visitCount !== undefined }"
                :aria-pressed="selectedCityId === city.id"
                @click="selectCity(city.id)"
              >
                <span>{{ city.name }}</span>
                <small v-if="city.visitCount !== undefined">
                  Visitée{{ city.visitCount > 1 ? ` · ${city.visitCount} voyages` : "" }}
                </small>
              </button>
            </li>
          </ul>
        </section>
      </template>
    </template>
  </section>
</template>

<style scoped>
.country-atlas-map-state {
  display: grid;
  min-height: clamp(560px, 74vh, 920px);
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
.country-atlas-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px;
  padding: 0;
  margin: 16px 0 0;
  list-style: none;
}
.country-atlas-list button {
  width: 100%;
  display: flex;
  justify-content: space-between;
  gap: 12px;
  text-align: left;
  border: 1px solid rgb(var(--v-theme-outline));
  background: rgb(var(--v-theme-surface));
  border-radius: 7px;
  padding: 10px;
}
.country-atlas-list button.selected {
  border-color: rgb(var(--v-theme-primary));
  box-shadow: 0 0 0 2px rgba(var(--v-theme-primary), 0.15);
}
.country-atlas-list button.visited small {
  color: rgb(var(--v-theme-primary));
  font-weight: 650;
}
@media (max-width: 600px) {
  .country-atlas-map-state { min-height: clamp(440px, 66svh, 640px); }
}
</style>