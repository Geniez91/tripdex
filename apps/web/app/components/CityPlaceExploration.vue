<script setup lang="ts">
import type { City } from "~/types/tripdex";
import type { IPlaceDiscoveryCandidate, IPlaceDiscoveryResponse, TPlaceDiscoveryGroup } from "~/types/interfaces/places";
import { discoverPlaces } from "~/services/api/places";

const props = defineProps<{ city: Pick<City, "id" | "countryId" | "name"> | null }>();
const api = useTripdexApi();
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

function placesForGroup(group: TPlaceDiscoveryGroup): IPlaceDiscoveryCandidate[] {
  return (cityPlaces.value?.groups[group] ?? []).slice(0, 3);
}

function markPlaceImageFailed(externalId: string): void {
  failedPlaceImages.value = { ...failedPlaceImages.value, [externalId]: true };
}

async function loadCityPlaces(): Promise<void> {
  cityPlacesController?.abort();
  cityPlacesController = null;
  cityPlaces.value = null;
  cityPlacesLoading.value = false;
  cityPlacesError.value = false;
  failedPlaceImages.value = {};
  const city = props.city;
  if (!city) return;
  const controller = new AbortController();
  cityPlacesController = controller;
  cityPlacesLoading.value = true;
  try {
    const result = await discoverPlaces(api, city.countryId, city.id, controller.signal);
    if (!controller.signal.aborted) cityPlaces.value = result;
  } catch {
    if (!controller.signal.aborted) cityPlacesError.value = true;
  } finally {
    if (!controller.signal.aborted) cityPlacesLoading.value = false;
  }
}

watch(() => [props.city?.countryId, props.city?.id], () => void loadCityPlaces(), { immediate: true });
onBeforeUnmount(() => cityPlacesController?.abort());
</script>

<template>
  <section v-if="city" class="city-exploration" aria-labelledby="city-exploration-title">
    <div class="city-exploration-heading">
      <div>
        <span class="eyebrow">VILLE SÉLECTIONNÉE</span>
        <h2 id="city-exploration-title">{{ city.name }}</h2>
      </div>
      <span v-if="cityPlacesLoading" class="city-loading" role="status">Chargement des lieux…</span>
    </div>
    <p v-if="cityPlacesError" class="city-place-feedback" role="alert">
      Les lieux de cette ville sont indisponibles pour le moment.
      <button class="text-button" type="button" @click="loadCityPlaces()">Réessayer</button>
    </p>
    <p v-else-if="!cityPlacesLoading && cityPlaces && !placeGroups.some(({ value }) => placesForGroup(value).length)" class="city-place-feedback" role="status">
      Aucun lieu n’est disponible pour cette ville actuellement.
    </p>
    <div v-else class="city-place-groups">
      <section v-for="group in placeGroups" v-show="placesForGroup(group.value).length" :key="group.value" class="city-place-group">
        <h3>{{ group.label }}</h3>
        <ul>
          <li v-for="place in placesForGroup(group.value)" :key="place.provider + place.externalId" class="city-place-card">
            <VRow class="ma-0" no-gutters>
              <VCol cols="12" sm="5" class="city-place-image">
                <img v-if="place.image && !failedPlaceImages[place.externalId]" :src="place.image.thumbnailUrl" :alt="place.name" loading="lazy" @error="markPlaceImageFailed(place.externalId)">
                <div v-else class="city-place-placeholder" aria-hidden="true">
                  <VIcon icon="mdi-image-outline" size="24" />
                </div>
              </VCol>
              <VCol cols="12" sm="7" class="city-place-copy pa-4 px-md-5">
                <strong :title="place.name">{{ place.name }}</strong>
                <p v-if="place.description" :title="place.description">{{ place.description }}</p>
                <a v-if="place.image && !failedPlaceImages[place.externalId]" class="city-place-attribution" :href="place.image.attributionUrl" :title="place.image.attributionText" target="_blank" rel="noreferrer">{{ place.image.attributionText }}</a>
              </VCol>
            </VRow>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>

<style scoped>
.city-exploration { display: grid; gap: 8px; padding: 8px 0 20px; }
.city-exploration-heading { display: flex; align-items: end; justify-content: space-between; gap: 16px; padding: 12px 0; }
.city-exploration-heading h2 { margin: 4px 0 0; color: rgb(var(--v-theme-ink)); }
.city-loading { margin: 0; color: rgb(var(--v-theme-muted)); font-size: 13px; }
.city-place-feedback { margin: 0 0 10px; padding: 12px 16px; background: rgba(var(--v-theme-sun), 0.14); border-left: 3px solid rgb(var(--v-theme-sun)); border-radius: 4px 10px 10px 4px; font-size: 14px; }
.city-place-groups { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
.city-place-group { min-width: 0; }
.city-place-group h3 { display: flex; align-items: center; gap: 12px; margin: 8px 0 12px; color: rgb(var(--v-theme-ink)); font-size: 14px; font-weight: 650; }
.city-place-group h3::after { content: ""; flex: 1; height: 1px; background: rgb(var(--v-theme-outline)); }
.city-place-group ul { display: grid; gap: 8px; padding: 0; list-style: none; }
.city-place-card { min-width: 0; overflow: hidden; border: 1px solid rgb(var(--v-theme-outline)); border-radius: 10px; background: rgb(var(--v-theme-surface)); }
.city-place-image { position: relative; aspect-ratio: 16 / 10; }
.city-place-image img,
.city-place-placeholder { position: absolute; inset: 0; width: 100%; height: 100%; }
.city-place-image img { display: block; object-fit: cover; }
.city-place-placeholder { display: grid; place-items: center; background: rgba(var(--v-theme-on-surface), 0.04); color: rgba(var(--v-theme-on-surface), 0.38); }
.city-place-copy { min-width: 0; overflow-wrap: anywhere; }
.city-place-copy strong,
.city-place-copy p { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; }
.city-place-copy strong { color: rgb(var(--v-theme-ink)); font-size: 17px; line-height: 1.3; -webkit-line-clamp: 2; }
.city-place-copy p { margin: 6px 0 0; color: rgb(var(--v-theme-muted)); font-size: 13px; line-height: 1.5; -webkit-line-clamp: 3; }
.city-place-attribution { display: block; margin-top: 8px; overflow: hidden; color: rgb(var(--v-theme-muted)); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.city-place-attribution:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
@media (max-width: 800px) {
  .city-place-groups { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 600px) {
  .city-exploration-heading { align-items: flex-start; flex-direction: column; }
}
</style>
