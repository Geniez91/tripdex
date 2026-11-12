<script setup lang="ts">
import type { CommunityCountryExplorer } from '~/types/interfaces/community-country-explorer';
import type { Country } from '~/types/tripdex';
import { formatTripPeriod } from '~/utils/dates';
import CountryFlag from '~/components/tripdex/CountryFlag.vue';

const props = defineProps<{
  country?: Pick<Country, 'iso2' | 'name'> | null;
  detail: CommunityCountryExplorer | null;
  loading: boolean;
  failed: boolean;
  page?: boolean;
}>();
const emit = defineEmits<{ close: [] }>();
const titleId = useId();
const displayCountry = computed(() => props.detail?.country ?? props.country ?? null);
const heroUrl = computed(
  () => props.detail?.memory?.imageUrl ?? props.detail?.recentTrips[0]?.coverUrl ?? null,
);
const heroAlt = computed(() => props.detail?.memory
  ? `Souvenir communautaire de ${props.detail.country.name}`
  : `Voyage public r\u00e9cent en ${props.detail?.country.name ?? ''}`);
const averageRating = computed(() => {
  const rating = props.detail?.stats.averageRating;
  return rating === null || rating === undefined
    ? null
    : rating.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
});
</script>

<template>
  <section class="country-panel-content" :aria-labelledby="page ? undefined : titleId" :aria-label="page ? 'Community country information' : undefined" :aria-busy="loading">
    <header v-if="!page" class="panel-heading">
      <div>
        <span class="eyebrow">COUNTRY EXPLORER</span>
        <h2 :id="titleId">
          <CountryFlag v-if="displayCountry" :iso2="displayCountry.iso2" :name="displayCountry.name" />
          {{ displayCountry?.name ?? 'Explorer ce pays' }}
        </h2>
      </div>
      <VBtn icon="mdi-close" variant="text" color="primary" aria-label="Fermer le panneau pays" @click="emit('close')" />
    </header>

    <div v-if="loading" class="panel-state" role="status">
      <VSkeletonLoader type="image, article, list-item-three-line" />
    </div>
    <div v-else-if="failed" class="panel-state" role="alert">
      <VIcon icon="mdi-cloud-alert-outline" size="28" aria-hidden="true" />
      <p>Les informations de ce pays sont temporairement indisponibles.</p>
    </div>
    <template v-else-if="detail">
      <div class="country-hero" :class="{ 'hero-with-image': heroUrl }">
        <VImg v-if="heroUrl" :src="heroUrl" :alt="heroAlt" cover />
        <VIcon v-else icon="mdi-earth" size="42" aria-hidden="true" />
      </div>

      <section class="country-stats pa-3 pa-sm-4" aria-label="Statistiques communautaires">
        <VRow class="ma-0" density="comfortable">
          <VCol cols="6" sm="4" class="country-stat">
            <strong>{{ detail.stats.travelers.toLocaleString('fr-FR') }}</strong>
            <span>voyageurs TripDex</span>
          </VCol>
          <VCol cols="6" sm="4" class="country-stat">
            <strong>{{ detail.stats.travelersNow.toLocaleString('fr-FR') }}</strong>
            <span>actuellement sur place</span>
          </VCol>
          <VCol cols="12" sm="4" class="country-stat">
            <template v-if="averageRating !== null && detail.stats.ratingCount > 0">
              <strong><VIcon icon="mdi-star" size="17" color="sun" aria-hidden="true" /> {{ averageRating }}</strong>
              <span>{{ detail.stats.ratingCount.toLocaleString('fr-FR') }} {{ detail.stats.ratingCount === 1 ? 'note publique' : 'notes publiques' }}</span>
            </template>
            <template v-else>
              <strong>—</strong>
              <span>Aucune note publique</span>
            </template>
          </VCol>
        </VRow>
      </section>

      <VDivider class="section-divider mb-1 mb-sm-3" />
      <section class="recent-trips" aria-labelledby="recent-trips-title">
        <div class="section-heading">
          <span class="eyebrow">DANS LE CARNET COMMUN</span>
          <h3 id="recent-trips-title">Voyages récents</h3>
        </div>
        <p v-if="!detail.recentTrips.length" class="empty-copy">Aucun voyage public enregistré pour le moment.</p>
        <VRow v-else class="ma-0" density="comfortable">
          <VCol v-for="trip in detail.recentTrips" :key="trip.id" cols="12" :sm="page ? 6 : 12" :lg="page ? 4 : 12" class="d-flex">
            <VCard class="recent-trip" variant="flat">
              <VImg v-if="trip.coverUrl" class="trip-cover" :aspect-ratio="16 / 9" :src="trip.coverUrl" :alt="`Photo du voyage ${trip.title}`" cover />
              <div v-else class="trip-cover trip-cover-empty"><VIcon icon="mdi-image-outline" aria-hidden="true" /></div>
              <div class="trip-copy">
                <strong>{{ trip.title }}</strong>
                <span>par {{ trip.user.username }}</span>
                <span>{{ formatTripPeriod(trip.startDate, trip.endDate) }}</span>
                <span v-if="trip.rating !== null" class="trip-rating" :aria-label="`Note ${trip.rating} sur 5`">{{ '★'.repeat(Math.round(trip.rating)) }}</span>
                <p v-if="trip.review">{{ trip.review }}</p>
              </div>
            </VCard>
          </VCol>
        </VRow>
      </section>

      <template v-if="detail.memory">
        <VDivider class="section-divider" />
        <section class="community-memory" aria-labelledby="memory-title">
          <div class="section-heading">
            <VChip size="small" color="sun" variant="tonal" prepend-icon="mdi-trophy-outline">Souvenir de la semaine</VChip>
            <h3 id="memory-title">Souvenir de la communauté</h3>
          </div>
          <VImg class="memory-image" :src="detail.memory.imageUrl" :alt="`Souvenir gagnant de ${detail.country.name}`" cover />
          <p>par @{{ detail.memory.user.username }}</p>
        </section>
      </template>
    </template>
  </section>
