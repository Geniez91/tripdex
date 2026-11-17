<script setup lang="ts">
import { getDex } from "~/services/api/dex";

const api = useTripdexApi();
const auth = useAuth();
const owner = computed(() => auth.profile.value?.id);
const key = computed(() => 'private-dex:' + (owner.value ?? 'anonymous'));
const { data: collection, status, refresh } = useAsyncData(
  key,
  async () => ({ collection: owner.value ? await getDex(api) : null }),
  { server: false, transform: (response) => response.collection },
);
</script>

<template>
  <main class="dex mx-auto px-4 px-sm-8 py-8 py-md-12">
    <h1 class="mb-6">Dex</h1>
    <h2 class="mb-4">Collections</h2>
    <p v-if="status === 'pending' || status === 'idle'" role="status">Chargement du Dex…</p>
    <div v-else-if="status === 'error'" role="alert">
      <p>Impossible de charger le Dex.</p>
      <VBtn variant="text" color="primary" @click="refresh()">Réessayer</VBtn>
    </div>
    <article v-else-if="collection">
      <h3>{{ collection.name }}</h3>
      <p class="dex-progress my-3">
        <strong>{{ collection.visitedCount }} / {{ collection.totalCount }}</strong> parcs visités
        <span v-if="collection.completed"> · Collection complète</span>
      </p>
      <p class="dex-context mb-5">{{ collection.inclusionRule }}</p>
      <ul class="dex-members">
        <li v-for="member in collection.members" :key="member.placeId" class="py-3">
          <div>
            <strong>{{ member.name }}</strong>
            <p class="dex-context">{{ [member.city, member.country].filter(Boolean).join(" · ") }}</p>
          </div>
          <span v-if="member.visited" class="dex-visited">
            <VIcon icon="mdi-check" size="16" aria-hidden="true" /> Visité
          </span>
          <span v-else class="dex-context">Non visité</span>
        </li>
      </ul>
    </article>
    <p v-else>Aucune collection disponible.</p>
  </main>
</template>

<style scoped>
.dex { max-width: 56rem; color: rgb(var(--v-theme-ink)); }
.dex h1, .dex h3 { font-family: Georgia, serif; }
.dex h3 { font-size: 1.6rem; }
.dex-progress { color: rgb(var(--v-theme-primary)); }
.dex-progress strong { font-size: 1.35rem; }
.dex-context { color: rgb(var(--v-theme-muted)); }
.dex-members { list-style: none; padding: 0; }
.dex-members li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.25rem 1rem;
  border-top: 1px solid rgb(var(--v-theme-outline));
  overflow-wrap: anywhere;
}
.dex-visited { color: rgb(var(--v-theme-success)); font-weight: 600; white-space: nowrap; }
</style>
