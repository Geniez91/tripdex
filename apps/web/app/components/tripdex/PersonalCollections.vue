<script setup lang="ts">
import {
  deletePersonalCollection, getPersonalCollection, getPersonalCollections,
  savePersonalCollection, searchCollectionPlaces, updateCollectionPlace,
} from "~/services/api/personal-collections";
import type {
  IPersonalCollection, IPersonalCollectionDetail, IPersonalCollectionPlace,
} from "~/types/interfaces/personal-collections";

const api = useTripdexApi();
const { scope } = usePrivateSession();
const travelFacts = useTravelFactsInvalidation();
const sessionVersion = scope.value.version;
const collections = ref<IPersonalCollection[]>([]);
const nextOffset = ref<number | null>(null);
const detail = ref<IPersonalCollectionDetail>();
const selectedId = ref<string>();
const loading = ref(false);
const loaded = ref(false);
const busy = ref(false);
const loadError = ref(false);
const actionError = ref("");
const editor = ref<"create" | "rename" | null>(null);
const confirming = ref(false);
const name = ref("");
const query = ref("");
const results = ref<IPersonalCollectionPlace[] | null>(null);
const searching = ref(false);
const searchError = ref(false);
const today = () => new Date().toISOString().slice(0, 10);
let loadedDay = today();
let active = true;
let refreshPending = false;
let searchRequest = 0;
const isCurrent = () => active && scope.value.version === sessionVersion;

async function loadDetail(id: string) {
  try {
    const current = await getPersonalCollection(api, id);
    if (isCurrent()) detail.value = current;
  } catch (error) {
    if (!isCurrent()) return;
    if (typeof error !== "object" || error === null || !("statusCode" in error) || error.statusCode !== 404) throw error;
    selectedId.value = undefined;
    detail.value = undefined;
    collections.value = collections.value.filter(item => item.id !== id);
  }
}

async function load(reset = true) {
  if (!isCurrent()) return;
  if (loading.value || busy.value) {
    if (reset) refreshPending = true;
    return;
  }
  loading.value = true;
  loadError.value = false;
  const day = today();
  try {
    const offset = reset ? 0 : nextOffset.value;
    if (offset === null) return;
    const page = await getPersonalCollections(api, offset);
    if (!isCurrent()) return;
    const rows = reset ? page.collections : [...collections.value, ...page.collections];
    collections.value = [...new Map(rows.map(row => [row.id, row])).values()];
    nextOffset.value = page.nextOffset;
    if (reset && selectedId.value) await loadDetail(selectedId.value);
    if (!isCurrent()) return;
    loaded.value = true;
    loadedDay = day;
  } catch {
    if (isCurrent()) loadError.value = true;
  } finally {
    loading.value = false;
    if (refreshPending && isCurrent()) {
      refreshPending = false;
      void load();
    }
  }
}

async function select(id: string) {
  if (busy.value || loading.value || !isCurrent()) return;
  selectedId.value = id;
  loadError.value = false;
  detail.value = undefined;
  actionError.value = "";
  query.value = "";
  results.value = null;
  searchError.value = false;
  searchRequest++;
  searching.value = false;
  loading.value = true;
  try {
    await loadDetail(id);
  } catch {
    if (isCurrent()) loadError.value = true;
  } finally {
    loading.value = false;
    if (refreshPending && isCurrent()) {
      refreshPending = false;
      void load();
    }
  }
}

function openEditor(mode: "create" | "rename") {
  name.value = mode === "rename" ? detail.value?.name ?? "" : "";
  actionError.value = "";
  editor.value = mode;
}

async function mutate(action: () => Promise<void>, error: string) {
  if (busy.value || loading.value || !isCurrent()) return;
  busy.value = true;
  actionError.value = "";
  let succeeded = false;
  try {
    await action();
    succeeded = true;
  } catch {
    if (isCurrent()) actionError.value = error;
  } finally {
    busy.value = false;
    if (isCurrent() && (succeeded || refreshPending)) {
      refreshPending = false;
      void load();
    }
  }
}

async function save() {
  const value = name.value.trim();
  if (!value || value.length > 100) return;
  const id = editor.value === "rename" ? selectedId.value : undefined;
  await mutate(async () => {
    const saved = await savePersonalCollection(api, value, id);
    if (!isCurrent()) return;
    if (!id) {
      selectedId.value = saved.id;
      detail.value = { ...saved, members: [] };
      results.value = null;
      query.value = "";
      searchError.value = false;
      searchRequest++;
      searching.value = false;
    } else if (detail.value) {
      detail.value = { ...detail.value, name: saved.name };
    }
    editor.value = null;
  }, "Impossible d’enregistrer la collection.");
}

