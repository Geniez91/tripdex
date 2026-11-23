<script setup lang="ts">
import { friendTrip } from "~/services/api/activity";
import type { IFriendTrip } from "~/types/interfaces/activity";
import { formatTripPeriod } from "~/utils/dates";
const props = defineProps<{ id: string }>(),
  api = useTripdexApi();
const trip = ref<IFriendTrip>(),
  failed = ref(false);
async function load() {
  failed.value = false;
  try {
    trip.value = await friendTrip(api, props.id);
  } catch {
    trip.value = undefined;
    failed.value = true;
  }
}
onMounted(load);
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
