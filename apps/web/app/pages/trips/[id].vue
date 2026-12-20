<script setup lang="ts">
import { hasTripStarted } from "~/utils/dates";
import type { JournalTrip } from "~/types/tripdex";
import TripHero from "~/components/trips/TripHero.vue";
import TripMetadata from "~/components/trips/TripMetadata.vue";
import TripVisibilitySettings from "~/components/trips/TripVisibilitySettings.vue";
import CountryFlag from "~/components/tripdex/CountryFlag.vue";
import AddTripPlaceDialog from "~/components/trips/AddTripPlaceDialog.vue";
import { statusCodeFrom } from "~/services/errors";
import {
  addTripCity,
  getTrip,
  removeTripPlace,
  removeTripCover,
  updateTripCover,
} from "~/services/api/trips";

const route = useRoute();
const api = useTripdexApi();
const tripsCache = useTrips();
const travelFacts = useTravelFactsInvalidation();
const social = useSocialDataInvalidation();
const communityActivity = useCommunityActivity();
const {
  data: trip,
  status,
  error,
  refresh,
} = await useAsyncData<JournalTrip>(
  `private-trip-${route.params.id}`,
  () => getTrip(api, String(route.params.id)),
  { server: false, deep: true },
);
const coverDialog = ref(false);
const cover = ref<File | null>(null);
const changingCover = ref(false);
const coverError = ref("");
const coverMessage = ref("");
const cityDialog = ref(false);
const cityCountryId = ref<string | null>(null);
const cityId = ref<string | null>(null);
const addingCity = ref(false);
const cityError = ref("");
const cityMessage = ref("");
const tripCountries = computed(() => trip.value?.countries.map(({ country }) => country) ?? []);
const { cities: countryCities, loading: loadingCities, failed: citiesFailed, reload: reloadCities } =
  useCountryCities(cityCountryId, useRuntimeConfig().public.apiBase);
const availableCities = computed(() =>
  countryCities.value.filter((city) =>
    city.countryId === cityCountryId.value &&
    !trip.value?.cities?.some((visited) => visited.id === city.id),
  ),
);
const selectedCity = computed(() =>
  availableCities.value.find((city) => city.id === cityId.value),
);
const placeDialog = ref(false);
const addPlaceDialog = ref(false);
const selectedPlaceId = ref<string | null>(null);
const removingPlaceId = ref<string | null>(null);
const placeError = ref("");
const placeImageFailed = ref<Record<string, boolean>>({});
const selectedPlace = computed(() =>
  trip.value?.places?.find((place) => place.id === selectedPlaceId.value),
);

function openCityAddition(): void {
  const [onlyCountry] = tripCountries.value;
  selectCityCountry(tripCountries.value.length === 1 ? onlyCountry?.id ?? null : null);
  cityMessage.value = "";
  cityDialog.value = true;
}

function selectCityCountry(countryId: string | null): void {
  cityCountryId.value = countryId;
  cityId.value = null;
  cityError.value = "";
}

async function confirmCityAddition(): Promise<void> {
  const currentTrip = trip.value;
  const city = selectedCity.value;
  if (!currentTrip || !city || addingCity.value) return;
  addingCity.value = true;
  cityError.value = "";
  try {
    const saved = await addTripCity(api, currentTrip.id, city.id);
    if (!currentTrip.cities?.some((visited) => visited.id === saved.id)) {
      currentTrip.cities = [...(currentTrip.cities ?? []), saved];
    }
    travelFacts.invalidate();
    cityMessage.value = saved.name + " a été ajoutée aux villes visitées.";
    cityDialog.value = false;
  } catch {
    cityError.value = "Ajout non confirmé. Votre sélection est conservée ; réessayez.";
  } finally {
    addingCity.value = false;
  }
}

function openPlaceRemoval(placeId: string): void {
  if (removingPlaceId.value) return;
  selectedPlaceId.value = placeId;
  placeError.value = "";
  placeDialog.value = true;
}

