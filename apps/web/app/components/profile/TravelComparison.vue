<script setup lang="ts">
import { readComparison } from "~/services/api/traveler-profile";
const props = defineProps<{ username: string }>();
const api = useTripdexApi();
const result = ref<Awaited<ReturnType<typeof readComparison>>>();
const busy = ref(false);
const failed = ref(false);
const categories = {
  countries: "Pays",
  cities: "Villes",
  places: "Lieux",
} as const;
const groups = {
  common: "En commun",
  mine: "Uniquement chez moi",
  theirs: "Uniquement chez @" + props.username,
} as const;
async function load() {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    result.value = await readComparison(api, props.username);
  } catch {
    result.value = undefined;
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="my-6" aria-label="Comparer nos voyages">
    <details
      @toggle="($event.target as HTMLDetailsElement).open ? load() : undefined"
    >
      <summary>Comparer nos voyages</summary>
      <p v-if="busy" role="status">Chargement de la comparaison…</p>
      <p v-else-if="failed" role="alert">
        Comparaison indisponible.
        <VBtn variant="text" @click="load">Réessayer</VBtn>
      </p>
      <template v-else-if="result">
        <section
          v-for="(label, category) in categories"
          :key="category"
          class="mt-4"
        >
          <h3>{{ label }}</h3>
          <VRow no-gutters class="ga-0 ma-0"
            ><VCol v-for="(title, key) in groups" :key="key" cols="12" md="4" class="py-2 pe-md-3">
              <h4>{{ title }} · {{ result[category][key].count }}</h4>
              <ul v-if="result[category][key].count" class="ps-5">
                <li v-for="item in result[category][key].items" :key="item.id">
                  {{ item.name }}
                </li>
              </ul>
              <p v-else class="text-medium-emphasis">Aucune destination</p>
            </VCol></VRow
          >
        </section>
      </template>
    </details>
  </section>
</template>
<style scoped>
summary {
  cursor: pointer;
  padding-block: 0.65rem;
  font:
    600 1.25rem Georgia,
    serif;
}
details {
  border-block: 1px solid rgb(var(--v-theme-outline));
  padding-block: 0.4rem;
  overflow-wrap: anywhere;
}
</style>
