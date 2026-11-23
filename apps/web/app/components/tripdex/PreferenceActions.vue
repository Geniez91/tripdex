<script setup lang="ts">
import type { TPreferenceField, TPreferenceKind, TVisitEligibility } from "~/types/interfaces/preferences";

const props = defineProps<{ kind: TPreferenceKind; entityId: string; eligibility: TVisitEligibility; wantToGoOnly?: boolean }>();
const preferences = usePreferences();
const auth = useAuth();
const error = ref("");
const state = computed(() => preferences.flags(props.kind, props.entityId));
const pending = computed(() => preferences.pending(props.kind, props.entityId));
const unavailable = computed(() => props.eligibility === "unvisited" || props.eligibility === "unknown");
watch(() => auth.status.value, (status) => {
  if (import.meta.client && status === "authenticated" && preferences.status.value === "idle") void preferences.load();
}, { immediate: true });
watch(() => props.entityId, () => { error.value = ""; });

async function toggle(field: TPreferenceField) {
  const { kind, entityId } = props;
  error.value = "";
  const result = await preferences.set(kind, entityId, field, !state.value[field]);
  if (props.entityId !== entityId || props.kind !== kind) return;
  if (result === "visit-required") {
    const target = kind === "countries" ? "ce pays" : kind === "cities" ? "cette ville" : "ce lieu";
    error.value = `Enregistre une visite pour mettre ${target} en favori.`;
  } else if (result === "error") {
    error.value = "Impossible de modifier la préférence. Réessaie.";
  }
}
</script>

<template>
  <div v-if="auth.status.value === 'authenticated'" class="mt-2">
    <button v-if="preferences.status.value === 'error'" type="button" class="text-button" @click="preferences.load(true)">
      Réessayer de charger les préférences
    </button>
    <template v-else-if="preferences.status.value === 'success'">
      <div class="d-flex flex-wrap ga-2">
        <VBtn v-if="!wantToGoOnly" variant="outlined" size="small" :aria-pressed="state.favorite"
          :prepend-icon="state.favorite ? 'mdi-heart' : 'mdi-heart-outline'"
          :disabled="pending || (!state.favorite && unavailable)" @click="toggle('favorite')">Favori</VBtn>
        <VBtn v-if="kind !== 'cities'" variant="outlined" size="small" :aria-pressed="state.wantToGo"
          :prepend-icon="state.wantToGo ? 'mdi-bookmark' : 'mdi-bookmark-outline'"
          :disabled="pending" @click="toggle('wantToGo')">À faire</VBtn>
      </div>
      <p v-if="!wantToGoOnly && !state.favorite && unavailable" class="text-caption mt-1">
        {{ eligibility === 'unvisited' ? 'Disponible après une visite enregistrée.' : 'Impossible de vérifier la visite pour le moment.' }}
      </p>
    </template>
    <p v-if="error" role="alert" class="text-caption mt-1">{{ error }}</p>
  </div>
</template>
<style scoped>
.v-btn { min-height: 44px; }
</style>
