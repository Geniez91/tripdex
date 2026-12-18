<script setup lang="ts">
import CountryFlag from "~/components/tripdex/CountryFlag.vue";
import type { CountryMemory } from "~/types/interfaces/photo-contests";
import type { TPreferenceKind } from "~/types/interfaces/preferences";

const props = defineProps<{ view: "favorites" | "want-to-go" }>();
const route = useRoute();
const auth = useAuth();
const preferences = usePreferences();
const wantToGo = computed(() => props.view === "want-to-go");
const field = computed(() => wantToGo.value ? "wantToGo" : "favorite");
const labels = { countries: "Pays", cities: "Villes", places: "Lieux" };
const kinds = ["countries", "cities", "places"] as const;
const categories = computed<readonly TPreferenceKind[]>(() => wantToGo.value ? ["countries", "places"] : kinds);
const countryMemories = useState<Record<string, CountryMemory>>("public-country-memory-by-slug", () => ({}));
const failedPhotos = ref(new Set<string>());
const icons = { countries: "mdi-earth", cities: "mdi-city-variant-outline", places: "mdi-map-marker-outline" };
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
const category = computed<TPreferenceKind>(() => {
  const requested = categories.value.find(kind => route.query.category === kind);
  return requested ?? "countries";
});
const cards = computed(() => visibleRows.value[category.value].map(entry => {
  const photo = category.value === "countries" ? countryMemories.value[entry.countrySlug] : undefined;
  return { entry, photo: photo && !failedPhotos.value.has(photo.imageUrl) ? photo : undefined };
}));
const categoryPath = computed(() => wantToGo.value ? "/profile/want-to-go" : "/profile/favorites");
const activeView = computed(() => props.view + ":" + category.value);

