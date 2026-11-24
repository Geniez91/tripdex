<script setup lang="ts">
import {
  changeConnection,
  getConnections,
  setVisibility,
} from "~/services/api/connections";
import type {
  TConnectionAction,
  TProfileVisibility,
} from "~/types/interfaces/connections";

const api = useTripdexApi();
const communityActivity = useCommunityActivity();
const data = ref<Awaited<ReturnType<typeof getConnections>>>();
const busy = ref(false);
const accepting = ref<string | null>(null);
const error = ref("");
const sections = [
  { key: "incoming", title: "Demandes reçues", empty: "Aucune demande reçue." },
  {
    key: "outgoing",
    title: "Demandes envoyées",
    empty: "Aucune demande en attente.",
  },
  { key: "friends", title: "Amis", empty: "Aucun ami pour le moment." },
  { key: "blocked", title: "Comptes bloqués", empty: "Aucun compte bloqué." },
] as const;
async function refresh(change?: () => Promise<unknown>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    if (change) await change();
    data.value = await getConnections(api);
  } catch {
    data.value = undefined;
    error.value =
      "Impossible de mettre à jour tes relations. Recharge les informations.";
  } finally {
    busy.value = false;
  }
}
async function act(action: TConnectionAction, username: string) {
  if (busy.value) return;
  if (action === "accept") accepting.value = username;
  try { await refresh(() => changeConnection(api, action, username)); }
  finally { accepting.value = null; }
}
function saveVisibility(value: TProfileVisibility) {
  return refresh(async () => {
    await setVisibility(api, value);
    communityActivity.invalidate();
  });
}
onMounted(() => refresh());
</script>
<template>
  <section aria-labelledby="connections-title" :aria-busy="busy">
    <h2 id="connections-title">Mes relations</h2>
    <p v-if="error" role="alert">
      {{ error }}
      <VBtn variant="text" min-height="44" @click="refresh()">Réessayer</VBtn>
    </p>
    <p v-else-if="!data" role="status">Chargement…</p>
    <template v-if="data">
      <VSelect
        label="Visibilité de mon profil"
        class="mt-4"
        :disabled="busy"
        :model-value="data.visibility"
        :items="[
          { title: 'Privé', value: 'PRIVATE' },
          { title: 'Amis', value: 'FRIENDS' },
          { title: 'Public', value: 'PUBLIC' },
        ]"
        hint="Seuls les voyages publics déjà commencés d’un profil public peuvent apparaître dans la communauté."
        persistent-hint
        @update:model-value="saveVisibility"
      />
      <VRow class="mt-3">
        <VCol v-for="section in sections" :key="section.key" cols="12" md="6">
          <h3>{{ section.title }}</h3>
          <p v-if="!data[section.key].length" class="text-medium-emphasis">
            {{ section.empty }}
          </p>
          <ul v-else class="pa-0">
            <li
              v-for="name in data[section.key]"
              :key="name"
              class="d-flex flex-wrap align-center ga-1"
            >
              <strong class="me-2">@{{ name }}</strong>
              <VBtn
                v-if="section.key === 'incoming'"
                :disabled="busy"
                min-height="44"
                variant="flat"
                color="success"
                :loading="accepting === name"
                :aria-label="'Accepter ' + name"
                @click="act('accept', name)"
                >Accepter</VBtn
              >
              <VBtn
                v-if="section.key !== 'blocked'"
                :disabled="busy"
                min-height="44"
                variant="text"
                @click="act('remove', name)"
              >
                {{
                  section.key === "incoming"
                    ? "Refuser"
                    : section.key === "outgoing"
                      ? "Annuler"
                      : "Retirer"
                }}
              </VBtn>
              <VBtn
                :disabled="busy"
                min-height="44"
                variant="text"
                @click="
                  act(section.key === 'blocked' ? 'unblock' : 'block', name)
                "
              >
                {{ section.key === "blocked" ? "Débloquer" : "Bloquer" }}
              </VBtn>
            </li>
          </ul>
        </VCol>
      </VRow>
    </template>
  </section>
</template>
<style scoped>
strong {
  overflow-wrap: anywhere;
  min-width: 0;
}
</style>