function markPlaceImageFailed(placeId: string): void {
  placeImageFailed.value = { ...placeImageFailed.value, [placeId]: true };
}

function closePlaceRemoval(force = false): void {
  if (removingPlaceId.value && !force) return;
  placeDialog.value = false;
  selectedPlaceId.value = null;
  placeError.value = "";
}

async function confirmPlaceRemoval(): Promise<void> {
  if (!trip.value || !selectedPlaceId.value || removingPlaceId.value) return;
  const placeId = selectedPlaceId.value;
  removingPlaceId.value = placeId;
  placeError.value = "";
  try {
    const result = await removeTripPlace(api, trip.value.id, placeId);
    trip.value.places = (trip.value.places ?? []).filter(
      (place) => place.id !== result.placeId,
    );
    travelFacts.invalidate();
    closePlaceRemoval(true);
  } catch {
    placeError.value =
      "Retrait non confirmé. Ce lieu est toujours enregistré dans ce voyage ; réessayez.";
  } finally {
    removingPlaceId.value = null;
  }
}

async function handlePlaceAdded(): Promise<void> {
  travelFacts.invalidate();
  await refresh();
}

function handleVisibilitySaved(visibility: NonNullable<JournalTrip["visibility"]>): void {
  if (!trip.value) return;
  trip.value.visibility = visibility;
  tripsCache.invalidate();
  social.invalidateVisibility();
  communityActivity.invalidate(true);
}

async function changeCover(remove = false): Promise<void> {
  if (!trip.value || changingCover.value) return;
  changingCover.value = true;
  coverError.value = "";
  coverMessage.value = "";
  try {
    const body = new FormData();
    if (cover.value) body.append("cover", cover.value);
    const result = remove
      ? await removeTripCover(api, trip.value.id)
      : await updateTripCover(api, trip.value.id, body);
    Object.assign(trip.value, result);
    tripsCache.invalidate();
    cover.value = null;
    coverDialog.value = false;
    coverMessage.value = remove ? "Cover supprimée." : "Cover enregistrée.";
  } catch (cause) {
    const statusCode = statusCodeFrom(cause);
    coverError.value =
      statusCode === 409
        ? "La cover a été modifiée ailleurs. Rechargez le voyage puis réessayez."
        : "Modification de la cover non confirmée. Votre sélection est conservée ; réessayez.";
  } finally {
    changingCover.value = false;
  }
}
</script>

