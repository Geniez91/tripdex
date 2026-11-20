<script setup lang="ts">
import CountryFlag from "~/components/tripdex/CountryFlag.vue";
import type { FeatureCollection, Geometry } from "geojson";
import type { Country } from "~/types/tripdex";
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
import CityPlaceExploration from "~/components/CityPlaceExploration.vue";
import { getCityMap } from "~/services/api/city-map";
import { getWorldGeometry } from "~/services/api/geography";
import { getCountryMemories } from "~/services/api/photo-contests";
import type { CountryMemory } from "~/types/interfaces/photo-contests";
const props = defineProps<{
  countries: Country[];
  revision: number;
  selectedCountryIso3: string | null;
}>();
const emit = defineEmits<{ 'update:selected-country-iso3': [iso3: string | null] }>();
const config = useRuntimeConfig();
const { data: memories, status: memoriesStatus } = await useAsyncData<CountryMemory[]>("community-memories", () => getCountryMemories(config.public.apiBase), { server: false, default: () => [] });
const countryMemories = useState<Record<string, CountryMemory>>("public-country-memory-by-slug", () => ({}));
onMounted(() => {
  watch([memories, memoriesStatus, () => props.countries], ([loadedMemories, status, countries]) => {
    if (status !== "success" || !countries.length) return;
    const slugs = new Map(countries.map(country => [country.iso3, country.slug]));
    countryMemories.value = Object.fromEntries((loadedMemories ?? []).flatMap(memory => {
      const slug = slugs.get(memory.countryCode);
      return slug ? [[slug, memory] as const] : [];
    }));
  }, { immediate: true });
});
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
    <NuxtLink v-if="selectedWorldCountry" :to="'/countries/' + selectedWorldCountry.slug"
      class="country-preview" :aria-label="'Explorer le pays : ' + selectedWorldCountry.name">
      <span class="country-preview-copy">
        <span class="eyebrow">À L’ÉCHELLE DU PAYS</span>
        <strong>
          <CountryFlag :iso2="selectedWorldCountry.iso2" aria-hidden="true" />
          {{ selectedWorldCountry.name }}
        </strong>
        <span>Découvrez ses villes, ses lieux et les voyages de la communauté.</span>
      </span>
      <span class="country-preview-cta">Explorer le pays <VIcon icon="mdi-arrow-right" size="18" aria-hidden="true" /></span>
    </NuxtLink>
    <div class="city-explorer-heading">
      <div>
        <span class="eyebrow">EXPLORATION</span>
        <h2>Explorer les villes</h2>
      </div>
      <p>Sélectionnez une ville sur la carte pour découvrir ses lieux.</p>
    </div>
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
    <CityPlaceExploration :city="selectedCity" class="community-city-places" />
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
      Un voyageur compte une fois par pays et par année, pour les voyages déjà commencés. Les origines correspondent aux pays de résidence renseignés. La présence actuelle repose sur les dates de séjour, avec une date de fin.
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
.country-preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 24px;
  margin: 0 20px 12px;
  padding: 14px 18px;
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-ink));
  text-decoration: none;
}
.country-preview:hover { border-color: rgb(var(--v-theme-primary)); }
.country-preview:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 3px; }
.country-preview-copy { display: grid; gap: 4px; min-width: 0; }
.country-preview-copy strong { display: flex; align-items: center; gap: 8px; font: 600 1.5rem/1.2 Georgia, serif; }
.country-preview-copy > span:last-child { font-size: 0.875rem; color: rgb(var(--v-theme-muted)); }
.country-preview-cta { color: rgb(var(--v-theme-primary)); font-weight: 650; }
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
.city-explorer-heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 20px;
}
.city-explorer-heading h2 {
  margin: 4px 0 0;
  color: rgb(var(--v-theme-ink));
}
.city-explorer-heading p {
  margin: 0;
  color: rgb(var(--v-theme-muted));
  font-size: 13px;
}
.community-city-places { margin-inline: 20px; }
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
    padding: 0 16px 6px;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .community-context :deep(.v-input) {
    max-width: none;
  }
  .community-empty {
    margin-inline: 16px;
  }
  .city-explorer-heading {
    align-items: flex-start;
    flex-direction: column;
    padding: 8px 16px;
    gap: 6px;
  }
  .community-explorer :deep(.maplibregl-ctrl-group button) {
    width: 42px;
    height: 42px;
  }
  .community-city-places { margin-inline: 16px; }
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
