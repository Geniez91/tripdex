<script setup lang="ts">
import { friendActivity, personalActivity } from "~/services/api/activity";
import type { IActivityItem, IFriendTrip } from "~/types/interfaces/activity";
import { formatDate } from "~/utils/dates";
const props = defineProps<{ friends?: boolean }>();
const api = useTripdexApi();
const items = ref<(IActivityItem | IFriendTrip)[]>([]);
const next = ref<number | null>(null);
const offset = ref(0);
const pending = ref(true),
  failed = ref(false);
const labels = {
  TRIP_STARTED: "Début de voyage",
  ACHIEVEMENT_UNLOCKED: "Succès observé",
  COLLECTION_COMPLETED: "Collection complétée",
};
async function load(page: number) {
  pending.value = true;
  failed.value = false;
  offset.value = page;
  items.value = [];
  next.value = null;
  try {
    const result = props.friends
      ? await friendActivity(api, page)
      : await personalActivity(api, page);
    items.value = result.items;
    next.value = result.nextOffset;
  } catch {
    failed.value = true;
  } finally {
    pending.value = false;
  }
}
onMounted(() => load(0));
</script>
<template>
  <section
    class="py-5"
    :aria-label="friends ? 'Voyages de mes amis' : 'Mon activité'"
  >
    <h2>{{ friends ? "Voyages de mes amis" : "Mon activité" }}</h2>
    <p v-if="pending" role="status">Chargement…</p>
    <p v-else-if="failed" role="alert">
      Activité indisponible.
      <VBtn variant="text" @click="load(offset)">Réessayer</VBtn>
    </p>
    <p v-else-if="!items.length" class="mt-3">Aucune activité à afficher.</p>
    <ol v-else class="activity-list">
      <li v-for="item in items" :key="item.kind + item.id">
        <p class="text-medium-emphasis">
          <time :datetime="item.date">{{ formatDate(item.date) }}</time> ·
          {{ labels[item.kind] }}
        </p>
        <template v-if="'username' in item">
          <NuxtLink :to="'/community/trips/' + item.id">{{
            item.title
          }}</NuxtLink>
          <p>
            par
            <NuxtLink :to="'/u/' + encodeURIComponent(item.username)"
              >@{{ item.username }}</NuxtLink
            >
          </p>
        </template>
        <NuxtLink
          v-else-if="item.kind === 'TRIP_STARTED'"
          :to="'/trips/' + item.id"
          >{{ item.title }}</NuxtLink
        >
        <strong v-else>{{ item.title }}</strong>
      </li>
    </ol>
    <VBtn
      v-if="offset"
      variant="text"
      :disabled="pending"
      @click="load(Math.max(0, offset - 12))"
      >Précédent</VBtn
    >
    <VBtn
      v-if="next !== null"
      variant="text"
      :disabled="pending"
      @click="load(next)"
      >Suivant</VBtn
    >
  </section>
</template>
<style scoped>
.activity-list {
  list-style: none;
  padding: 0;
  margin-top: 1rem;
}
.activity-list li {
  border-top: 1px solid rgb(var(--v-theme-outline));
  padding: 0.85rem 0;
  overflow-wrap: anywhere;
}
.activity-list li > a,
.activity-list strong {
  font:
    600 1.18rem Georgia,
    serif;
}
</style>
