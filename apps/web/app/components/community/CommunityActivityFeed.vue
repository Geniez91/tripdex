<script setup lang="ts">
import { notebookPage, openContest } from "~/services/api/activity";
import type {
  INotebookEntry,
  TNotebookFilter,
} from "~/types/interfaces/activity";
import CommunityPhotoContestCard from "./CommunityPhotoContestCard.vue";
import { formatDate, formatTripPeriod } from "~/utils/dates";

const props = defineProps<{ revision: number }>();
const api = useTripdexApi();
const { profile, status, sessionVersion } = useAuth();
const filter = ref<TNotebookFilter>("all");
const labels = {
  all: "Tout",
  public: "Public",
  friends: "Amis",
  personal: "Personnel",
} as const;
const items = ref<INotebookEntry[]>([]);
const cursor = ref<string | null>(null);
const loading = ref(true);
const error = ref(false);
const contest = ref<Awaited<ReturnType<typeof openContest>>>();
let generation = 0;
async function load(append = false) {
  const token = ++generation;
  if (!append) {
    items.value = [];
    cursor.value = null;
  }
  error.value = false;
  loading.value = true;
  if (status.value === "error") {
    loading.value = false;
    error.value = true;
    return;
  }
  if (status.value !== "authenticated" && status.value !== "anonymous") return;
  try {
    if (!append && filter.value === "all") await loadContest();
    if (token !== generation) return;
    const page = await notebookPage(
      api,
      filter.value,
      append ? (cursor.value ?? undefined) : undefined,
      filter.value === "all" ? contest.value?.contest.id : undefined,
    );
    if (token !== generation) return;
    items.value = append ? [...items.value, ...page.items] : page.items;
    cursor.value = page.nextCursor;
  } catch {
    if (token === generation) error.value = true;
  } finally {
    if (token === generation) loading.value = false;
  }
}
let contestGeneration = 0;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
async function loadContest() {
  const token = ++contestGeneration;
  clearTimeout(expiryTimer);
  contest.value = null;
  if (status.value !== "authenticated" && status.value !== "anonymous") return;
  try {
    const current = await openContest(api);
    if (token !== contestGeneration || !current) return;
    const remaining = Date.parse(current.contest.endsAt) - Date.now();
    if (remaining <= 0) return;
    contest.value = current;
    expiryTimer = setTimeout(refresh, Math.min(remaining, 2147483647));
  } catch {
    // The journal remains available if the featured contest cannot load.
  }
}
function refresh() {
  if (document.visibilityState === "visible") {
    void load();
  }
}
onMounted(() => {
  watch(
    [filter, status, sessionVersion, () => props.revision],
    () => void load(),
    { immediate: true, flush: "sync" },
  );
  document.addEventListener("visibilitychange", refresh);
});
onBeforeUnmount(() => {
  generation++;
  contestGeneration++;
  clearTimeout(expiryTimer);
  document.removeEventListener("visibilitychange", refresh);
});
</script>
<template>
  <section class="notebook mt-8" aria-labelledby="notebook-title">
    <h2 id="notebook-title">Carnet commun</h2>
    <p class="text-medium-emphasis mb-3">
      Les voyages partagés et les pages de votre journal.
    </p>
    <CommunityPhotoContestCard
      v-if="filter === 'all' && contest?.contest"
      :contest="contest.contest"
    />
    <VTabs v-model="filter" aria-label="Filtrer le carnet" class="mb-4">
      <VTab
        v-for="(label, key) in labels"
        :key="key"
        :value="key"
        :disabled="!profile && (key === 'personal' || key === 'friends')"
        >{{ label }}</VTab
      >
    </VTabs>
    <p v-if="error" role="alert">
      Le carnet est indisponible.
      <VBtn variant="text" @click="load(!!cursor)">Réessayer</VBtn>
    </p>
    <p v-if="loading" role="status">Chargement du carnet…</p>
    <p v-else-if="!error && !items.length" role="status">
      Aucune activité pour ce filtre.
    </p>
    <VCard
      v-for="item in items"
      :key="item.kind + item.id"
      tag="article"
      elevation="1"
      class="mb-4 overflow-hidden"
    >
      <VRow v-if="item.kind === 'TRIP_STARTED'" no-gutters>
        <VCol cols="12" md="4" class="cover d-flex align-center justify-center">
          <VImg
            v-if="item.coverUrl"
            :src="item.coverUrl"
            height="190"
            cover
            alt=""
            ><template #error
              ><div class="d-flex h-100 align-center justify-center">
                <VIcon
                  icon="mdi-map-outline"
                  size="42"
                  aria-hidden="true"
                /></div></template
          ></VImg>
          <VIcon
            v-else
            icon="mdi-map-outline"
            size="42"
            color="primary"
            aria-hidden="true"
          />
        </VCol>
        <VCol cols="12" md="8" class="pa-4 pa-md-6">
          <div class="d-flex align-center ga-2 flex-wrap">
            <VAvatar size="32" color="surface-variant"
              ><VImg v-if="item.avatarUrl" :src="item.avatarUrl" alt="" /><span
                v-else
                aria-hidden="true"
                >{{ item.username?.slice(0, 2).toUpperCase() }}</span
              ></VAvatar
            >
            <NuxtLink :to="'/u/' + encodeURIComponent(item.username!)"
              >@{{ item.username }}</NuxtLink
            >
            <span class="text-medium-emphasis">A commencé un voyage</span>
          </div>
          <h3 class="my-2">
            <NuxtLink
              :to="(item.mine ? '/trips/' : '/community/trips/') + item.id"
              >{{ item.title }}</NuxtLink
            >
          </h3>
          <p>{{ formatTripPeriod(item.date, item.endDate) }}</p>
          <VRating
            v-if="item.rating !== null"
            :model-value="item.rating"
            readonly
            density="compact"
            size="small"
            color="secondary"
            :aria-label="item.rating + ' sur 5'"
          />
          <p v-if="item.review" class="mt-1">{{ item.review }}</p>
        </VCol>
      </VRow>
      <div v-else-if="item.kind === 'PHOTO_CONTEST_OPENED'" class="pa-4">
        Concours photo · {{ formatDate(item.date, "editorial") }}
        <h3>
          <NuxtLink :to="'/community/photo-contests/' + item.id">{{
            item.title
          }}</NuxtLink>
        </h3>
      </div>
      <div v-else class="pa-4">
        <span class="text-medium-emphasis"
          >{{
            item.kind === "ACHIEVEMENT_UNLOCKED"
              ? "Succès obtenu"
              : "Collection complétée"
          }}
          · {{ formatDate(item.date, "editorial") }}</span
        >
        <h3>{{ item.title }}</h3>
      </div>
    </VCard>
    <VBtn
      v-if="cursor && !error"
      :loading="loading"
      variant="outlined"
      @click="load(true)"
      >Voir les activités suivantes</VBtn
    >
  </section>
</template>
<style scoped>
.notebook {
  overflow-wrap: anywhere;
}
.notebook :deep([class*="v-col-"]) {
  box-sizing: border-box;
  min-width: 0;
}
.cover {
  min-height: 120px;
  background:
    repeating-linear-gradient(
      0deg,
      transparent 0 20px,
      rgba(var(--v-theme-primary), 0.06) 20px 21px
    ),
    rgb(var(--v-theme-ocean));
}
</style>
