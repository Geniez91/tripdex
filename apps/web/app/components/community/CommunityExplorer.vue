<script setup lang="ts">
import type { FeatureCollection, Geometry } from "geojson";
import type { Country } from "~/types/tripdex";
import type { IPlaceDiscoveryCandidate, IPlaceDiscoveryResponse, TPlaceDiscoveryGroup } from "~/types/interfaces/places";
import type { ICityMapFeatureProperties, ICityMapResponse } from "~/types/interfaces/city-map";
import type {
  CommunityCountryStatistics,
  CommunityStatistics,
} from "~/types/interfaces/community";
import type {
  CommunityFlow,
  CommunityMapMode,
} from "~/types/interfaces/community-map";
import {
  EGeographicMapContext,
  type MapCountryAppearance,
  type MapProperties,
} from "~/types/interfaces/map";
import { getCommunityStatistics } from "~/services/api/community";
import {
  communityAppearances,
  isCommunityYear,
  worldFlows,
} from "~/services/communityMap";
import CommunityMapControls from "~/components/community/CommunityMapControls.vue";
import CommunityCountryPreview from "~/components/community/CommunityCountryPreview.vue";
import MapLibreGeographicMap from "~/components/maps/MapLibreGeographicMap.vue";
import { getCityMap } from "~/services/api/city-map";
import { getWorldGeometry } from "~/services/api/geography";
import { getCountryMemories } from "~/services/api/photo-contests";
import type { CountryMemory } from "~/types/interfaces/photo-contests";
import { discoverPlaces } from "~/services/api/places";
const props = defineProps<{
  countries: Country[];
  revision: number;
  selectedCountryIso3: string | null;
}>();
const emit = defineEmits<{ 'update:selected-country-iso3': [iso3: string | null] }>();
const config = useRuntimeConfig();
const api = useTripdexApi();
const { data: memories } = await useAsyncData<CountryMemory[]>("community-memories", () => getCountryMemories(config.public.apiBase), { server: false, default: () => [] });
const { data: cities, error: citiesError, refresh: refreshCities } = await useAsyncData<ICityMapResponse[]>(
  "community-map-cities",
  (_nuxtApp, { signal }) => getCityMap(config.public.apiBase, signal),
  { server: false, default: () => [] },
);
const { data: world, error: worldError, refresh: refreshWorld } = await useAsyncData<FeatureCollection<Geometry, MapProperties>>(
  "community-map-world",
  (_nuxtApp, { signal }) => getWorldGeometry(signal),
  { server: false },
);
const selectedCity = ref<ICityMapFeatureProperties | null>(null);
const cityPlaces = ref<IPlaceDiscoveryResponse | null>(null);
const cityPlacesLoading = ref(false);
const cityPlacesError = ref(false);
const failedPlaceImages = ref<Record<string, boolean>>({});
let cityPlacesController: AbortController | null = null;
const placeGroups: { value: TPlaceDiscoveryGroup; label: string }[] = [
  { value: "sights-landmarks", label: "Sites & monuments" },
  { value: "culture-museums", label: "Culture & musées" },
  { value: "nature-parks", label: "Nature & parcs" },
  { value: "heritage", label: "Patrimoine" },
];
const selectedMemory = ref<CountryMemory | null>(null);
const hoveredIso3 = ref<string | null>(null);
const previewPosition = ref({ left: 12, top: 12 });
const year = ref<number>(new Date().getUTCFullYear());
const mode = ref<CommunityMapMode>("travelers");
const selectedIso3 = computed<string | null>({
  get: () => props.selectedCountryIso3,
  set: (iso3) => emit('update:selected-country-iso3', iso3),
});
const selectedCountryId = computed<string | null>(() =>
  selectedIso3.value
    ? props.countries.find((country) => country.iso3 === selectedIso3.value)?.id ?? null
    : null,
);
const mapStageElement = ref<HTMLElement | null>(null);
const { data, status, error, refresh } =
  await useAsyncData<CommunityStatistics>(
    computed<string>(() => `community-countries-${year.value}`),
    () => getCommunityStatistics(config.public.apiBase, year.value),
    { server: false },
  );
