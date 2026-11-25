<script setup lang="ts">
import type { Country, CreatedTrip } from "~/types/tripdex";
import { getVisitedCountries } from "~/services/api/profile";
import CommunityExplorer from "~/components/community/CommunityExplorer.vue";
import FriendInspiration from "~/components/community/FriendInspiration.vue";
import TravelerSearch from "~/components/community/TravelerSearch.vue";
import CommunityActivityFeed from "~/components/community/CommunityActivityFeed.vue";
import { getCountries } from "~/services/api/countries";

const config = useRuntimeConfig();
const {
  data: countries,
  status: countriesStatus,
  error: countriesError,
  refresh: refreshCountries,
} = await useAsyncData<Country[]>(
  "explorer-countries",
  (_nuxtApp, { signal }) => getCountries(config.public.apiBase, signal),
  { server: false, default: () => [] },
);
const auth = useAuth();
const api = useTripdexApi();
await auth.initialize();
const {
  status: visitedStatus,
  error: visitedError,
  refresh: refreshVisited,
} = await useAsyncData<Country[]>(
  "private-visited-countries",
  () =>
    auth.status.value === "authenticated"
      ? getVisitedCountries(api)
      : Promise.resolve([]),
  { server: false, default: () => [] },
);
const savedTrip = ref<CreatedTrip | null>(null);
const logDialog = ref(false);
const route = useRoute();
const router = useRouter();
onMounted(() => {
  watch(() => route.query.log, (action) => {
    if (action !== "trip") return;
    logDialog.value = true;
    const { log, ...query } = route.query;
    void router.replace({ query, hash: route.hash });
  }, { immediate: true });
});
const communityRevision = ref(0);
const selectedCountryIso3 = ref<string | null>(null);
function onPersisted(): void {
  communityRevision.value++;
  if (auth.status.value === "authenticated") void refreshVisited();
}
function onCreated(trip: CreatedTrip): void {
  savedTrip.value = trip;
  logDialog.value = false;
}
</script>

<template>
  <main class="explorer-page">
    <section class="explorer-hero" aria-labelledby="page-title">
      <div>
        <span class="eyebrow"><span class="tiny-dot" />EXPLORER LE MONDE</span>
        <h1 id="page-title">Chaque pays cache une histoire.</h1>
        <p>Voir où voyage la communauté TripDex.</p>
      </div>
      <div class="explorer-signature" aria-hidden="true">
        <VIcon icon="mdi-compass-outline" size="38" /><span
          >Explore. Log. Complete.</span
        >
      </div>
      <VBtn
        class="explorer-log-action"
        color="travel-action"
        prepend-icon="mdi-plus"
        @click="logDialog = true"
      >
        Logger un voyage
      </VBtn>
    </section>
    <VDialog
      v-model="logDialog"
      class="explorer-log-dialog"
      max-width="760"
      scrollable
      aria-labelledby="explorer-log-dialog-title"
    >
      <VCard>
        <div class="explorer-log-dialog-heading">
          <h2 id="explorer-log-dialog-title">Logger un voyage</h2>
          <VBtn
            icon="mdi-close"
            variant="text"
            aria-label="Fermer"
            @click="logDialog = false"
          />
        </div>
        <div class="explorer-log-dialog-content">
          <div v-if="countriesError" class="feedback error" role="alert">
            Impossible de charger les pays.
            <button class="text-button" @click="refreshCountries()">
              Réessayer
            </button>
          </div>
          <div
            v-else-if="countriesStatus === 'success' && !countries.length"
            class="feedback error"
            role="alert"
          >
            Aucun pays disponible. Le référentiel doit être initialisé côté API.
          </div>
          <TripForm
            :countries="countries"
            :loading="countriesStatus === 'pending' || countriesStatus === 'idle'"
            @persisted="onPersisted"
            @created="onCreated"
          />
        </div>
      </VCard>
    </VDialog>
    <div v-if="savedTrip" class="feedback success" role="status">
      <strong>« {{ savedTrip.title }} » est enregistré.</strong>
      {{
        visitedStatus === "pending"
          ? "Actualisation de votre carte…"
          : visitedError
            ? "La carte n’a pas encore pu être actualisée."
            : "Votre carte est à jour."
      }}
    </div>
    <div class="explorer-layout">
      <section class="map-panel" aria-labelledby="map-title">
        <div class="map-heading">
          <div>
            <span class="eyebrow">L’ATLAS TRIPDEX</span>
            <h2 id="map-title">Le monde au rythme de la communauté</h2>
          </div>
        </div>
        <CommunityExplorer
          v-model:selected-country-iso3="selectedCountryIso3"
          :countries="countries"
          :revision="communityRevision"
        />
        <div class="map-footer">
          <template>
            <span class="footer-symbol" aria-hidden="true"
              ><VIcon icon="mdi-map-marker-outline" size="22"
            /></span>
            <div>
              <strong>Une destination. Le début d’une histoire.</strong>
              <p>
                Sélectionnez un pays sur la carte, puis gardez une trace de vos
                voyages dans votre carnet.
              </p>
            </div>
            <button
              type="button"
              class="explorer-log-link"
              @click="logDialog = true"
            >
              Logger un voyage
              <VIcon icon="mdi-arrow-down" size="16" aria-hidden="true"
            />
            </button>
          </template>
        </div>
      </section>
      <ClientOnly><CommunityActivityFeed :key="auth.sessionVersion.value" :revision="communityRevision" /></ClientOnly>
    </div>
    <section class="mt-8 pt-5 border-t" aria-labelledby="inspiration-title">
      <h2 id="inspiration-title">Inspiré par mes amis</h2>
      <ClientOnly>
        <FriendInspiration v-if="auth.profile.value" :key="auth.sessionVersion.value" :countries="countries" :revision="communityRevision" />
        <p v-else-if="auth.status.value === 'anonymous'" class="my-3">
          <NuxtLink to="/login?redirect=/">Connectez-vous</NuxtLink> pour découvrir les destinations de vos amis.
        </p>
      </ClientOnly>
    </section>
    <section class="mt-8 pt-5 border-t" aria-labelledby="traveler-search-title">
      <h2 id="traveler-search-title">Trouver des voyageurs</h2>
      <ClientOnly>
        <TravelerSearch v-if="auth.profile.value" :key="auth.sessionVersion.value" />
        <p v-else-if="auth.status.value === 'anonymous'" class="my-3">
          <NuxtLink to="/login?redirect=/">Connectez-vous</NuxtLink> pour rechercher un voyageur.
        </p>
      </ClientOnly>
    </section>
  </main>
