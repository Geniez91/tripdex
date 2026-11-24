<script setup lang="ts">
import TravelComparison from "./TravelComparison.vue";
import {
  readTraveler,
  requestFriendship,
} from "~/services/api/traveler-profile";
import { changeConnection } from "~/services/api/connections";
import type { ITravelerProfile } from "~/types/interfaces/traveler-profile";
import { formatTripPeriod } from "~/utils/dates";
const props = defineProps<{ username: string }>();
const api = useTripdexApi();
const profile = ref<ITravelerProfile>();
const busy = ref(false);
const failed = ref(false);
const currentOffset = ref(0);
async function load(offset = 0, action?: "request" | "accept" | "remove") {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    if (action === "request") await requestFriendship(api, props.username);
    else if (action) await changeConnection(api, action, props.username);
    const page = await readTraveler(api, props.username, offset);
    currentOffset.value = offset;
    profile.value = page;
  } catch {
    profile.value = undefined;
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
onMounted(() => load());
</script>
<template>
  <section v-if="profile" class="traveler-profile">
    <h1>@{{ profile.username }}</h1>
    <div class="d-flex flex-wrap ga-2 my-3">
      <VBtn
        v-if="profile.relationship === 'none'"
        :disabled="busy"
        @click="load(0, 'request')"
        >Demander en ami</VBtn
      >
      <VBtn
        v-if="profile.relationship === 'incoming'"
        :disabled="busy"
        @click="load(0, 'accept')"
        >Accepter la demande</VBtn
      >
      <VBtn
        v-if="
          ['incoming', 'outgoing', 'friends'].includes(
            profile.relationship ?? '',
          )
        "
        variant="text"
        :disabled="busy"
        @click="load(0, 'remove')"
      >
        {{
          profile.relationship === "incoming"
            ? "Refuser"
            : profile.relationship === "outgoing"
              ? "Annuler la demande"
              : "Retirer des amis"
        }}
      </VBtn>
    </div>
    <TravelComparison v-if="profile.relationship && profile.relationship !== 'owner' && !busy" :username="profile.username" />
    <h2 class="mb-4">Journal de voyage</h2>
    <p v-if="!profile.trips.length">Aucun voyage à afficher.</p>
    <VRow v-else class="ma-0 w-100 ga-0"
      ><VCol
        v-for="trip in profile.trips"
        :key="trip.id"
        cols="12"
        sm="6"
        :lg="profile.trips.length === 2 ? 6 : 4"
      >
        <VCard tag="article" variant="elevated" :elevation="1" height="100%">
          <VImg
            v-if="trip.coverUrl"
            :src="trip.coverUrl"
            :aspect-ratio="2"
            cover
            alt=""
          />
          <div class="pa-4 pa-md-6">
            <h3>{{ trip.title }}</h3>
            <p class="mt-2 text-medium-emphasis"><VIcon icon="mdi-calendar-outline" size="16" aria-hidden="true" /> {{ formatTripPeriod(trip.startDate, trip.endDate) }}</p>
          </div>
        </VCard>
      </VCol></VRow
    >
    <VBtn
      v-if="currentOffset"
      class="mt-4 me-2"
      :disabled="busy"
      @click="load(Math.max(0, currentOffset - 12))"
      >Page précédente</VBtn
    >
    <VBtn
      v-if="profile.nextOffset !== null"
      class="mt-4"
      :disabled="busy"
      @click="load(profile.nextOffset)"
      >Page suivante</VBtn
    >
  </section>
  <div v-else-if="failed" role="status">
    Profil indisponible. <VBtn variant="text" @click="load()">Réessayer</VBtn>
  </div>
  <p v-else role="status">Chargement du profil…</p>
</template>

<style scoped>
.traveler-profile :deep([class*="v-col-"]),
.traveler-profile :deep(.v-card) { box-sizing: border-box; }
</style>