watch(() => auth.status.value, status => {
  if (import.meta.client && status === "authenticated") void preferences.load(true);
}, { immediate: true });
watch(activeView, () => {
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
  const activeCategory = root.value?.querySelector<HTMLElement>('[data-category][aria-current="page"]');
  (next ?? activeCategory ?? heading.value)?.focus();
}
</script>

<template>
  <section ref="root" class="preferences-page" aria-labelledby="preference-heading">
    <h2 id="preference-heading" ref="heading" tabindex="-1">{{ wantToGo ? "À faire" : "Favoris" }}</h2>
    <p v-if="preferences.status.value === 'pending' || preferences.status.value === 'idle'" class="mt-4" role="status">
      Chargement des préférences…
    </p>
    <div v-else-if="preferences.status.value === 'error'" class="mt-4" role="alert">
      <p>Impossible de charger les préférences.</p>
      <VBtn variant="text" @click="preferences.load(true)">Réessayer</VBtn>
    </div>
    <template v-else>
      <nav aria-label="Catégories" class="d-flex flex-wrap ga-2 my-4">
        <VBtn v-for="kind in categories" :key="kind" :variant="category === kind ? 'outlined' : 'text'"
          data-category :aria-current="category === kind ? 'page' : undefined"
          :to="{ path: categoryPath, query: { ...route.query, category: kind } }">
          {{ labels[kind] }} · {{ visibleRows[kind].length }}
        </VBtn>
      </nav>
      <p v-if="error" class="my-3" role="alert">{{ error }}</p>
      <p v-if="!cards.length" class="mt-4">
        {{ wantToGo ? (category === "countries" ? "Aucun pays à faire." : "Aucun lieu à faire.")
          : (category === "cities" ? "Aucune ville favorite." : category === "places" ? "Aucun lieu favori." : "Aucun pays favori.") }}
      </p>
      <VRow v-else tag="ul" class="preference-list">
        <VCol v-for="({ entry, photo }, index) in cards" :key="category + ':' + entry.entityId"
          tag="li" cols="12" sm="6" lg="4" class="d-flex">
          <article class="preference-card" :class="'preference-' + category">
            <div class="preference-media" aria-hidden="true">
              <img v-if="photo" :key="photo.imageUrl" :src="photo.imageUrl" alt="" loading="lazy"
                @error="failedPhotos.add(photo.imageUrl)">
              <VIcon v-else :icon="icons[category]" size="38" />
            </div>
            <div class="preference-body">
              <p v-if="photo" class="preference-credit">Souvenir de @{{ photo.user.username }}</p>
              <div class="preference-identity">
                <CountryFlag :iso2="entry.countryIso2" aria-hidden="true" />
                <h3>
                  <NuxtLink v-if="category === 'countries' && entry.countrySlug" class="preference-destination"
                    :to="'/countries/' + entry.countrySlug">{{ entry.name }}</NuxtLink>
                  <template v-else>{{ entry.name }}</template>
                </h3>
              </div>
              <p class="preference-context">
                {{ category === "countries" ? "Pays" : [entry.city, regionNames.of(entry.countryIso2)].filter(Boolean).join(" · ") }}
              </p>
              <NuxtLink v-if="category !== 'countries' && entry.countrySlug" :to="'/countries/' + entry.countrySlug"
                class="preference-country-link" :aria-label="'Voir le pays de ' + entry.name">
                Voir le pays <VIcon icon="mdi-arrow-right" size="16" aria-hidden="true" />
              </NuxtLink>
              <VBtn variant="text" size="small" class="preference-remove" :data-remove="category"
                :disabled="preferences.pending(category, entry.entityId)"
                :aria-label="wantToGo ? entry.name + ' : retirer de la liste À faire' : entry.name + ' : retirer des favoris'"
                @click="remove(category, entry.entityId, index)">
                <VIcon icon="mdi-close" size="16" aria-hidden="true" /> Retirer
              </VBtn>
            </div>
          </article>
        </VCol>
      </VRow>
    </template>
  </section>
</template>

<style scoped>
.preferences-page { max-width: 72rem; color: rgb(var(--v-theme-ink)); }
h2, h3 { font-family: Georgia, serif; }
.preference-list { list-style: none; }
.preference-card {
  --card-accent: var(--v-theme-primary);
  display: flex;
  flex-direction: column;
  position: relative;
  width: 100%;
  min-width: 0;
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 2px 3px rgba(var(--v-theme-ink), .025), 0 7px 18px rgba(var(--v-theme-ink), .045);
  transition: box-shadow 160ms ease, border-color 160ms ease;
}
.preference-media {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 2.4;
  overflow: hidden;
  border-radius: 9px 9px 0 0;
  color: rgb(var(--card-accent));
  border-bottom: 1px solid rgba(var(--card-accent), .1);
  background: repeating-radial-gradient(ellipse at var(--motif-x, 8%) var(--motif-y, 120%), transparent 0 1.5rem,
    rgba(var(--card-accent), .12) 1.5rem calc(1.5rem + 1px)),
    linear-gradient(rgba(var(--card-accent), .07), rgba(var(--card-accent), .035)), rgb(var(--v-theme-surface));
}
.preference-media img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.preference-body { flex: 1; padding: 0.85rem 1rem 0.4rem; }
.preference-identity { display: flex; align-items: center; gap: 0.5rem; }
.preference-identity h3 { min-width: 0; overflow-wrap: anywhere; font-size: 1.2rem; }
.preference-context, .preference-credit { color: rgb(var(--v-theme-muted)); font-size: 0.875rem; }
.preference-credit { margin-bottom: 0.5rem; font-size: 0.75rem; overflow-wrap: anywhere; }
.preference-destination { color: rgb(var(--v-theme-primary)); text-underline-offset: 0.16em; }
.preference-destination::after { position: absolute; inset: 0; content: ""; border-radius: 10px; }
.preference-destination:focus-visible::after { outline: 2px solid currentColor; outline-offset: 2px; }
.preference-country-link { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 44px; margin-inline-end: 0.75rem; color: rgb(var(--v-theme-primary)); font-weight: 600; text-decoration: none; }
.preference-country-link:hover { text-decoration: underline; text-underline-offset: 0.2em; }
.preference-remove { position: relative; z-index: 1; color: rgb(var(--v-theme-muted)); }
.preference-remove:hover, .preference-remove:focus-visible { color: rgb(var(--v-theme-travel-action)); }
.v-btn { min-height: 44px; }
.preference-cities { --card-accent: var(--v-theme-visited); }
.preference-places { --card-accent: var(--v-theme-travel-action); }
.preference-list > :nth-child(3n + 2) { --motif-x: 92%; --motif-y: -20%; }
.preference-list > :nth-child(3n) { --motif-x: 55%; --motif-y: 160%; }
.preference-media > .v-icon {
  padding: 0.55rem;
  box-sizing: content-box;
  border: 1px solid rgba(var(--card-accent), .2);
  border-radius: 50%;
  background: rgba(var(--v-theme-surface), .55);
}
.preference-card:focus-within {
  border-color: rgba(var(--v-theme-primary), .5);
  box-shadow: 0 3px 7px rgba(var(--v-theme-ink), .035), 0 10px 24px rgba(var(--v-theme-ink), .075);
}
@media (hover: hover) {
  .preference-card:has(a):hover {
    border-color: rgba(var(--v-theme-primary), .4);
    box-shadow: 0 3px 7px rgba(var(--v-theme-ink), .035), 0 10px 24px rgba(var(--v-theme-ink), .075);
  }
}
[data-category] { color: rgb(var(--v-theme-muted)); }
[data-category][aria-current="page"] {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), .065);
  box-shadow: 0 2px 4px rgba(var(--v-theme-ink), .035);
}
.preference-country-link:focus-visible, [data-category]:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .preference-card { transition: none; }
}
</style>