</template>

<style scoped>
.explorer-page {
  padding-bottom: 24px;
}
.explorer-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 38px 0 32px;
}
.explorer-log-action {
  flex-shrink: 0;
  align-self: flex-start;
}
.explorer-hero h1 {
  font-size: clamp(30px, 3.2vw, 46px);
  color: rgb(var(--v-theme-ink));
  margin: 12px 0;
  letter-spacing: -1.5px;
}
.explorer-hero p {
  color: rgb(var(--v-theme-muted));
  font-size: 16px;
  line-height: 1.6;
}
.explorer-signature {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
  color: rgb(var(--v-theme-primary));
  padding: 16px 20px;
}
.explorer-signature .v-icon {
  border-radius: 50%;
  outline: 1px solid rgba(var(--v-theme-primary), 0.18);
  outline-offset: 10px;
  background: rgba(var(--v-theme-sun), 0.2);
}
.explorer-signature span {
  font-size: 10px;
  letter-spacing: 1.2px;
  margin-top: 8px;
}
.explorer-layout {
  display: grid;
  gap: 48px;
}
.map-panel {
  border-color: rgb(var(--v-theme-outline));
  background: rgb(var(--v-theme-surface));
  border-radius: var(--tripdex-radius-lg);
}
.map-heading {
  padding: 24px 28px 0;
}
.map-heading h2 {
  color: rgb(var(--v-theme-ink));
  margin-top: 6px;
}
.map-footer {
  background: rgba(var(--v-theme-ocean), 0.45);
  border-color: rgb(var(--v-theme-outline));
  min-height: 92px;
}
.map-footer p {
  color: rgb(var(--v-theme-muted));
}
.footer-symbol {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-sun), 0.2);
}
.explorer-log-link {
  padding: 0;
  border: 0;
  background: transparent;
  margin-left: auto;
  white-space: nowrap;
  cursor: pointer;
  font-size: 13px;
  font-weight: 650;
  color: rgb(var(--v-theme-primary));
  text-underline-offset: 5px;
}
.explorer-log-dialog :deep(.v-card) {
  overflow: hidden;
}
.explorer-log-dialog-heading {
  background: rgb(var(--v-theme-background));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 24px;
  border-bottom: 1px solid rgb(var(--v-theme-outline));
}
.explorer-log-dialog-heading h2 {
  margin: 0;
  color: rgb(var(--v-theme-ink));
}
.explorer-log-dialog-content {
  padding: 0 24px 24px;
}
.explorer-log-dialog :deep(.trip-panel) {
  background: rgb(var(--v-theme-surface));
  border-color: rgb(var(--v-theme-outline));
  border-radius: var(--tripdex-radius-lg);
}
.explorer-log-dialog :deep(.panel-heading p),
.explorer-log-dialog :deep(.optional),
.explorer-log-dialog :deep(.iso-label) {
  color: rgb(var(--v-theme-muted));
}
.explorer-log-dialog :deep(input),
.explorer-log-dialog :deep(select),
.explorer-log-dialog :deep(textarea) {
  color: rgb(var(--v-theme-on-surface));
  border-color: rgb(var(--v-theme-outline));
  background: rgb(var(--v-theme-surface));
}
.explorer-log-dialog :deep(input::placeholder) {
  color: rgb(var(--v-theme-muted));
}
.explorer-log-dialog :deep(.country-option.is-selected),
.explorer-log-dialog :deep(.country-chip) {
  background: rgb(var(--v-theme-ocean));
  color: rgb(var(--v-theme-primary));
}
.explorer-log-dialog :deep(.country-option input) {
  accent-color: rgb(var(--v-theme-primary));
}
@media (max-width: 1050px) {
  .explorer-signature {
    padding-inline: 8px;
  }
}
@media (max-width: 600px) {
  .explorer-hero {
    padding: 20px 0;
    gap: 16px;
  }
  .explorer-signature {
    display: none;
  }
  .explorer-hero h1 {
    font-size: 32px;
    letter-spacing: -1px;
  }
  .explorer-hero p {
    font-size: 14px;
  }
  .map-heading {
    padding: 16px 18px 0;
  }
  .map-footer {
    flex-wrap: wrap;
    gap: 12px;
  }
  .map-footer > div {
    flex: 1;
  }
  .explorer-layout {
    gap: 28px;
  }
  .explorer-hero {
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .explorer-log-action { margin-left: 0; }
  .explorer-log-dialog-content { padding-inline: 16px; }
}
</style>
