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
const { scope } = usePrivateSession();
const social = useSocialDataInvalidation();
const profile = ref<ITravelerProfile>();
const loading = ref(false);
const mutating = ref(false);
const busy = computed(() => loading.value || mutating.value);
const failed = ref(false);
const currentOffset = ref(0);
let generation = 0;
const projection = computed(() => `${props.username}:${social.relationshipsKey.value}:${social.visibilityKey.value}`);
async function load(offset = 0) {
  const token = ++generation;
  loading.value = true;
  failed.value = false;
  try {
    const page = await readTraveler(api, props.username, offset);
    if (token !== generation) return;
    currentOffset.value = offset;
    profile.value = page;
  } catch {
    if (token !== generation) return;
    profile.value = undefined;
    failed.value = true;
  } finally {
    if (token === generation) loading.value = false;
  }
}
async function mutate(action: "request" | "accept" | "remove") {
  if (busy.value) return;
  const version = scope.value.version;
  const accessChanged = action === "accept" || (action === "remove" && profile.value?.relationship === "friends");
  mutating.value = true;
  try {
    if (action === "request") await requestFriendship(api, props.username);
    else await changeConnection(api, action, props.username);
    if (version === scope.value.version) social.invalidateRelationships(accessChanged);
  } catch {
    if (version === scope.value.version) {
      profile.value = undefined;
      failed.value = true;
    }
  } finally {
    if (version === scope.value.version) mutating.value = false;
  }
}
watch(projection, () => {
  generation++;
  profile.value = undefined;
  failed.value = false;
  loading.value = false;
}, { flush: "sync" });
watch(() => scope.value.version, () => { mutating.value = false; }, { flush: "sync" });
onMounted(() => watch(projection, () => void load(currentOffset.value), { immediate: true }));
onBeforeUnmount(() => { generation++; });
</script>
<template>
  <section v-if="profile" class="traveler-profile">
    <h1>@{{ profile.username }}</h1>
    <div class="d-flex flex-wrap ga-2 my-3">
      <VBtn
        v-if="profile.relationship === 'none'"
        :disabled="busy"
        @click="mutate('request')"
        >Demander en ami</VBtn
      >
      <VBtn
        v-if="profile.relationship === 'incoming'"
        :disabled="busy"
        @click="mutate('accept')"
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
        @click="mutate('remove')"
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