<template>
  <main class="trip-detail">
    <NuxtLink v-if="!trip" to="/journal" class="back-to-journal">
      <VIcon icon="mdi-arrow-left" size="18" /> Retour au journal
    </NuxtLink>
    <div
      v-if="status === 'pending' || status === 'idle'"
      class="feedback"
      role="status"
    >
      Chargement…
    </div>
    <div v-else-if="error" class="feedback error" role="alert">
      Ce voyage est introuvable.
      <button class="text-button" @click="refresh()">Réessayer</button>
    </div>
    <div v-else-if="trip" class="trip-detail-content">
      <TripHero :trip="trip">
        <template #actions>
          <NuxtLink to="/journal" class="hero-back"
            ><VIcon icon="mdi-arrow-left" size="18" /> Retour au
            journal</NuxtLink
          >
          <VBtn
            class="cover-trigger"
            prepend-icon="mdi-camera-outline"
            :disabled="changingCover"
            @click="coverDialog = true"
          >
            {{
              trip.coverUrl
                ? "Modifier la couverture"
                : "Ajouter une couverture"
            }}
          </VBtn>
        </template>
      </TripHero>
      <VDialog
        v-model="coverDialog"
        max-width="560"
        :persistent="changingCover"
        aria-labelledby="cover-dialog-title"
      >
        <VCard class="cover-dialog">
          <h2 id="cover-dialog-title">Couverture du voyage</h2>
          <div class="cover-actions">
            <fieldset class="form-fields" :disabled="changingCover">
              <CoverPicker
                id="detail-cover"
                v-model="cover"
                :disabled="changingCover"
              />
              <button
                v-if="cover"
                class="text-button"
                type="button"
                @click="changeCover()"
              >
                Enregistrer la cover
              </button>
              <button
                v-if="trip.coverStoragePath"
                class="text-button"
                type="button"
                @click="changeCover(true)"
              >
                Supprimer la cover
              </button>
            </fieldset>
          </div>
          <p v-if="coverError" role="alert" class="feedback error">
            {{ coverError }}
          </p>
          <VBtn
            variant="text"
            :disabled="changingCover"
            @click="coverDialog = false"
            >Fermer</VBtn
          >
        </VCard>
      </VDialog>
      <p v-if="changingCover" role="status">Modification de la cover…</p>
      <p v-if="coverMessage" role="status">{{ coverMessage }}</p>
      <p v-if="coverError" role="alert" class="feedback error">
        {{ coverError }}
      </p>
      <TripMetadata :trip="trip" />
      <TripVisibilitySettings
        v-if="trip.visibility"
        :key="trip.id"
        :trip-id="trip.id"
        :start-date="trip.startDate"
        :visibility="trip.visibility"
        @saved="handleVisibilitySaved"
      />
      <section
        v-if="tripCountries.length"
        class="visited-cities"
        aria-labelledby="cities-title"
      >
        <span class="section-kicker">LES ESCALES DU VOYAGE</span>
        <div class="places-heading">
          <h2 id="cities-title">Villes visitées</h2>
          <VBtn color="travel-action" @click="openCityAddition">Ajouter une ville visitée</VBtn>
        </div>
        <p v-if="cityMessage" role="status">{{ cityMessage }}</p>
        <p v-if="!trip.cities?.length" class="places-empty">Aucune ville visitée enregistrée pour ce voyage.</p>
        <ul v-else class="city-list">
          <li
            v-for="(city, index) in trip.cities"
            :key="city.id"
            class="city-name"
          >
            <span class="city-number" aria-hidden="true">{{ index + 1 }}</span>
            <div>
              <h3>{{ city.name }}</h3>
              <p>
                {{
                  trip.countries.find(
                    (tripCountry) => tripCountry.country.id === city.countryId,
                  )?.country.name
                }}
              </p>
            </div>
          </li>
        </ul>
      </section>
      <section class="recorded-places" aria-labelledby="places-title">
        <span class="section-kicker">LES LIEUX DU VOYAGE</span>
        <div class="places-heading">
          <h2 id="places-title">Lieux enregistrés</h2>
          <VBtn color="travel-action" @click="addPlaceDialog = true">Ajouter un lieu</VBtn>
        </div>
        <p v-if="!trip.places?.length" class="places-empty" role="status">
          Aucun lieu enregistré pour le moment.
        </p>
        <ul v-else class="place-list">
            <li v-for="place in trip.places" :key="place.id" class="place-row">
            <div class="place-media">
              <div class="place-image">
                <img v-if="place.image && !placeImageFailed[place.id]" :src="place.image.thumbnailUrl" :alt="place.name" loading="lazy" @error="markPlaceImageFailed(place.id)">
                <div v-else class="place-image-placeholder" aria-hidden="true"></div>
              </div>
              <div class="place-copy">
                <span class="place-name">{{ place.name }}</span>
                <a v-if="place.image && !placeImageFailed[place.id]" class="place-attribution" :href="place.image.attributionUrl" target="_blank" rel="noreferrer">{{ place.image.attributionText }}</a>
                <TripdexPreferenceActions kind="places" :entity-id="place.id"
                  :eligibility="hasTripStarted(trip.startDate) ? 'visited' : 'verify-on-save'" />
              </div>
            </div>
            <VBtn
              variant="text"
              color="error"
              :disabled="removingPlaceId === place.id"
              @click="openPlaceRemoval(place.id)"
            >
              Retirer du voyage
            </VBtn>
          </li>
        </ul>
      </section>
      <VDialog
        v-model="cityDialog"
        max-width="480"
        :persistent="addingCity"
        aria-labelledby="add-trip-city-title"
        scrollable
      >
        <VCard>
          <VCardTitle id="add-trip-city-title" class="text-wrap">Ajouter une ville visitée</VCardTitle>
          <VCardText>
            <VSelect
              v-if="tripCountries.length > 1"
              :model-value="cityCountryId"
              :items="tripCountries"
              item-title="name"
              item-value="id"
              label="Pays du voyage"
              :disabled="addingCity"
              @update:model-value="selectCityCountry"
            />
            <VAutocomplete
              v-if="cityCountryId"
              v-model="cityId"
              :items="availableCities"
              item-title="name"
              item-value="id"
              label="Rechercher une ville"
              :loading="loadingCities"
              :disabled="addingCity || loadingCities || citiesFailed"
              no-data-text="Aucune autre ville prise en charge."
            />
            <div v-if="citiesFailed" class="feedback error" role="alert">
              Impossible de charger les villes.
              <VBtn variant="text" @click="reloadCities">Réessayer</VBtn>
            </div>
            <p v-if="cityError" class="feedback error" role="alert">{{ cityError }}</p>
          </VCardText>
          <VCardActions>
            <VBtn :disabled="addingCity" @click="cityDialog = false">Annuler</VBtn>
            <VBtn
              color="travel-action"
              variant="flat"
              :loading="addingCity"
              :disabled="!selectedCity || addingCity"
              @click="confirmCityAddition"
            >Ajouter la ville</VBtn>
          </VCardActions>
        </VCard>
      </VDialog>
      <AddTripPlaceDialog
        v-model="addPlaceDialog"
        :trip="trip"
        @added="handlePlaceAdded"
      />
      <VDialog
        v-model="placeDialog"
        max-width="480"
        :persistent="!!removingPlaceId"
        aria-labelledby="remove-place-dialog-title"
      >
        <VCard class="place-dialog">
          <h2 id="remove-place-dialog-title">Retirer ce lieu du voyage ?</h2>
          <p v-if="selectedPlace">
            {{ selectedPlace.name }} ne figurera plus dans ce voyage. Le lieu
            lui-même ne sera pas supprimé.
          </p>
          <p v-if="placeError" role="alert" class="feedback error">
            {{ placeError }}
          </p>
          <div class="place-dialog-actions">
            <VBtn
              variant="text"
              :disabled="!!removingPlaceId"
              @click="closePlaceRemoval"
              >Annuler</VBtn
            >
            <VBtn
              color="error"
              :loading="!!removingPlaceId"
              :disabled="!selectedPlace || !!removingPlaceId"
              @click="confirmPlaceRemoval"
              >Retirer du voyage</VBtn
            >
          </div>
        </VCard>
      </VDialog>
      <section
        v-if="trip.review?.trim()"
        class="trip-memory"
        aria-labelledby="memory-title"
      >
        <h2 id="memory-title">
          <CountryFlag
            v-if="trip.countries.length === 1"
            :iso2="trip.countries[0]?.country.iso2"
            :name="trip.countries[0]?.country.name"
          />
          <VIcon v-else icon="mdi-earth" aria-hidden="true" /> Mon souvenir
        </h2>
        <blockquote>
          <span class="memory-quote" aria-hidden="true">“</span>
          <p>{{ trip.review }}</p>
        </blockquote>
      </section>
    </div>
  </main>
