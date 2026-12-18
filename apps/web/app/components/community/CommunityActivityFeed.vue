<script setup lang="ts">
import { notebookPage, openContest } from "~/services/api/activity";
import type {
  INotebookEntry,
  TNotebookFilter,
} from "~/types/interfaces/activity";
import CommunityPhotoContestCard from "./CommunityPhotoContestCard.vue";
import { formatDate, formatTripPeriod } from "~/utils/dates";

import { travelThemes } from "~/components/progression/achievementPresentation";

const activities = {
  TRIP_STARTED: { color: "rgb(var(--v-theme-info))", icon: "mdi-airplane-takeoff", label: "a commencé un voyage" },
  ACHIEVEMENT_UNLOCKED: { color: "rgb(var(--v-theme-success))", icon: "mdi-trophy", label: "Tu as débloqué un succès" },
  PHOTO_CONTEST_OPENED: { color: "rgb(var(--v-theme-warning))", icon: "mdi-camera", label: "Concours photo" },
  COLLECTION_COMPLETED: { color: travelThemes.violet.accent, icon: "mdi-book-check", label: "Tu as complété une collection" },
} satisfies Record<INotebookEntry["kind"], { color: string; icon: string; label: string }>;
const props = defineProps<{ revision: number }>();
const api = useTripdexApi();
const { profile, status, sessionVersion } = useAuth();
const social = useSocialDataInvalidation();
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
const showFeatured = computed(() => filter.value === "all" && !!contest.value?.contest);
const projection = computed(() => `${filter.value}:${status.value}:${sessionVersion.value}:${props.revision}:${filter.value === "personal" ? "owner" : social.projectionKey.value}`);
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
    projection,
    () => void load(),
    { immediate: true },
  );
  document.addEventListener("visibilitychange", refresh);
});
watch(projection, () => {
  generation++;
  contestGeneration++;
  items.value = [];
  cursor.value = null;
  contest.value = null;
  clearTimeout(expiryTimer);
}, { flush: "sync" });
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
      v-if="showFeatured && contest?.contest"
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
    <p v-else-if="!error && !items.length && !showFeatured" role="status">
      Aucune activité pour ce filtre.
    </p>
    <VCard
      v-for="item in items"
      :key="item.kind + item.id"
      tag="article"
      elevation="1"
      class="activity-entry mb-4 overflow-hidden"
      :style="{ '--entry-color': activities[item.kind].color }"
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
            <VIcon class="entry-icon" :icon="activities[item.kind].icon" size="20" aria-hidden="true" />
            <VAvatar size="32" color="surface-variant"
              ><VImg v-if="item.avatarUrl" :src="item.avatarUrl" alt="" /><span
                v-else
                aria-hidden="true"
                >{{ item.username?.slice(0, 2).toUpperCase() }}</span
              ></VAvatar
            >
            <NuxtLink class="journal-link" :to="'/u/' + encodeURIComponent(item.username!)"
              >@{{ item.username }}</NuxtLink
            >
            <span class="text-medium-emphasis">{{ activities[item.kind].label }}</span>
          </div>
          <h3 class="my-2">
            <NuxtLink
              class="journal-link journal-title-link"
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
      <div v-else class="pa-4 pa-md-5">
        <div class="d-flex align-center ga-2">
          <VIcon class="entry-icon" :icon="activities[item.kind].icon" size="20" aria-hidden="true" />
          <span>{{ activities[item.kind].label }}</span>
        </div>
        <h3 class="mt-2">{{ item.title }}</h3>
        <p class="text-body-2 text-medium-emphasis">{{ formatDate(item.date, "editorial") }}</p>
        <template v-if="item.kind === 'PHOTO_CONTEST_OPENED'">
          <p class="mt-2">Découvre le concours photo consacré à ce pays.</p>
          <VBtn class="contest-link mt-4 px-0" :to="'/community/photo-contests/' + item.id" variant="text" color="primary" append-icon="mdi-arrow-top-right">Voir le concours</VBtn>
        </template>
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
.activity-entry { border-inline-start: 4px solid var(--entry-color); }
.entry-icon { color: var(--entry-color); }
.journal-link { color: rgb(var(--v-theme-primary)); text-decoration-color: rgba(var(--v-theme-primary), .42); text-underline-offset: .18em; }
.journal-title-link { text-decoration-thickness: 1.5px; }
.journal-link:hover { color: rgb(var(--v-theme-info)); text-decoration-color: currentColor; text-decoration-thickness: 2px; }
.journal-link:focus-visible { border-radius: 2px; outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 3px; }
.contest-link { min-height: 44px; font-weight: 650; }
.contest-link:hover { text-decoration: underline; text-underline-offset: .2em; }
.contest-link:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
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
