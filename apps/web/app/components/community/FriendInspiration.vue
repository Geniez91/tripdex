<script setup lang="ts">
import PreferenceActions from "~/components/tripdex/PreferenceActions.vue";
import InspirationSources from "./InspirationSources.vue";
import { inspiredDestinations } from "~/services/api/inspiration";
import type { IInspirationPage } from "~/types/interfaces/inspiration";
import type { TPreferenceKind } from "~/types/interfaces/preferences";

const props = defineProps<{ revision: number }>();
const api = useTripdexApi();
const labels = {
  countries: "Pays",
  cities: "Villes",
  places: "Lieux",
} as const;
const kind = ref<TPreferenceKind>("countries");
const page = ref<IInspirationPage | null>(null);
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
watch(kind, () => load(0));
watch(() => props.revision, () => load(offset));
onMounted(() => load(0));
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
        <VCol v-for="item in page.items" :key="item.id" cols="12" sm="6" lg="4">
          <article class="destination pa-4 rounded-lg border">
            <h3>{{ item.name }}</h3>
            <p class="text-medium-emphasis">
              Visitée par {{ item.friendCount }}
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
.destination {
  background: rgb(var(--v-theme-surface));
  overflow-wrap: anywhere;
}
</style>
