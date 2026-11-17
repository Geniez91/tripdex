<script setup lang="ts">
import CountryFlag from "~/components/tripdex/CountryFlag.vue";
import { getDex, getDexPhotos } from "~/services/api/dex";

const api = useTripdexApi();
const auth = useAuth();
const owner = computed(() => auth.profile.value?.id);
const key = computed(() => "private-dex:" + (owner.value ?? "anonymous"));
const { data: collection, status, refresh } = useAsyncData(
  key,
  async () => {
    const response = owner.value ? await getDex(api) : null;
    return { collection: response?.collections.find(item => item.slug === "universal-theme-parks") ?? null };
  },
  { server: false, transform: (response) => response.collection },
);
const photos = shallowRef<Awaited<ReturnType<typeof getDexPhotos>>>({});
const failed = ref(new Set<string>());
watch(() => collection.value?.slug, async (slug, _, onCleanup) => {
  photos.value = {};
  failed.value = new Set();
  if (!slug || !import.meta.client) return;
  let active = true;
  onCleanup(() => { active = false; });
  try {
    const result = await getDexPhotos(api, slug);
    if (active) photos.value = result;
  } catch {
    // The factual collection remains usable without images.
  }
}, { immediate: true });
</script>

<template>
  <main class="dex mx-auto px-4 px-sm-8 py-8 py-md-12">
    <h1 class="mb-6">Dex</h1>
    <p v-if="status === 'pending' || status === 'idle'" role="status">Chargement du Dex…</p>
    <div v-else-if="status === 'error'" role="alert">
      <p>Impossible de charger le Dex.</p>
      <VBtn variant="text" color="primary" @click="refresh()">Réessayer</VBtn>
    </div>
    <template v-else-if="collection">
      <section aria-labelledby="dex-collections">
        <h2 id="dex-collections" class="mb-3">Collections</h2>
        <VRow>
          <VCol cols="12" sm="6" lg="4">
            <div class="dex-selector pa-4">
              <p class="dex-selection">Sélectionnée</p>
              <h3>{{ collection.name }}</h3>
              <p class="mt-2">{{ collection.visitedCount }} / {{ collection.totalCount }} parcs visités</p>
              <progress :value="collection.visitedCount" :max="collection.totalCount" :aria-label="'Parcs visités · ' + collection.name" />
            </div>
          </VCol>
        </VRow>
      </section>
      <article class="mt-8" aria-labelledby="dex-detail">
        <h2 id="dex-detail">{{ collection.name }}</h2>
        <p class="dex-progress my-2">
          <strong>{{ collection.visitedCount }} / {{ collection.totalCount }}</strong> parcs visités
          <span v-if="collection.completed"> · Collection complète</span>
        </p>
        <p class="dex-context mb-5">{{ collection.inclusionRule }}</p>
        <VRow tag="ul" class="dex-members">
          <VCol v-for="member in collection.members" :key="member.placeId" tag="li" cols="12" sm="6" lg="4">
            <div class="dex-member">
              <div class="dex-media">
                <img v-if="photos[member.placeId] && !failed.has(member.placeId)"
                  :src="photos[member.placeId]?.thumbnailUrl" :alt="member.name"
                  loading="lazy" @error="failed.add(member.placeId)">
                <VIcon v-else icon="mdi-image-outline" aria-hidden="true" />
              </div>
              <div class="dex-copy pa-3">
                <h3>{{ member.name }}</h3>
                <p class="dex-geography dex-context my-1">
                  <CountryFlag :iso2="member.countryIso2" :name="member.country" />
                  <span>{{ [member.city, member.country].filter(Boolean).join(" · ") }}</span>
                </p>
                <p v-if="member.visited" class="dex-visited">
                  <VIcon icon="mdi-check" size="16" aria-hidden="true" /> Visité
                </p>
                <p v-else class="dex-context">Non visité</p>
                <a v-if="photos[member.placeId] && !failed.has(member.placeId)"
                  class="dex-credit" :href="photos[member.placeId]?.attributionUrl"
                  target="_blank" rel="noreferrer">{{ photos[member.placeId]?.attributionText }}</a>
                <TripdexPreferenceActions kind="places" :entity-id="member.placeId"
                  :eligibility="member.visited ? 'visited' : 'unvisited'" />
              </div>
            </div>
          </VCol>
        </VRow>
      </article>
    </template>
    <p v-else>Aucune collection disponible.</p>
  </main>
</template>

<style scoped>
.dex { max-width: 72rem; color: rgb(var(--v-theme-ink)); }
.dex h1, .dex h2, .dex h3 { font-family: Georgia, serif; }
.dex-selector {
  border: 1px solid rgb(var(--v-theme-primary));
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), .06);
}
.dex-selector progress { display: block; width: 100%; height: .5rem; margin-top: .6rem; accent-color: rgb(var(--v-theme-primary)); }
.dex-selection { color: rgb(var(--v-theme-primary)); font-size: .8rem; }
.dex-progress { color: rgb(var(--v-theme-primary)); }
.dex-progress strong { font-size: 1.35rem; }
.dex-context { color: rgb(var(--v-theme-muted)); }
.dex-members { list-style: none; }
.dex-member {
  height: 100%;
  overflow: hidden;
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 8px;
}
.dex-media {
  display: grid;
  place-items: center;
  position: relative;
  aspect-ratio: 16 / 9;
  background: rgba(var(--v-theme-primary), .08);
  color: rgb(var(--v-theme-muted));
}
.dex-media img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.dex-copy { min-width: 0; overflow-wrap: anywhere; }
.dex-geography { display: flex; align-items: center; gap: .5rem; }
.dex-visited { color: rgb(var(--v-theme-success)); font-weight: 600; }
.dex-credit { display: inline-block; padding-block: .35rem; color: rgb(var(--v-theme-muted)); font-size: .75rem; }
.dex-credit:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); }
@media (max-width: 599px) {
  .dex-member { display: grid; grid-template-columns: minmax(0, 28%) minmax(0, 1fr); }
  .dex-media { aspect-ratio: auto; min-height: 5rem; }
}
</style>