const statistics = computed<CommunityCountryStatistics[]>(() =>
  status.value === "success" ? (data.value?.countries ?? []) : [],
);
const countriesByIso3 = computed<Map<string, CommunityCountryStatistics>>(
  () => new Map(statistics.value.map((item) => [item.country.iso3, item])),
);
const selectedCountry = computed<CommunityCountryStatistics | null>(() =>
  selectedIso3.value
    ? (countriesByIso3.value.get(selectedIso3.value) ?? null)
    : null,
);
const selectedWorldCountry = computed<Country | null>(() =>
  selectedIso3.value ? props.countries.find((country) => country.iso3 === selectedIso3.value) ?? null : null,
);
const hoveredCountry = computed(() =>
  hoveredIso3.value
    ? (props.countries.find((country) => country.iso3 === hoveredIso3.value) ?? null)
    : null,
);
const hoveredStatistics = computed(() =>
  hoveredIso3.value ? (countriesByIso3.value.get(hoveredIso3.value) ?? null) : null,
);
const appearances = computed<Record<string, MapCountryAppearance>>(() =>
  communityAppearances(statistics.value, mode.value, year.value),
);
const inWorldContext = computed<boolean>(() => selectedIso3.value === null);
const flows = computed<CommunityFlow[]>(() =>
  mode.value === "flows" ? worldFlows(statistics.value) : [],
);
const hasTrending = computed<boolean>(() =>
  statistics.value.some((item) => item.trending),
);
watch(
  () => props.revision,
  () => refresh(),
);
function changeYear(value: number): void {
  if (isCommunityYear(value)) year.value = value;
}
function changeMode(value: CommunityMapMode): void {
  mode.value = value;
}
function selectCountry(iso3: string | null): void {
  selectedIso3.value = iso3;
  hoveredIso3.value = null;
}
function selectMapCountry(countryId: string | null): void {
  selectCountry(props.countries.find((country) => country.id === countryId)?.iso3 ?? null);
}
function returnToWorld(): void {
  selectCountry(null);
  selectedCity.value = null;
  selectedMemory.value = null;
}
function placesForGroup(group: TPlaceDiscoveryGroup): IPlaceDiscoveryCandidate[] {
  return (cityPlaces.value?.groups[group] ?? []).slice(0, 3);
}
function markPlaceImageFailed(externalId: string): void {
  failedPlaceImages.value = { ...failedPlaceImages.value, [externalId]: true };
}
async function loadCityPlaces(city: ICityMapFeatureProperties | null): Promise<void> {
  cityPlacesController?.abort();
  cityPlacesController = null;
  cityPlaces.value = null;
  cityPlacesError.value = false;
  failedPlaceImages.value = {};
  if (!city) return;
  const controller = new AbortController();
  cityPlacesController = controller;
  cityPlacesLoading.value = true;
  try {
    cityPlaces.value = await discoverPlaces(api, city.countryId, city.id, controller.signal);
  } catch {
    if (!controller.signal.aborted) cityPlacesError.value = true;
  } finally {
    if (!controller.signal.aborted) cityPlacesLoading.value = false;
  }
}
watch(() => selectedCity.value?.id, () => loadCityPlaces(selectedCity.value));
onBeforeUnmount(() => cityPlacesController?.abort());
function setMapHoveredCountry(
  countryId: string | null,
  point: { clientX: number; clientY: number } | null,
): void {
  setHoveredCountry(
    props.countries.find((country) => country.id === countryId)?.iso3 ?? null,
    point,
  );
}
function setHoveredCountry(
  iso3: string | null,
  point: { clientX: number; clientY: number } | null,
): void {
  hoveredIso3.value = iso3;
  if (!iso3) return;
  const bounds = mapStageElement.value?.getBoundingClientRect();
  if (!bounds || !point) {
    previewPosition.value = { left: 12, top: 12 };
    return;
  }
  previewPosition.value = {
    left: Math.max(8, Math.min(point.clientX - bounds.left + 14, bounds.width - 250)),
    top: Math.max(8, Math.min(point.clientY - bounds.top + 14, bounds.height - 130)),
  };
}
</script>
<template>
  <div class="community-explorer" :data-mode="mode">
    <CommunityMapControls
      :mode="mode"
      :year="year"
      @mode="changeMode"
      @year="changeYear"
    />
    <div class="community-context">
      <p v-if="mode === 'travelers'">
        Les voyages de la communauté en <strong>{{ year }}</strong
        >. Plus la teinte est soutenue, plus le pays accueille de voyageurs.
      </p>
      <p v-else-if="mode === 'trending'">
        Les destinations tendance de la communauté en <strong>{{ year }}</strong
        >.
      </p>
      <p v-else>
        Choisissez une destination pour voir d’où viennent ses voyageurs en
        <strong>{{ year }}</strong
        >.
      </p>
      <VAutocomplete
        :model-value="selectedIso3"
        :items="countries"
        item-title="name"
        item-value="iso3"
        label="Rechercher un pays"
        clearable
        hide-details
        density="compact"
        variant="outlined"
        @update:model-value="selectCountry"
      />
    </div>
    <div class="city-explorer-heading">
      <div>
        <span class="eyebrow">EXPLORATION</span>
        <h2>Explorer les villes</h2>
      </div>
      <p>Sélectionnez une ville sur la carte pour découvrir ses lieux.</p>
    </div>
    <section v-if="selectedWorldCountry" class="country-context" aria-label="Country context">
      <div>
        <span class="eyebrow">COUNTRY</span>
        <strong>{{ selectedWorldCountry.name }}</strong>
        <p>Explore canonical cities and community travel information.</p>
        <NuxtLink :to="`/countries/${selectedWorldCountry.slug}`">Explore {{ selectedWorldCountry.name }} →</NuxtLink>
      </div>
      <button type="button" class="text-button" @click="returnToWorld">Back to World</button>
    </section>
    <div v-if="error" class="feedback error" role="alert">
      Les statistiques de la communauté sont indisponibles.
      <button class="text-button" @click="refresh()">Réessayer</button>
    </div>
    <p
      v-else-if="status === 'success' && mode === 'trending' && !hasTrending"
      class="community-empty"
      role="status"
    >
      Aucun pays tendance pour {{ year }}. La carte reste ouverte à la
      découverte.
    </p>
    <p
      v-else-if="
        status === 'success' &&
        mode === 'flows' &&
        selectedCountry &&
        !flows.length
      "
      class="community-empty"
      role="status"
    >
      Aucune origine disponible pour cette destination. Aucun flux à tracer.
    </p>
    <div class="country-explorer-layout">
      <div ref="mapStageElement" class="country-map-stage">
        <ClientOnly>
          <MapLibreGeographicMap
            v-if="world"
            :cities="cities"
            :countries="countries"
            :world="world"
            :selected-country-id="selectedCountryId"
            :country-appearances="appearances"
            :community-memories="memories"
            :world-flows="flows"
            :map-context="EGeographicMapContext.WorldExplorer"
            @select-city="selectedCity = $event"
            @select-memory="selectedMemory = $event"
            @select-country="selectMapCountry"
            @hover-country="setMapHoveredCountry"
          />
          <div v-else class="map-placeholder" :role="worldError ? 'alert' : 'status'">
            <template v-if="worldError">
              Impossible de charger la carte.
              <button class="text-button" @click="refreshWorld()">Reessayer</button>
            </template>
            <template v-else>La carte prend forme...</template>
          </div>
        </ClientOnly>
        <p v-if="citiesError" class="community-empty" role="status">
          Les villes ne sont pas disponibles pour le moment. L'exploration des pays reste accessible.
          <button class="text-button" @click="refreshCities()">Reessayer</button>
        </p>
        <p v-if="selectedCity" class="community-empty" role="status">
          Ville canonique selectionnee : {{ selectedCity.name }} ({{ selectedCity.slug }})
        </p>
        <p v-if="mode === 'flows'" class="community-empty" role="status">
          Les flux communautaires ne sont pas affiches sur cette carte pour le moment.
        </p>
        <CommunityCountryPreview
          v-if="hoveredCountry"
          class="country-preview-position"
          :style="{ left: `${previewPosition.left}px`, top: `${previewPosition.top}px` }"
          :country="hoveredCountry"
          :statistics="hoveredStatistics"
          :year="year"
        />
      </div>
    </div>
    <section v-if="selectedCity" class="city-exploration" aria-labelledby="city-exploration-title">
      <div class="city-exploration-heading">
        <div>
          <span class="eyebrow">VILLE SÉLECTIONNÉE</span>
          <h2 id="city-exploration-title">{{ selectedCity.name }}</h2>
        </div>
        <span v-if="cityPlacesLoading" class="city-loading" role="status">Chargement des lieux…</span>
      </div>
      <p v-if="cityPlacesError" class="community-empty" role="alert">
        Les lieux de cette ville sont indisponibles pour le moment.
        <button class="text-button" type="button" @click="loadCityPlaces(selectedCity)">Réessayer</button>
      </p>
      <p v-else-if="!cityPlacesLoading && cityPlaces && !placeGroups.some(({ value }) => placesForGroup(value).length)" class="community-empty" role="status">
        Aucun lieu n’est disponible pour cette ville actuellement.
      </p>
      <div v-else class="city-place-groups">
        <section v-for="group in placeGroups" v-show="placesForGroup(group.value).length" :key="group.value" class="city-place-group">
          <h3>{{ group.label }}</h3>
          <ul>
            <li v-for="place in placesForGroup(group.value)" :key="place.provider + place.externalId" class="city-place-card">
              <div class="city-place-media">
                <div class="city-place-image">
                  <img v-if="place.image && !failedPlaceImages[place.externalId]" :src="place.image.thumbnailUrl" :alt="place.name" loading="lazy" @error="markPlaceImageFailed(place.externalId)">
                  <div v-else class="city-place-placeholder" aria-hidden="true"></div>
                </div>
                <div class="city-place-copy">
                  <strong>{{ place.name }}</strong>
                  <p v-if="place.description">{{ place.description }}</p>
                  <a v-if="place.image && !failedPlaceImages[place.externalId]" class="city-place-attribution" :href="place.image.attributionUrl" target="_blank" rel="noreferrer">{{ place.image.attributionText }}</a>
                </div>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </section>
    <slot name="atlas" />
    <p class="mobile-map-note">
      Faites glisser la carte ou utilisez la recherche pour choisir un
      pays.<span v-if="mode === 'flows'">
        Les trois premiers flux sont tracés ; toutes les origines disponibles
        figurent ci-dessous.</span
      >
    </p>
    <VTooltip location="top">
      <template #activator="{ props: tooltipProps }">
        <VBtn v-bind="tooltipProps" class="methodology-trigger" icon="mdi-information-outline" variant="text" aria-label="Méthodologie des statistiques" />
      </template>
      Un voyageur compte une fois par pays et par année, voyages prévus inclus. Les origines correspondent aux pays de résidence renseignés. La présence actuelle repose sur les dates de séjour, avec une date de fin.
    </VTooltip>
  </div>
