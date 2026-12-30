<script setup lang="ts">
import CountryFlag from "~/components/tripdex/CountryFlag.vue";
import { getDex, getDexPhotos } from "~/services/api/dex";

const api = useTripdexApi();
const auth = useAuth();
const { scope } = usePrivateSession();
const travelFacts = useTravelFactsInvalidation();
const owner = computed(() => auth.profile.value?.id);
const key = computed(() => "private-dex:" + scope.value.version + ":" + (owner.value ?? "anonymous") + ":" + travelFacts.cacheKey.value);
const { data, status, refresh } = useAsyncData(
  key,
  async () => {
    const requestKey = key.value;
    const response = owner.value ? await getDex(api) : { collections: [] };
    return { requestKey, collections: response.collections };
  },
  { server: false },
);
const collections = computed(() => data.value?.requestKey === key.value ? data.value.collections : []);
const selectedSlug = ref<string>();
const collection = computed(() => collections.value.find(item => item.slug === selectedSlug.value)
  ?? collections.value.find(item => item.slug === "universal-theme-parks")
  ?? collections.value[0]);

type TPhotos = Awaited<ReturnType<typeof getDexPhotos>>;
const photosByCollection = shallowRef(new Map<string, TPhotos>());
const pendingPhotos = new Set<string>();
const failed = ref(new Set<string>());
const photos = computed(() => photosByCollection.value.get(collection.value?.slug ?? "") ?? {});

watch(key, () => {
  selectedSlug.value = undefined;
  photosByCollection.value = new Map();
  failed.value = new Set();
}, { flush: "sync" });

watch([key, () => collection.value?.slug], async ([requestKey, slug]) => {
  if (!slug || !import.meta.client || photosByCollection.value.has(slug)) return;
  const request = JSON.stringify([requestKey, slug]);
  if (pendingPhotos.has(request)) return;
  pendingPhotos.add(request);
  try {
    const result = await getDexPhotos(api, slug);
    if (key.value === requestKey) {
      photosByCollection.value = new Map(photosByCollection.value).set(slug, result);
    }
  } catch {
    // Facts remain visible. Switching back can retry photo enrichment.
  } finally {
    pendingPhotos.delete(request);
  }
}, { immediate: true });

function photoFailed(placeId: string): boolean {
  return failed.value.has(JSON.stringify([collection.value?.slug, placeId]));
}

function markPhotoFailed(placeId: string): void {
  failed.value.add(JSON.stringify([collection.value?.slug, placeId]));
}
</script>

<template>
  <section class="dex mx-auto" aria-labelledby="dex-title">
    <h2 id="dex-title" class="mb-6">Dex</h2>
    <p v-if="status === 'pending' || status === 'idle'" role="status">Chargement du Dex…</p>
    <div v-else-if="status === 'error'" role="alert">
      <p>Impossible de charger le Dex.</p>
      <VBtn variant="text" color="primary" @click="refresh()">Réessayer</VBtn>
    </div>
    <template v-else-if="collection">
      <section aria-labelledby="dex-collections">
        <h2 id="dex-collections" class="mb-3">Collections</h2>
        <VRow>
          <VCol v-for="item in collections" :key="item.slug" cols="12" sm="6" lg="4">
            <button type="button" class="dex-selector pa-4"
              :aria-pressed="item.slug === collection.slug"
              @click="selectedSlug = item.slug">
              <span class="dex-selector-name">{{ item.name }}</span>
              <span class="dex-selection" v-if="item.slug === collection.slug">Sélectionnée</span>
              <span class="dex-selector-score">{{ item.visitedCount }} / {{ item.totalCount }} parcs visités</span>
            </button>
          </VCol>
        </VRow>
      </section>
      <article :key="collection.slug" class="mt-8" aria-labelledby="dex-detail">
        <h2 id="dex-detail">{{ collection.name }}</h2>
        <p class="dex-progress my-2">
          <strong>{{ collection.visitedCount }} / {{ collection.totalCount }}</strong> parcs visités
          <span v-if="collection.totalCount > 0 && collection.completed"> · Collection complète</span>
        </p>
        <p class="dex-context mb-5">{{ collection.inclusionRule }}</p>
        <p v-if="!collection.members.length" class="dex-context">Aucun membre dans cette collection.</p>
        <VRow v-else tag="ul" class="dex-members">
          <VCol v-for="member in collection.members" :key="member.placeId" tag="li" cols="12" sm="6" lg="4">
            <div class="dex-member">
              <div class="dex-media">
                <img v-if="photos[member.placeId] && !photoFailed(member.placeId)"
                  :src="photos[member.placeId]?.thumbnailUrl" :alt="member.name"
                  loading="lazy" @error="markPhotoFailed(member.placeId)">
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
                <a v-if="photos[member.placeId] && !photoFailed(member.placeId)"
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
    <ClientOnly>
      <TripdexPersonalCollections v-if="owner" :key="scope.version" />
    </ClientOnly>
  </section>
</template>

<style scoped>
.dex { max-width: 72rem; color: rgb(var(--v-theme-ink)); }
.dex h2, .dex h3 { font-family: Georgia, serif; }
.dex-selector {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: .25rem .5rem;
  width: 100%;
  height: 100%;
  text-align: left;
  color: inherit;
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 8px;
  overflow-wrap: anywhere;
}
.dex-selector:hover,
.dex-selector[aria-pressed="true"] { border-color: rgb(var(--v-theme-primary)); }
.dex-selector[aria-pressed="true"] { background: rgba(var(--v-theme-primary), .06); }
.dex-selector:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.dex-selector-name { font: 600 1.15rem Georgia, serif; }
.dex-selector-score { grid-column: 1 / -1; color: rgb(var(--v-theme-muted)); }
.dex-selection { align-self: start; color: rgb(var(--v-theme-primary)); font-size: .8rem; }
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
