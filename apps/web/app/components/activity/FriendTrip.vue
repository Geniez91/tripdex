<script setup lang="ts">
import { friendTrip } from "~/services/api/activity";
import type { IFriendTrip } from "~/types/interfaces/activity";
import { formatTripPeriod } from "~/utils/dates";
const props = defineProps<{ id: string }>(),
  api = useTripdexApi();
const social = useSocialDataInvalidation();
const trip = ref<IFriendTrip>(),
  failed = ref(false);
let generation = 0;
async function load() {
  const token = ++generation;
  failed.value = false;
  try {
    const result = await friendTrip(api, props.id);
    if (token === generation) trip.value = result;
  } catch {
    if (token !== generation) return;
    trip.value = undefined;
    failed.value = true;
  }
}
const projection = computed(() => `${props.id}:${social.projectionKey.value}`);
watch(projection, () => {
  generation++;
  trip.value = undefined;
  failed.value = false;
}, { flush: "sync" });
onMounted(() => watch(projection, () => void load(), { immediate: true }));
onBeforeUnmount(() => { generation++; });
</script>
<template>
  <article v-if="trip">
    <NuxtLink :to="'/u/' + encodeURIComponent(trip.username)"
      >@{{ trip.username }}</NuxtLink
    >
    <h1>{{ trip.title }}</h1>
    <p>{{ formatTripPeriod(trip.date, trip.endDate) }}</p>
    <VImg v-if="trip.coverUrl" :src="trip.coverUrl" max-height="420" alt="" />
  </article>
  <p v-else-if="failed" role="alert">
    Voyage indisponible. <VBtn variant="text" @click="load">Réessayer</VBtn>
  </p>
  <p v-else role="status">Chargement…</p>
</template>