</template>
<style scoped>
.map-placeholder {
  display: grid;
  min-height: 380px;
  place-items: center;
  padding: 24px;
  text-align: center;
}
.country-explorer-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: 18px;
}
.country-map-stage {
  position: relative;
  min-width: 0;
}
.country-preview-position {
  position: absolute;
  z-index: 4;
}
.community-context {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 0 20px 4px;
}
.country-context { display:flex; justify-content:space-between; align-items:start; gap:16px; margin:0 20px 12px; padding:14px 16px; border:1px solid rgb(var(--v-theme-outline)); border-radius:10px; background:rgb(var(--v-theme-surface)); }
.country-context strong { display:block; font-size:20px; margin-top:4px; }
.country-context p { margin:4px 0 0; color:rgb(var(--v-theme-muted)); font-size:13px; }
.community-context p {
  flex: 1;
  font-size: 13px;
  line-height: 1.6;
  color: rgb(var(--v-theme-muted));
}
.community-context :deep(.v-input) {
  max-width: 260px;
  min-width: 180px;
}
.city-explorer-heading,
.city-exploration-heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 20px;
}
.city-explorer-heading h2,
.city-exploration-heading h2 {
  margin: 4px 0 0;
  color: rgb(var(--v-theme-ink));
}
.city-explorer-heading p,
.city-loading {
  margin: 0;
  color: rgb(var(--v-theme-muted));
  font-size: 13px;
}
.city-exploration {
  display: grid;
  gap: 8px;
  padding: 8px 20px 20px;
}
.city-place-groups {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.city-place-group h3 {
  margin: 8px 0;
  color: rgb(var(--v-theme-ink));
  font-size: 14px;
}
.city-place-group ul {
  display: grid;
  gap: 8px;
  padding: 0;
  list-style: none;
}
.city-place-card {
  min-width: 0;
  padding: 10px;
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
}
.city-place-media {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.city-place-image,
.city-place-placeholder {
  width: 96px;
  height: 72px;
  flex: none;
  overflow: hidden;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.city-place-image img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.city-place-copy {
  min-width: 0;
}
.city-place-copy strong {
  display: block;
  color: rgb(var(--v-theme-ink));
  overflow-wrap: anywhere;
}
.city-place-copy p {
  margin: 5px 0 0;
  color: rgb(var(--v-theme-muted));
  font-size: 12px;
  line-height: 1.45;
}
.city-place-attribution {
  display: block;
  margin-top: 5px;
  overflow: hidden;
  color: rgb(var(--v-theme-muted));
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.methodology-trigger {
  display: flex;
  margin: 0 20px 12px auto;
}
.community-empty {
  margin: 0 28px 10px;
  padding: 12px 16px;
  background: rgba(var(--v-theme-sun), 0.14);
  border-left: 3px solid rgb(var(--v-theme-sun));
  border-radius: 4px 10px 10px 4px;
  font-size: 14px;
}
.community-legend {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  flex-shrink: 0;
}
.intensity-key {
  width: 65px;
  height: 10px;
  background: linear-gradient(
    to right,
    rgb(var(--v-theme-map-land)),
    rgb(var(--v-theme-primary))
  );
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 3px;
}
.sun-key {
  width: 12px;
  height: 12px;
  background: rgb(var(--v-theme-sun));
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 50%;
}
.mobile-map-note {
  display: none;
}
@media (max-width: 600px) {
  .community-context {
    padding: 0 16px 12px;
    flex-direction: column;
    align-items: stretch;
    gap: 14px;
  }
  .community-context :deep(.v-input) {
    max-width: none;
  }
  .community-empty {
    margin-inline: 16px;
  }
  .city-explorer-heading,
  .city-exploration-heading {
    align-items: flex-start;
    flex-direction: column;
    padding-inline: 16px;
  }
  .city-explorer-heading p {
    margin-top: 0;
  }
  .city-exploration {
    padding-inline: 16px;
  }
  .city-place-groups {
    grid-template-columns: minmax(0, 1fr);
  }
  .methodology-trigger {
    margin-right: 12px;
  }
  .mobile-map-note {
    display: block;
    font-size: 11px;
    line-height: 1.6;
    color: rgb(var(--v-theme-muted));
    padding: 0 16px 16px;
  }
}
</style>