</template>

<style scoped>
.country-panel-content { display: flex; min-height: 0; flex-direction: column; gap: 18px; padding: 20px; color: rgb(var(--v-theme-ink)); }
.panel-heading, .panel-heading h2, .section-heading { display: flex; align-items: center; }
.panel-heading { justify-content: space-between; gap: 10px; }
.panel-heading h2 { gap: 9px; margin: 5px 0 0; font: 600 25px/1.2 Georgia, serif; }
.eyebrow { color: rgb(var(--v-theme-muted)); font-size: 10px; font-weight: 700; letter-spacing: 1.3px; }
.country-hero { position: relative; display: grid; min-height: 148px; place-items: center; overflow: hidden; border-radius: 12px; background: rgb(var(--v-theme-background)); color: rgb(var(--v-theme-primary)); }
.country-hero :deep(.v-img) { position: absolute; inset: 0; height: 100%; }
.hero-with-image { aspect-ratio: 3 / 1; min-height: 10rem; max-height: 20rem; }
.country-stats { width: 100%; max-width: 48rem; background: rgb(var(--v-theme-ocean)); border-inline-start: 2px solid rgb(var(--v-theme-primary)); border-radius: 0 10px 10px 0; }
.country-stat { display: grid; align-content: start; gap: 4px; overflow-wrap: anywhere; }
.country-stat strong { display: flex; align-items: center; gap: 6px; color: rgb(var(--v-theme-primary)); font: 600 clamp(24px, 3vw, 32px)/1.1 Georgia, serif; }
.country-stat span { color: rgb(var(--v-theme-muted)); font-size: 12px; line-height: 1.4; }
.section-divider { border-color: rgb(var(--v-theme-outline)); }
.section-heading { display: grid; justify-items: start; gap: 5px; }
.section-heading h3 { margin: 0; color: rgb(var(--v-theme-ink)); font: 600 19px/1.25 Georgia, serif; }
.recent-trips { display: grid; gap: 10px; }
.recent-trip { display: flex; width: 100%; min-width: 0; flex-direction: column; overflow: hidden; border: 1px solid rgb(var(--v-theme-outline)); border-radius: 12px; background: rgb(var(--v-theme-surface)); }
.trip-cover { flex: none; aspect-ratio: 16 / 9; }
.trip-cover-empty { display: grid; place-items: center; background: rgb(var(--v-theme-background)); color: rgb(var(--v-theme-muted)); }
.trip-copy { display: grid; align-content: start; gap: 4px; min-width: 0; padding: 14px 16px; overflow-wrap: anywhere; }
.trip-copy strong { color: rgb(var(--v-theme-ink)); font-size: 17px; line-height: 1.25; }
.trip-copy span, .trip-copy p, .community-memory p, .empty-copy { margin: 0; color: rgb(var(--v-theme-muted)); font-size: 11px; line-height: 1.4; }
.trip-copy .trip-rating { color: #9A6A16; letter-spacing: 1px; }
.trip-copy strong, .trip-copy p { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.community-memory { display: grid; gap: 9px; }
.community-memory .section-heading { display: grid; gap: 8px; }
.memory-image { max-height: 190px; border-radius: 11px; }
.panel-state { display: grid; min-height: 180px; align-content: center; gap: 12px; color: rgb(var(--v-theme-muted)); }
@media (max-width: 960px) { .country-panel-content { padding: 18px 16px 26px; } }
</style>
