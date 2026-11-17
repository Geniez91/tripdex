<script setup lang="ts">
import type { TPreferenceField, TPreferenceKind } from "~/types/interfaces/preferences";

const auth = useAuth();
const preferences = usePreferences();
const covers = [
  { path: "/lists/want-to-go", title: "À faire", description: "Les endroits que je veux découvrir",
    icon: "mdi-bookmark-outline", field: "wantToGo", kinds: ["countries", "places"], empty: "Aucun endroit enregistré" },
  { path: "/lists/favorites", title: "Favoris", description: "Mes destinations et lieux préférés",
    icon: "mdi-heart-outline", field: "favorite", kinds: ["countries", "cities", "places"], empty: "Aucun favori" },
] as const;
const nouns = { countries: ["pays", "pays"], cities: ["ville", "villes"], places: ["lieu", "lieux"] };

function summary(field: TPreferenceField, kinds: readonly TPreferenceKind[]): string {
  return kinds.flatMap(kind => {
    const count = preferences.entries.value?.[kind].filter(entry => preferences.flags(kind, entry.entityId)[field]).length ?? 0;
    return count ? [count + " " + nouns[kind][count === 1 ? 0 : 1]] : [];
  }).join(" · ");
}

watch(() => auth.status.value, status => {
  if (import.meta.client && status === "authenticated") void preferences.load(true);
}, { immediate: true });
</script>

<template>
  <main class="list-library mx-auto px-4 px-sm-8 py-8 py-md-12">
    <h1 class="mb-5">Mes listes</h1>
    <p v-if="preferences.status.value === 'idle' || preferences.status.value === 'pending'" role="status" class="mb-4">
      Chargement des listes…
    </p>
    <div v-else-if="preferences.status.value === 'error'" role="alert" class="mb-4">
      <p>Impossible de charger les listes.</p>
      <VBtn variant="text" @click="preferences.load(true)">Réessayer</VBtn>
    </div>
    <VRow tag="ul" class="list-covers">
      <VCol v-for="cover in covers" :key="cover.path" tag="li" cols="12" sm="6">
        <NuxtLink :to="cover.path" class="list-cover pa-4 pa-md-5">
          <VIcon :icon="cover.icon" size="22" aria-hidden="true" />
          <h2 class="mt-3">{{ cover.title }}</h2>
          <p class="mt-1">{{ cover.description }}</p>
          <p v-if="preferences.status.value === 'success'" class="list-inventory mt-3">
            {{ summary(cover.field, cover.kinds) || cover.empty }}
          </p>
        </NuxtLink>
      </VCol>
    </VRow>
  </main>
</template>

<style scoped>
.list-library { max-width: 56rem; color: rgb(var(--v-theme-ink)); }
h1, h2 { font-family: Georgia, serif; }
.list-covers { list-style: none; }
.list-cover {
  display: block;
  height: 100%;
  color: inherit;
  text-decoration: none;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 8px;
}
.list-cover:hover { border-color: rgb(var(--v-theme-primary)); }
.list-cover:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.list-cover .v-icon, .list-inventory { color: rgb(var(--v-theme-primary)); }
.list-inventory { font-weight: 600; }
</style>
