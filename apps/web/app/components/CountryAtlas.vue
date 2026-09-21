<script setup lang="ts">
import type { Country } from "~/types/tripdex";
import {
  mergeCountryAtlasCities,
  reconcileCountryAtlasSelection,
} from "~/services/countryAtlasCities";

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
      <p v-if="loading" class="muted" role="status">
        Chargement des villes prises en charge pour {{ country.name }}&hellip;
      </p>
      <div v-else-if="failed" class="feedback error" role="alert">
        Impossible de charger les villes prises en charge.
        <button class="text-button" type="button" @click="reload()">
          R&eacute;essayer
        </button>
      </div>
      <p v-else-if="!atlasCities.length" class="muted" role="status">
        Aucune ville prise en charge n&apos;est actuellement disponible pour
        {{ country.name }}.
      </p>
      <template v-else>
        <WorldMap
          :countries="[country]"
          :visited-iso3="[]"
          :loading="false"
          :available="true"
          :selected-iso3="country.iso3"
          zoomable
        >
          <template #annotations="{ projectCoordinates }">
            <CountryAtlasCityMarkers
              :cities="atlasCities"
              :selected-city-id="selectedCityId"
              :project-coordinates="projectCoordinates"
              @select="selectCity"
            />
          </template>
          <template #legend>
            <div class="map-legend">
              <span
                ><i class="atlas-supported" aria-hidden="true" />Ville prise en
                charge</span
              >
              <span v-if="ownerVisits"
                ><i class="atlas-visited" aria-hidden="true" />Ville
                visit&eacute;e</span
              >
            </div>
          </template>
        </WorldMap>
        <section v-if="authenticated" class="country-atlas-personal" aria-labelledby="my-exploration-title">
          <h3 id="my-exploration-title">Mon exploration</h3>
          <p v-if="ownerLoading" class="muted" role="status">
            Chargement de vos villes visit&eacute;es&hellip;
          </p>
          <p v-else-if="ownerFailed" class="muted" role="status">
            Vos villes visit&eacute;es ne sont pas disponibles pour le moment.
            <button class="text-button" type="button" @click="reloadOwnerVisits()">R&eacute;essayer</button>
          </p>
          <p v-else-if="ownerVisits?.length" class="muted">
            {{ ownerVisits.length === 1 ? "Une ville explicitement visit&eacute;e est enregistr&eacute;e ici." : ownerVisits.length + " villes explicitement visit&eacute;es sont enregistr&eacute;es ici." }}
          </p>
          <p v-else class="muted">Aucune ville explicitement visit&eacute;e n&apos;est encore enregistr&eacute;e pour ce pays.</p>
        </section>
        <section class="country-atlas-cities" aria-labelledby="country-atlas-cities-title">
          <h3 id="country-atlas-cities-title">Villes</h3>
          <ul class="country-atlas-list" aria-label="Villes prises en charge">
          <li v-for="city in atlasCities" :key="city.id">
            <button
              type="button"
              :class="{
                selected: selectedCityId === city.id,
                visited: city.visitCount !== undefined,
              }"
              :aria-pressed="selectedCityId === city.id"
              @click="selectCity(city.id)"
            >
              <span>{{ city.name }}</span>
              <small v-if="city.visitCount !== undefined">
                Visit&eacute;e{{
                  city.visitCount > 1
                    ? ` &middot; ${city.visitCount} voyages`
                    : ""
                }}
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
.country-atlas-personal,
.country-atlas-cities {
  margin-top: 18px;
}
.country-atlas-personal h3,
.country-atlas-cities h3 {
  margin: 0 0 8px;
}
.country-atlas-list {
  display: grid;
  gap: 6px;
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
.atlas-supported,
.atlas-visited {
  display: inline-block;
  width: 9px;
  height: 9px;
  transform: rotate(45deg);
  border: 1px solid rgb(var(--v-theme-primary));
}
.atlas-supported {
  background: rgb(var(--v-theme-surface));
}
.atlas-visited {
  background: rgb(var(--v-theme-primary));
}
</style>
