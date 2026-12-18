<script setup lang="ts">
import type { ICountryHistory, ICountryHistoryCity } from "~/types/interfaces/country-history";
import { getCountryHistory } from "~/services/api/trips";
import { formatTripPeriod } from "~/utils/dates";

const props = defineProps<{ countryId: string }>();
const api = useTripdexApi();
const history = shallowRef<ICountryHistory | null>(null);
const failed = ref(false);
const loading = ref(true);
const cityId = ref<string | null>(null);
let controller: AbortController | undefined;

const cities = computed(() => {
  const byId = new Map<string, ICountryHistoryCity>();
  for (const trip of history.value?.trips ?? []) {
    for (const city of trip.cities) byId.set(city.id, city);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
});

const visibleTrips = computed(() => {
  const trips = history.value?.trips ?? [];
  return cityId.value ? trips.filter((trip) => trip.cities.some((city) => city.id === cityId.value)) : trips;
});

function count(value: number, singular: string, plural: string): string {
  return value + " " + (value === 1 ? singular : plural);
}

async function load(): Promise<void> {
  controller?.abort();
  const request = new AbortController();
  controller = request;
  history.value = null;
  cityId.value = null;
  loading.value = true;
  failed.value = false;
  try {
    const result = await getCountryHistory(api, props.countryId, request.signal);
    if (!request.signal.aborted) history.value = result;
  } catch {
    if (!request.signal.aborted) failed.value = true;
  } finally {
    if (!request.signal.aborted) loading.value = false;
  }
}

onMounted(load);
onBeforeUnmount(() => controller?.abort());
</script>

<template>
  <section class="country-history mt-6 pt-4" aria-labelledby="country-history-title">
    <h4 id="country-history-title">Mes voyages</h4>
    <p v-if="loading" class="muted mt-2" role="status">Chargement de votre historique…</p>
    <p v-else-if="failed" class="muted mt-2" role="alert">
      Votre historique est momentanément indisponible.
      <button class="text-button" type="button" @click="load">Réessayer</button>
    </p>
    <p v-else-if="!history?.trips.length" class="muted mt-2">
      Aucun voyage enregistré dans ce pays.
    </p>
    <template v-else>
      <p class="muted mt-2">
        {{ count(history.trips.length, "voyage", "voyages") }}
        · {{ history.visitedCityCount ? count(history.visitedCityCount, "ville visitée", "villes visitées") : "aucune ville renseignée" }}
        · {{ count(history.savedPlaceCount, "lieu enregistré", "lieux enregistrés") }}
      </p>
      <VSelect
        v-if="cities.length"
        v-model="cityId"
        :items="cities"
        item-title="name"
        item-value="id"
        label="Filtrer les voyages par ville visitée"
        clearable
        hide-details
        class="country-history-filter mt-4"
      />
      <p v-if="cityId" class="muted mt-2" role="status">
        {{ count(visibleTrips.length, "voyage dans cette ville", "voyages dans cette ville") }}
      </p>
      <ul class="country-history-trips mt-3">
        <li v-for="trip in visibleTrips" :key="trip.id">
          <article class="country-history-entry py-4">
            <div class="country-history-cover" aria-hidden="true">
              <VIcon icon="mdi-image-outline" size="32" />
              <TripCover :url="trip.coverUrl" :title="trip.title" />
            </div>
            <div class="country-history-copy">
              <h5>{{ trip.title }}</h5>
              <p v-if="trip.cities.length" class="country-history-cities">
                {{ trip.cities.map((city) => city.name).join(" · ") }}
              </p>
              <p class="country-history-dates">{{ formatTripPeriod(trip.startDate, trip.endDate) }}</p>
            </div>
            <div class="country-history-actions">
              <span v-if="trip.rating !== null" class="country-history-rating" :aria-label="`Note : ${trip.rating} sur 5`">
                <VIcon icon="mdi-star-outline" size="16" aria-hidden="true" />
                {{ trip.rating }}/5
              </span>
              <NuxtLink
                :to="{ path: '/trips/' + encodeURIComponent(trip.id) }"
                :aria-label="`Voir le voyage : ${trip.title}`"
                class="country-history-link"
              >
                Voir le voyage <span aria-hidden="true">→</span>
              </NuxtLink>
            </div>
          </article>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.country-history { border-top: 1px solid rgb(var(--v-theme-outline)); }
.country-history h4 { color: rgb(var(--v-theme-ink)); font: 600 20px/1.3 Georgia, serif; }
.country-history-filter :deep(.v-field input) { border: 0; background: transparent; padding: 0; }
.country-history-trips { list-style: none; padding: 0; }
.country-history-trips li + li { border-top: 1px solid rgb(var(--v-theme-outline)); }
.country-history-entry {
  display: grid;
  gap: 4px 24px;
}
.country-history-cover {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.08);
  color: rgb(var(--v-theme-muted));
}
.country-history-cover :deep(img) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.country-history-copy { min-width: 0; overflow-wrap: anywhere; }
.country-history-copy h5 {
  margin: 0;
  color: rgb(var(--v-theme-ink));
  font: 600 18px/1.35 Georgia, serif;
}
.country-history-cities,
.country-history-dates { margin: 4px 0 0; color: rgb(var(--v-theme-muted)); font-size: 13px; }
.country-history-cities { color: rgb(var(--v-theme-ink)); }
.country-history-actions { display: grid; justify-items: start; align-content: start; }
.country-history-rating {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: rgb(var(--v-theme-muted));
  font-size: 13px;
}
.country-history-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  color: rgb(var(--v-theme-primary));
  font-size: 13px;
  font-weight: 650;
  text-underline-offset: 3px;
}
.country-history-link:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
@media (min-width: 600px) {
  .country-history-filter { max-width: 22rem; }
}
@media (min-width: 600px) {
  .country-history-entry { grid-template-columns: clamp(150px, 24vw, 190px) minmax(0, 1fr) auto; }
  .country-history-cover { align-self: start; }
  .country-history-actions { justify-items: end; }
}
</style>
