<script setup lang="ts">
import { getProfileVisibility } from "~/services/api/connections";
import { updateTripVisibility } from "~/services/api/trips";
import type { ITripVisibilityResult } from "~/types/interfaces/trips";
import { hasTripStarted } from "~/utils/dates";

const props = defineProps<{
  tripId: string;
  startDate: string;
  visibility: ITripVisibilityResult["visibility"];
}>();
const emit = defineEmits<{ saved: [ITripVisibilityResult["visibility"]] }>();
const api = useTripdexApi();
const social = useSocialDataInvalidation();
const { data: profile, status, refresh } = await useAsyncData(
  () => `private-trip-visibility-profile-${social.visibilityKey.value}`,
  () => getProfileVisibility(api),
  { server: false },
);
const choice = ref(props.visibility);
const saving = ref(false);
const failed = ref(false);
const saved = ref(false);
const previewChanged = ref(false);
const labels = {
  private: "Vous uniquement",
  friends: "Amis acceptés",
  public: "Tout le monde",
} as const;

watch(() => props.visibility, (value) => { choice.value = value; });
watch(choice, () => {
  failed.value = false;
  saved.value = false;
  previewChanged.value = false;
});

const now = ref(new Date());
const started = computed(() => hasTripStarted(props.startDate, now.value));
let clock: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  clock = setInterval(() => { now.value = new Date(); }, 30_000);
});
onUnmounted(() => clearInterval(clock));

function audience(visibility: ITripVisibilityResult["visibility"]) {
  if (!started.value || visibility === "private" || profile.value?.profileVisibility === "PRIVATE") return labels.private;
  if (visibility === "friends" || profile.value?.profileVisibility === "FRIENDS") return labels.friends;
  return labels.public;
}

async function save() {
  if (!profile.value || status.value !== "success" || saving.value || choice.value === props.visibility) return;
  const preview = audience(choice.value);
  saving.value = true;
  failed.value = false;
  saved.value = false;
  previewChanged.value = false;
  try {
    await refresh();
    now.value = new Date();
    if (!profile.value || status.value !== "success") return;
    if (audience(choice.value) !== preview) {
      previewChanged.value = true;
      return;
    }
    const result = await updateTripVisibility(api, props.tripId, choice.value);
    emit("saved", result.visibility);
    saved.value = true;
  } catch {
    failed.value = true;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="visibility-settings" aria-labelledby="trip-visibility-title">
    <h2 id="trip-visibility-title">Visibilité du voyage</h2>
    <p v-if="status === 'error'" role="alert">
      Impossible de vérifier la visibilité du profil.
      <VBtn variant="text" @click="refresh()">Réessayer</VBtn>
    </p>
    <p v-else-if="!profile" role="status">Vérification de la visibilité du profil…</p>
    <template v-else>
      <p>Audience actuelle : <strong>{{ audience(visibility) }}</strong></p>
      <form class="visibility-form" @submit.prevent="save">
        <div>
          <label for="saved-trip-visibility">Visibilité enregistrée</label>
          <select
            id="saved-trip-visibility"
            v-model="choice"
            :disabled="saving"
            aria-describedby="trip-visibility-explanation"
          >
            <option value="private">Privé</option>
            <option value="friends">Amis</option>
            <option value="public">Public</option>
          </select>
        </div>
        <div id="trip-visibility-explanation">
          <p v-if="choice !== visibility">Audience après enregistrement : <strong>{{ audience(choice) }}</strong></p>
          <p>La visibilité de votre profil limite celle du voyage. Si vous élargissez celle de votre profil, ce voyage peut devenir plus visible selon le choix enregistré.</p>
          <p v-if="!started">Avant son premier jour civil UTC, ce voyage reste privé. À partir de ce jour, le choix enregistré et la visibilité du profil s’appliqueront.</p>
        </div>
        <VBtn type="submit" :loading="saving" :disabled="choice === visibility || status !== 'success'">
          Enregistrer la visibilité
        </VBtn>
      </form>
      <p v-if="saved" role="status">Visibilité enregistrée.</p>
      <p v-if="previewChanged" role="status">L’audience a changé. Vérifiez le nouvel aperçu avant d’enregistrer.</p>
      <p v-if="failed" role="alert">Modification de la visibilité non confirmée. Réessayez.</p>
    </template>
  </section>
</template>

<style scoped>
.visibility-settings {
  padding: 1.25rem;
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 0.75rem;
}

.visibility-form {
  display: grid;
  gap: 0.75rem;
  margin-block: 0.75rem;
  justify-items: start;
}

.visibility-form label,
.visibility-form select {
  display: block;
}

.visibility-form select {
  min-height: 44px;
  min-width: 8rem;
  border: 1px solid rgb(var(--v-theme-outline));
  padding-inline: 0.5rem;
}
</style>