</template>

<style scoped>
.trip-detail {
  width: 100%;
  max-width: none;
  padding: 28px 0 64px;
}
.trip-detail-content {
  display: grid;
  gap: 28px;
  width: 100%;
}
.back-to-journal,
.hero-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  text-decoration: none;
  font-size: 13px;
  font-weight: 600;
}
.hero-back,
.cover-trigger {
  color: white;
  background: rgba(15, 28, 24, 0.36);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 8px;
}
.hero-back {
  padding: 10px 12px;
}
.cover-trigger {
  text-transform: none;
  letter-spacing: 0;
}
.cover-dialog {
  padding: 24px;
  gap: 20px;
}
.cover-actions .form-fields {
  margin: 0;
}
.trip-detail-content > .feedback {
  margin: 0;
}
.visited-cities {
  padding: 16px 0;
}
.recorded-places {
  padding: 16px 0;
}
.places-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.section-kicker {
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.6px;
}
.visited-cities h2,
.recorded-places h2,
.trip-memory h2 {
  margin: 8px 0 24px;
  font-size: 26px;
}
.city-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  padding: 0;
  list-style: none;
}
.city-name {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 24px;
  border: 1px solid rgba(var(--v-theme-primary), 0.16);
  border-radius: 12px;
  background: rgb(var(--v-theme-surface));
  transition:
    box-shadow 180ms ease,
    transform 180ms ease;
}
.city-name:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 18px rgba(30, 50, 40, 0.07);
}
.city-number {
  display: grid;
  place-items: center;
  flex: 0 0 40px;
  height: 40px;
  border: 1px solid rgba(var(--v-theme-primary), 0.35);
  border-radius: 50%;
  color: rgb(var(--v-theme-primary));
  font-family: Georgia, serif;
  font-size: 20px;
}
.city-name h3 {
  font-size: 18px;
  overflow-wrap: anywhere;
}
.city-name p {
  margin-top: 5px;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
.places-empty {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.65);
}
.place-list {
  display: grid;
  gap: 10px;
  padding: 0;
  list-style: none;
}
.place-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid rgba(var(--v-theme-primary), 0.16);
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
}
.place-media {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 12px;
}
.place-image,
.place-image-placeholder {
  width: 96px;
  height: 72px;
  flex: none;
  overflow: hidden;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.place-image img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.place-copy {
  min-width: 0;
}
.place-attribution {
  display: block;
  max-width: 260px;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.place-name {
  min-width: 0;
  overflow-wrap: anywhere;
  font-weight: 600;
}
.place-dialog {
  padding: 24px;
}
.place-dialog h2 {
  margin-bottom: 12px;
  font-size: 22px;
}
.place-dialog p {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.72);
}
.place-dialog .feedback {
  margin-top: 16px;
}
.place-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 24px;
}
.trip-memory {
  padding: clamp(24px, 4vw, 56px);
  background: rgb(var(--v-theme-ocean));
  border: 1px solid rgba(var(--v-theme-primary), 0.12);
  border-radius: 16px;
}
.trip-memory h2 {
  display: flex;
  align-items: center;
  gap: 12px;
}
.trip-memory blockquote {
  position: relative;
  margin: 0;
  padding: 30px 0 0 32px;
}
.memory-quote {
  position: absolute;
  top: -20px;
  left: 0;
  color: rgba(var(--v-theme-primary), 0.16);
  font-family: Georgia, serif;
  font-size: 100px;
  line-height: 1;
}
.trip-memory p {
  position: relative;
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.8);
  font-family: Georgia, serif;
  font-size: clamp(18px, 1.7vw, 25px);
  line-height: 1.8;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .trip-detail {
    padding-top: 16px;
  }
  .trip-detail-content {
    gap: 20px;
  }
  .hero-back {
    padding: 8px;
    font-size: 12px;
  }
  .cover-trigger {
    font-size: 12px;
  }
  .city-list {
    grid-template-columns: 1fr;
  }
  .place-row {
    align-items: stretch;
    flex-direction: column;
    gap: 8px;
  }
  .place-media {
    align-items: flex-start;
  }
  .places-heading {
    align-items: stretch;
    flex-direction: column;
  }
  .places-heading :deep(.v-btn) {
    align-self: flex-start;
  }
  .place-row :deep(.v-btn) {
    align-self: flex-start;
  }
  .trip-memory blockquote {
    padding-left: 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .city-name {
    transition: none;
  }
  .city-name:hover {
    transform: none;
  }
}
</style>
