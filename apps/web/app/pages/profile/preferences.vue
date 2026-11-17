<script setup lang="ts">
import CountryFlag from "~/components/tripdex/CountryFlag.vue";
import type { TPreferenceKind } from "~/types/interfaces/preferences";

const route = useRoute();
const auth = useAuth();
const preferences = usePreferences();
const wantToGo = computed(() => route.query.view === "want-to-go");
const field = computed(() => wantToGo.value ? "wantToGo" : "favorite");
const category = ref<"countries" | "places">("countries");
const labels = { countries: "Pays", cities: "Villes", places: "Lieux" };
const kinds = ["countries", "cities", "places"] as const;
const categories = ["countries", "places"] as const;
const regionNames = new Intl.DisplayNames(["fr"], { type: "region", fallback: "code" });
const error = ref("");
const root = ref<HTMLElement>();
const heading = ref<HTMLElement>();
const visibleRows = computed(() => {
  const entries = preferences.entries.value;
  return Object.fromEntries(kinds.map(kind => [
    kind,
    (entries?.[kind] ?? []).filter(entry => preferences.flags(kind, entry.entityId)[field.value]),
  ])) as Record<TPreferenceKind, NonNullable<typeof entries>[TPreferenceKind]>;
});
const visibleKinds = computed(() => wantToGo.value
  ? [category.value]
  : kinds.filter(kind => visibleRows.value[kind].length > 0));
const activeView = computed(() => String(route.query.view ?? ""));

watch(() => auth.status.value, status => {
  if (import.meta.client && status === "authenticated") void preferences.load(true);
}, { immediate: true });
watch(activeView, () => {
  category.value = "countries";
  error.value = "";
});

async function remove(kind: TPreferenceKind, id: string, index: number) {
  const view = activeView.value;
  error.value = "";
  const result = await preferences.set(kind, id, field.value, false);
  if (view !== activeView.value) return;
  if (result === "error") error.value = "Impossible de retirer cette préférence. Réessaie.";
  if (result !== "saved") return;
  await nextTick();
  if (view !== activeView.value) return;
  const buttons = root.value?.querySelectorAll<HTMLButtonElement>(`[data-remove="${kind}"]`);
  const lastIndex = (buttons?.length ?? 0) - 1;
  const next = buttons?.[Math.min(index, lastIndex)];
  const activeCategory = root.value?.querySelector<HTMLElement>('[data-category][aria-pressed="true"]');
  (next ?? activeCategory ?? heading.value)?.focus();
}
</script>

<template>
  <main ref="root" class="preferences-page mx-auto px-4 px-sm-8 py-8">
    <nav aria-label="Préférences personnelles" class="d-flex flex-wrap ga-2 mb-5">
      <VBtn variant="text" :to="{ path: '/profile/preferences', query: { view: 'favorites' } }"
        :aria-current="!wantToGo ? 'page' : undefined">Favoris</VBtn>
      <VBtn variant="text" :to="{ path: '/profile/preferences', query: { view: 'want-to-go' } }"
        :aria-current="wantToGo ? 'page' : undefined">À faire</VBtn>
    </nav>
    <h1 ref="heading" tabindex="-1">{{ wantToGo ? "À faire" : "Favoris" }}</h1>
    <p v-if="preferences.status.value === 'pending' || preferences.status.value === 'idle'" class="mt-4" role="status">
      Chargement des préférences…
    </p>
    <div v-else-if="preferences.status.value === 'error'" class="mt-4" role="alert">
      <p>Impossible de charger les préférences.</p>
      <VBtn variant="text" @click="preferences.load(true)">Réessayer</VBtn>
    </div>
    <template v-else>
      <div v-if="wantToGo" role="group" aria-label="Catégorie" class="d-flex flex-wrap ga-2 my-4">
        <VBtn v-for="kind in categories" :key="kind" :variant="category === kind ? 'outlined' : 'text'"
          data-category :aria-pressed="category === kind" @click="category = kind; error = ''">
          {{ labels[kind] }} · {{ visibleRows[kind].length }}
        </VBtn>
      </div>
      <p v-if="error" class="my-3" role="alert">{{ error }}</p>
      <p v-if="!wantToGo && !visibleKinds.length" class="mt-4">Aucun favori enregistré.</p>
      <section v-for="kind in visibleKinds" :key="kind" class="mt-5" :aria-labelledby="'preference-' + kind">
        <h2 :id="'preference-' + kind" class="mb-2">
          {{ labels[kind] }}<template v-if="!wantToGo"> · {{ visibleRows[kind].length }}</template>
        </h2>
        <template v-if="!visibleRows[kind].length">
          <p>{{ kind === "countries" ? "Aucun pays à faire." : "Aucun lieu à faire." }}</p>
          <NuxtLink :to="kind === 'countries' ? '/' : '/dex'" class="d-inline-block mt-2">
            {{ kind === "countries" ? "Explorer les pays" : "Voir les lieux du Dex" }}
          </NuxtLink>
        </template>
        <VRow v-else tag="ul" class="preference-list">
          <VCol v-for="(entry, index) in visibleRows[kind]" :key="entry.entityId" tag="li"
            cols="12" sm="6" :lg="kind === 'countries' ? 4 : 6">
            <div class="preference-row py-3">
              <CountryFlag :iso2="entry.countryIso2"
                :name="kind === 'countries' ? entry.name : regionNames.of(entry.countryIso2)" />
              <div class="preference-copy">
                <NuxtLink v-if="kind === 'countries'" :to="'/countries/' + entry.countrySlug">{{ entry.name }}</NuxtLink>
                <template v-else>
                  <strong>{{ entry.name }}</strong>
                  <p class="text-body-2 text-medium-emphasis">
                    {{ [kind === "places" ? entry.city : null, regionNames.of(entry.countryIso2)].filter(Boolean).join(" · ") }}
                  </p>
                  <NuxtLink v-if="kind === 'cities'" :to="'/countries/' + entry.countrySlug" class="text-body-2">
                    Voir le pays
                  </NuxtLink>
                </template>
              </div>
              <VBtn variant="text" size="small" :data-remove="kind"
                :disabled="preferences.pending(kind, entry.entityId)"
                :aria-label="`Retirer ${entry.name} ${wantToGo ? 'de la liste À faire' : 'des favoris'}`"
                @click="remove(kind, entry.entityId, index)">Retirer</VBtn>
            </div>
          </VCol>
        </VRow>
      </section>
    </template>
  </main>
</template>

<style scoped>
.preferences-page { max-width: 72rem; color: rgb(var(--v-theme-ink)); }
h1, h2 { font-family: Georgia, serif; }
.preference-list { list-style: none; }
.preference-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: .65rem;
  border-top: 1px solid rgb(var(--v-theme-outline));
}
.preference-copy { min-width: 0; overflow-wrap: anywhere; align-self: center; }
.preference-row :deep(.country-flag) { margin-top: .65rem; }
.v-btn { min-height: 44px; }
</style>
