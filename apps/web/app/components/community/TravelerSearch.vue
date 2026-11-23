<script setup lang="ts">
import { searchTravelers } from "~/services/api/traveler-profile";
import type { ITravelerSearchPage } from "~/types/interfaces/traveler-profile";

const api = useTripdexApi();
const input = ref("");
const prefix = computed(() => input.value.trim().toLowerCase());
const valid = computed(() => /^[a-z0-9_]{3,30}$/.test(prefix.value));
const page = ref<ITravelerSearchPage | null>(null);
const pending = ref(false);
const failed = ref(false);
let generation = 0;

watch(prefix, () => {
  generation++;
  page.value = null;
  pending.value = false;
  failed.value = false;
}, { flush: "sync" });

async function search(after?: string) {
  if (!valid.value || pending.value) return;
  const current = ++generation;
  pending.value = true;
  failed.value = false;
  if (!after) page.value = null;
  try {
    const result = await searchTravelers(api, prefix.value, after);
    if (current === generation) page.value = result;
  } catch {
    if (current === generation) failed.value = true;
  } finally {
    if (current === generation) pending.value = false;
  }
}
</script>

<template>
  <VRow class="mt-1">
    <VCol cols="12" md="7" lg="5">
      <form @submit.prevent="search()">
        <VTextField v-model="input" label="Rechercher un voyageur" maxlength="30"
          hint="Les 3 premiers caractères du pseudo, au minimum." persistent-hint
          autocomplete="off" autocapitalize="none" :spellcheck="false" />
        <VBtn class="mt-2" type="submit" variant="tonal" color="primary" :disabled="!valid || pending">Rechercher</VBtn>
      </form>
      <p v-if="pending" class="mt-3" role="status">Recherche en cours…</p>
      <p v-if="failed" class="mt-3" role="alert">La recherche a échoué. Réessayez.</p>
      <template v-if="page">
        <p v-if="!page.items.length" class="mt-3" role="status">Aucun voyageur trouvé.</p>
        <ul v-else class="travelers mt-3">
          <li v-for="person in page.items" :key="person.username" class="border-b">
            <NuxtLink class="traveler" :to="'/u/' + encodeURIComponent(person.username)">
              <VAvatar size="32" color="surface-variant" aria-hidden="true">
                <img v-if="person.avatarUrl" :src="person.avatarUrl" alt="" referrerpolicy="no-referrer" />
                <span v-else>{{ person.username.slice(0, 2).toUpperCase() }}</span>
              </VAvatar>
              <span>@{{ person.username }}</span>
            </NuxtLink>
          </li>
        </ul>
        <VBtn v-if="page.nextAfter" variant="text" :disabled="pending" @click="search(page.nextAfter)">Résultats suivants</VBtn>
      </template>
    </VCol>
  </VRow>
</template>

<style scoped>
.travelers { list-style: none; padding: 0; }
.traveler { display: flex; align-items: center; gap: .75rem; min-height: 48px; color: inherit; overflow-wrap: anywhere; }
.traveler img { width: 100%; height: 100%; object-fit: cover; }
</style>
