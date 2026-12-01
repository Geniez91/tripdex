<script setup lang="ts">
import { VAutocomplete } from "vuetify/components";
import { searchTravelers } from "~/services/api/traveler-profile";
import type { ITravelerSearchPage } from "~/types/interfaces/traveler-profile";

const api = useTripdexApi();
const social = useSocialDataInvalidation();
const search = ref("");
const prefix = computed(() => (search.value ?? "").trim().toLowerCase());
const valid = computed(() => /^[a-z0-9_]{3,30}$/.test(prefix.value));
const page = ref<ITravelerSearchPage | null>(null);
const pending = ref(false);
const failed = ref(false);
const menu = ref(false);
const dismissed = ref(false);
const menuVisible = computed(() => valid.value && menu.value && !dismissed.value);
const failedAvatars = ref(new Set<string>());
let generation = 0;

async function load(after?: string) {
  const current = generation;
  pending.value = true;
  failed.value = false;
  try {
    const result = await searchTravelers(api, prefix.value, after);
    if (current === generation) {
      page.value = after && page.value ? { ...result, items: [...page.value.items, ...result.items] } : result;
    }
  } catch {
    if (current === generation) failed.value = true;
  } finally {
    if (current === generation) pending.value = false;
  }
}
const projection = computed(() => `${prefix.value}:${social.relationshipsKey.value}`);
watch(projection, (_, __, cleanup) => {
  generation++;
  dismissed.value = false;
  failed.value = false;
  page.value = null;
  pending.value = valid.value;
  if (!valid.value) return;
  const timer = setTimeout(() => load(), 300);
  cleanup(() => clearTimeout(timer));
}, { flush: "sync" });
onBeforeUnmount(() => { generation++; });
function select(username: string | null) {
  if (username) return navigateTo("/u/" + encodeURIComponent(username));
}
function more() {
  if (!pending.value) void load(page.value?.nextAfter ?? undefined);
}
</script>

<template>
  <VRow class="mt-1">
    <VCol cols="12" md="7" lg="5">
      <VAutocomplete v-model:search="search" :model-value="null" @update:model-value="select"
        :menu="menuVisible" @update:menu="menu = $event"
        @keydown.esc.capture="dismissed = true" @keydown.down.capture="dismissed = false" @mousedown="dismissed = false"
        :menu-props="{ attach: true, location: 'top' }"
        variant="outlined" color="primary" density="comfortable"
        label="Rechercher un voyageur" hint="Les 3 premiers caractères du pseudo, au minimum." persistent-hint
        :items="page?.items ?? []" :item-title="person => '@' + person.username" item-value="username"
        no-filter :auto-select-first="menuVisible" @keydown.tab.capture.stop :loading="pending" autocomplete="off" autocapitalize="none" maxlength="30" :spellcheck="false">
        <template #item="{ item: { raw: item }, props }">
          <VListItem v-bind="props" role="option">
            <template #prepend>
              <VAvatar size="32" color="surface-variant" class="me-3" aria-hidden="true">
                <img v-if="item.avatarUrl && !failedAvatars.has(item.avatarUrl)" :src="item.avatarUrl"
                  alt="" referrerpolicy="no-referrer" @error="failedAvatars.add(item.avatarUrl)" />
                <span v-else>{{ item.username.slice(0, 2).toUpperCase() }}</span>
              </VAvatar>
            </template>
          </VListItem>
        </template>
        <template #no-data>
          <p v-if="!failed" class="pa-3" role="status">{{ pending ? "Recherche en cours…" : "Aucun voyageur trouvé." }}</p>
        </template>
        <template #append-item>
          <p v-if="failed" role="alert" class="px-3">La recherche a échoué.</p>
          <VListItem v-if="failed || page?.nextAfter" :disabled="pending" @mousedown.prevent @click="more"
            :title="failed ? 'Réessayer' : 'Résultats suivants'" />
        </template>
      </VAutocomplete>
    </VCol>
  </VRow>
</template>

<style scoped>
.v-avatar img { width: 100%; height: 100%; object-fit: cover; }
</style>