async function removeCollection() {
  const id = selectedId.value;
  if (!id) return;
  await mutate(async () => {
    await deletePersonalCollection(api, id);
    if (!isCurrent()) return;
    selectedId.value = undefined;
    detail.value = undefined;
    confirming.value = false;
  }, "Impossible de supprimer la collection.");
}

async function search() {
  const value = query.value.trim();
  if (value.length < 2 || value.length > 100 || !isCurrent()) return;
  const request = ++searchRequest;
  searching.value = true;
  searchError.value = false;
  results.value = null;
  try {
    const response = await searchCollectionPlaces(api, value);
    if (isCurrent() && request === searchRequest) results.value = response.places;
  } catch {
    if (isCurrent() && request === searchRequest) searchError.value = true;
  } finally {
    if (request === searchRequest) searching.value = false;
  }
}

function changeMember(placeId: string, present: boolean) {
  const id = selectedId.value;
  if (!id) return;
  return mutate(() => updateCollectionPlace(api, id, placeId, present),
    present ? "Impossible d’ajouter ce lieu." : "Impossible de retirer ce lieu.");
}

const memberIds = computed(() => new Set(detail.value?.members.map(member => member.placeId)));
const placeContext = (place: IPersonalCollectionPlace) => [place.city, place.country].filter(Boolean).join(" · ");

function refreshOnReturn() {
  if (document.visibilityState === "visible" && loadedDay !== today()) void load();
}

onMounted(() => {
  void load();
  document.addEventListener("visibilitychange", refreshOnReturn);
  window.addEventListener("focus", refreshOnReturn);
});
onBeforeUnmount(() => {
  active = false;
  document.removeEventListener("visibilitychange", refreshOnReturn);
  window.removeEventListener("focus", refreshOnReturn);
});
watch(travelFacts.cacheKey, () => { void load(); });
</script>

