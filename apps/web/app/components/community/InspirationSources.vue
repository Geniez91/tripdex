<script setup lang="ts">
import { inspirationSources } from "~/services/api/inspiration";
import type { ISourceTripPage } from "~/types/interfaces/inspiration";
import type { TPreferenceKind } from "~/types/interfaces/preferences";

const props = defineProps<{ kind: TPreferenceKind; destination: string }>();
const api = useTripdexApi();
const social = useSocialDataInvalidation();
const page = ref<ISourceTripPage | null>(null);
const pending = ref(true);
const failed = ref(false);
let offset = 0;
let generation = 0;
async function load(start: number) {
  const token = ++generation;
  offset = start;
  pending.value = true;
  page.value = null;
  failed.value = false;
  try {
    const result = await inspirationSources(
      api,
      props.kind,
      props.destination,
      start,
    );
    if (token === generation) page.value = result;
  } catch {
    if (token === generation) failed.value = true;
  } finally {
    if (token === generation) pending.value = false;
  }
}
const projection = computed(() => `${props.kind}:${props.destination}:${social.projectionKey.value}`);
watch(projection, () => {
  generation++;
  page.value = null;
  pending.value = true;
}, { flush: "sync" });
onMounted(() => watch(projection, () => void load(offset), { immediate: true }));
onBeforeUnmount(() => { generation++; });
</script>
<template>
  <div class="mt-2">
    <p v-if="pending" role="status">Chargement des voyages…</p>
    <p v-else-if="failed" role="alert">
      Voyages indisponibles.
      <VBtn variant="text" @click="load(offset)">Réessayer</VBtn>
    </p>
    <template v-else-if="page">
      <p v-if="!page.items.length">Aucun voyage visible.</p>
      <ul v-else class="ps-5">
        <li v-for="trip in page.items" :key="trip.id" class="py-1">
          <NuxtLink :to="'/community/trips/' + encodeURIComponent(trip.id)">{{
            trip.title
          }}</NuxtLink>
          · @{{ trip.username }}
        </li>
      </ul>
      <VBtn v-if="offset" variant="text" @click="load(Math.max(0, offset - 6))"
        >Précédents</VBtn
      >
      <VBtn
        v-if="page.nextOffset !== null"
        variant="text"
        @click="load(page.nextOffset)"
        >Suivants</VBtn
      >
    </template>
  </div>
</template>
