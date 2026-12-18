<script setup lang="ts">
import PreferenceActions from "~/components/tripdex/PreferenceActions.vue";
import InspirationSources from "./InspirationSources.vue";
import { inspiredDestinations } from "~/services/api/inspiration";
import type { IInspirationPage } from "~/types/interfaces/inspiration";
import type { TPreferenceKind } from "~/types/interfaces/preferences";

import CountryFlag from "~/components/tripdex/CountryFlag.vue";
import type { Country } from "~/types/tripdex";
import type { CountryMemory } from "~/types/interfaces/photo-contests";

const props = defineProps<{ revision: number; countries: Country[] }>();
const byId = computed(() => new Map(props.countries.map(country => [country.id, country])));
const memories = useState<Record<string, CountryMemory>>("public-country-memory-by-slug", () => ({}));
const failedPhotos = ref(new Set<string>());
const api = useTripdexApi();
const social = useSocialDataInvalidation();
const labels = {
  countries: "Pays",
  cities: "Villes",
  places: "Lieux",
} as const;
const kind = ref<TPreferenceKind>("countries");
const page = ref<IInspirationPage | null>(null);
const cards = computed(() => (page.value?.items ?? []).map(item => {
  const country = kind.value === "countries" ? byId.value.get(item.id) : byId.value.get(item.countryId ?? "");
  const memory = kind.value === "countries" && country ? memories.value[country.slug] : undefined;
  const photo = memory && !failedPhotos.value.has(memory.imageUrl) ? memory : undefined;
  const image = item.image && !failedPhotos.value.has(item.image.thumbnailUrl) ? item.image : undefined;
  return { item, country, photo, image };
}));
const expanded = ref<string | null>(null);
const pending = ref(true);
const failed = ref(false);
let generation = 0;
let offset = 0;
async function load(start: number) {
  const current = ++generation;
  offset = start;
  expanded.value = null;
  pending.value = true;
  page.value = null;
  failed.value = false;
  try {
    const result = await inspiredDestinations(api, kind.value, start);
    if (generation === current) page.value = result;
  } catch {
    if (generation === current) failed.value = true;
  } finally {
    if (generation === current) pending.value = false;
  }
}
const projection = computed(() => `${kind.value}:${props.revision}:${social.projectionKey.value}`);
watch(projection, () => {
  generation++;
  page.value = null;
  expanded.value = null;
  pending.value = true;
}, { flush: "sync" });
onMounted(() => watch(projection, (key, previous) => {
  const sameKind = previous?.split(":")[0] === kind.value;
  void load(sameKind ? offset : 0);
}, { immediate: true }));
onBeforeUnmount(() => { generation++; });
</script>

<template>
  <div class="mt-3">
    <div
      role="group"
      aria-label="Type de destination"
      class="d-flex flex-wrap ga-2 mb-4"
    >
      <VBtn
        v-for="(label, key) in labels"
        :key="key"
        :aria-pressed="kind === key"
        :variant="kind === key ? 'tonal' : 'text'"
        color="primary"
        @click="kind = key"
        >{{ label }}</VBtn
      >
    </div>
    <p v-if="pending" role="status">Chargement des destinations…</p>
    <p v-else-if="failed" role="alert">
      Destinations indisponibles.
      <VBtn variant="text" @click="load(offset)">Réessayer</VBtn>
    </p>
    <template v-else-if="page">
      <p v-if="!page.hasFriends">
        Ajoutez un ami pour découvrir ses destinations.
      </p>
      <p v-else-if="!page.items.length">
        {{ offset ? "Aucune destination sur cette page." : "Aucune nouvelle destination à découvrir dans cette catégorie." }}
      </p>
      <VRow v-else dense>
        <VCol v-for="{ item, country, photo, image } in cards" :key="item.id" cols="12" sm="6" lg="4">
          <article class="destination pa-4 rounded-lg border">
            <div class="country-media">
              <img v-if="photo" :src="photo.imageUrl" alt="" loading="lazy" decoding="async" @error="failedPhotos.add(photo.imageUrl)" />
              <img v-else-if="image" :src="image.thumbnailUrl" alt="" loading="lazy" decoding="async" @error="failedPhotos.add(image.thumbnailUrl)" />
              <CountryFlag v-else-if="country && kind === 'countries'" :iso2="country.iso2" loading="lazy" aria-hidden="true" />
              <VIcon v-else :icon="kind === 'cities' ? 'mdi-city' : kind === 'places' ? 'mdi-map-marker' : 'mdi-earth'" aria-hidden="true" />
              <small v-if="photo">Souvenir de @{{ photo.user.username }}</small>
              <small v-if="image"><a :href="image.attributionUrl" target="_blank" rel="noopener noreferrer">{{ image.attributionText }}</a></small>
            </div>
            <h3><NuxtLink v-if="country && kind === 'countries'" :to="'/countries/' + country.slug">{{ item.name }}</NuxtLink><template v-else>{{ item.name }}</template></h3>
            <NuxtLink v-if="country && kind !== 'countries'" :to="'/countries/' + country.slug">Voir le pays</NuxtLink>
            <p class="text-medium-emphasis">
              <VIcon icon="mdi-account-multiple-outline" size="17" aria-hidden="true" />
              {{ kind === "cities" ? "Visitée" : "Visité" }} par {{ item.friendCount }}
              {{ item.friendCount === 1 ? "ami" : "amis" }}
            </p>
            <VBtn
              class="mt-2"
              variant="text"
              color="primary"
              :aria-expanded="expanded === item.id"
              @click="expanded = expanded === item.id ? null : item.id"
              >{{
                expanded === item.id
                  ? "Masquer les voyages"
                  : "Voir les voyages"
              }}</VBtn
            >
            <InspirationSources
              v-if="expanded === item.id"
              :kind="kind"
              :destination="item.id"
            />
            <PreferenceActions
              v-if="kind !== 'cities'"
              :kind="kind"
              :entity-id="item.id"
              eligibility="unvisited"
              want-to-go-only
            />
          </article>
        </VCol>
      </VRow>
      <VBtn
        v-if="offset"
        class="mt-3"
        variant="text"
        @click="load(Math.max(0, offset - 6))"
        >Destinations précédentes</VBtn
      >
      <VBtn
        v-if="page.nextOffset !== null"
        class="mt-3"
        variant="text"
        @click="load(page.nextOffset)"
        >Destinations suivantes</VBtn
      >
    </template>
  </div>
</template>
<style scoped>
.country-media {
  position: relative;
  aspect-ratio: 3 / 1;
  display: grid;
  place-items: center;
  margin: -1rem -1rem .75rem;
  overflow: hidden;
  background: repeating-linear-gradient(0deg, transparent 0 19px, rgba(var(--v-theme-primary), .06) 19px 20px),
    repeating-linear-gradient(90deg, transparent 0 19px, rgba(var(--v-theme-primary), .06) 19px 20px), rgb(var(--v-theme-ocean));
}
.country-media > img:not(.country-flag) { width: 100%; height: 100%; position: absolute; inset: 0; object-fit: cover; }
.country-media :deep(.country-flag) { height: 35%; max-width: 30%; }
.country-media small { position: absolute; bottom: 0; right: 0; padding: 2px 6px; background: #182c40; color: white; }
.country-media small a { color: inherit; }
.destination h3 a { color: inherit; text-underline-offset: .14em; }
.destination { overflow: hidden;
  background: rgb(var(--v-theme-surface));
  overflow-wrap: anywhere;
}
</style>