<template>
  <section class="mt-10 mb-6" aria-labelledby="personal-collections-title">
    <header class="d-flex flex-wrap justify-space-between align-center ga-3 mb-4">
      <div>
        <h2 id="personal-collections-title">Mes collections</h2>
        <p>Privées · La progression vient de votre carnet de voyage.</p>
      </div>
      <VBtn color="primary" prepend-icon="mdi-plus" :disabled="busy || loading" @click="openEditor('create')">
        Nouvelle collection
      </VBtn>
    </header>

    <p v-if="!loaded && !loadError" role="status">Chargement des collections…</p>
    <div v-if="loadError" role="alert" class="mb-3">
      Impossible de charger les collections.
      <VBtn variant="text" :disabled="busy || loading" @click="load()">Réessayer</VBtn>
    </div>
    <p v-if="loaded && !loading && !loadError && !collections.length">Vous n’avez pas encore de collection personnelle.</p>
    <VRow v-if="collections.length" tag="ul" class="list-none">
      <VCol v-for="item in collections" :key="item.id" tag="li" cols="12" sm="6" lg="4">
        <button type="button" class="personal-selector pa-4" :aria-pressed="item.id === selectedId"
          :disabled="busy || loading" @click="select(item.id)">
          <strong>{{ item.name }}</strong>
          <span>{{ item.visitedCount }} / {{ item.totalCount }} lieux visités</span>
        </button>
      </VCol>
    </VRow>
    <VBtn v-if="nextOffset !== null" variant="text" :disabled="busy || loading" class="mt-2" @click="load(false)">
      Voir plus de collections
    </VBtn>

    <article v-if="detail" class="mt-6" aria-labelledby="personal-detail-title">
      <h3 id="personal-detail-title" class="break-text">{{ detail.name }}</h3>
      <p class="mb-2">
        <strong>{{ detail.visitedCount }} / {{ detail.totalCount }}</strong> lieux visités
        <span v-if="detail.completed"> · Collection complète</span>
      </p>
      <div class="d-flex flex-wrap ga-2 mb-4">
        <VBtn variant="outlined" :disabled="busy || loading" @click="openEditor('rename')">Renommer</VBtn>
        <VBtn variant="text" color="error" :disabled="busy || loading" @click="actionError = ''; confirming = true">
          Supprimer la collection
        </VBtn>
      </div>
      <p v-if="actionError && !editor && !confirming" role="alert" class="text-error mb-3">{{ actionError }}</p>
      <p v-if="!detail.members.length" class="mb-3">Aucun lieu dans cette collection.</p>
      <VRow v-else tag="ul" class="list-none mb-4" aria-label="Lieux de la collection">
        <VCol v-for="member in detail.members" :key="member.placeId" tag="li" cols="12" sm="6" lg="4">
          <VCard variant="outlined" height="100%">
            <VCardText class="break-text">
              <h4>{{ member.name }}</h4>
              <p>{{ placeContext(member) }}</p>
              <p :class="{ 'text-success': member.visited }">{{ member.visited ? "Visité" : "Non visité" }}</p>
            </VCardText>
            <VCardActions>
              <VBtn variant="text" :aria-label="`Retirer ${member.name}`" :disabled="busy || loading"
                @click="changeMember(member.placeId, false)">Retirer</VBtn>
            </VCardActions>
          </VCard>
        </VCol>
      </VRow>

      <form class="mt-5" @submit.prevent="search">
        <h4 class="mb-2">Ajouter un lieu</h4>
        <VRow align="center">
          <VCol cols="12" sm="8" md="6">
            <VTextField v-model="query" label="Nom du lieu" maxlength="100" variant="outlined" hide-details />
          </VCol>
          <VCol cols="12" sm="auto">
            <VBtn type="submit" variant="outlined" :loading="searching" :disabled="query.trim().length < 2 || busy || loading">
              Rechercher
            </VBtn>
          </VCol>
        </VRow>
      </form>
      <p v-if="searchError" role="alert" class="text-error my-2">La recherche a échoué. Réessayez.</p>
      <p v-if="results && !results.length" role="status" class="my-2">Aucun lieu trouvé dans le catalogue.</p>
      <ul v-if="results?.length" class="list-none mt-3" aria-label="Résultats de recherche">
        <li v-for="place in results" :key="place.placeId" class="d-flex flex-wrap align-center justify-space-between ga-2 py-2">
          <div class="break-text"><strong>{{ place.name }}</strong><p>{{ placeContext(place) }}</p></div>
          <VBtn variant="text" :aria-label="`Ajouter ${place.name}`"
            :disabled="memberIds.has(place.placeId) || busy || loading" @click="changeMember(place.placeId, true)">
            {{ memberIds.has(place.placeId) ? "Déjà ajouté" : "Ajouter" }}
          </VBtn>
        </li>
      </ul>
    </article>
    <p v-else-if="selectedId && loading" role="status">Chargement de la collection…</p>

    <VDialog :model-value="editor !== null" :persistent="busy" max-width="480"
      @update:model-value="value => { if (!value) editor = null; }">
      <VCard tag="form" @submit.prevent="save">
        <VCardTitle>{{ editor === "rename" ? "Renommer la collection" : "Nouvelle collection" }}</VCardTitle>
        <VCardText>
          <VTextField v-model="name" label="Nom de la collection" maxlength="100" autofocus variant="outlined" />
          <p v-if="actionError" role="alert" class="text-error">{{ actionError }}</p>
        </VCardText>
        <VCardActions class="justify-end">
          <VBtn :disabled="busy" @click="editor = null">Annuler</VBtn>
          <VBtn type="submit" color="primary" :loading="busy" :disabled="!name.trim() || loading">Enregistrer</VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
    <VDialog v-model="confirming" :persistent="busy" max-width="480">
      <VCard>
        <VCardTitle>Supprimer cette collection ?</VCardTitle>
        <VCardText>
          Vos voyages et vos visites seront conservés.
          <p v-if="actionError" role="alert" class="text-error">{{ actionError }}</p>
        </VCardText>
        <VCardActions class="justify-end">
          <VBtn :disabled="busy" @click="confirming = false">Annuler</VBtn>
          <VBtn color="error" :loading="busy" :disabled="loading" @click="removeCollection">Supprimer</VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
  </section>
</template>

<style scoped>
.list-none { list-style: none; padding-inline-start: 0; }
.break-text { min-width: 0; overflow-wrap: anywhere; }
.personal-selector {
  display: grid;
  gap: .35rem;
  width: 100%;
  height: 100%;
  text-align: start;
  overflow-wrap: anywhere;
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 8px;
}
.personal-selector:hover:not(:disabled),
.personal-selector[aria-pressed="true"] { border-color: rgb(var(--v-theme-primary)); }
.personal-selector[aria-pressed="true"] { background: rgba(var(--v-theme-primary), .06); }
.personal-selector:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
</style>
