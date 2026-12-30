<script setup lang="ts">
import type { ITripProjectInput } from "~/types/interfaces/trip-projects";
import { getCountries } from "~/services/api/countries";
import {
  createTripProject,
  deleteTripProject,
  getTripProject,
  updateTripProject,
} from "~/services/api/trip-projects";
import { statusCodeFrom } from "~/services/errors";

definePageMeta({ key: (route) => route.path });
const route = useRoute();
const id = String(route.params.id);
const isNew = id === "new";
const showSettings = computed(() => isNew || route.query.view === "settings");
const api = useTripdexApi();
const { scope } = usePrivateSession();
const config = useRuntimeConfig();
const { data: countries, status: countriesStatus, refresh: refreshCountries } = await useAsyncData(
  "trip-project-country-catalog",
  (_app, { signal }) => getCountries(config.public.apiBase, signal),
  { server: false },
);
const { data: project, error: loadError, refresh } = await useAsyncData(
  () => `private-trip-project-${scope.value.version}-${id}`,
  (_app, { signal }) => isNew ? Promise.resolve(null) : getTripProject(api, id, signal),
  { server: false, immediate: !isNew },
);

const form = reactive<ITripProjectInput>({
  title: "",
  destinationLabel: null,
  plannedStartDate: null,
  plannedEndDate: null,
  countryIds: [],
});
watch(project, (value) => {
  if (!value) return;
  form.title = value.title;
  form.destinationLabel = value.destinationLabel;
  form.plannedStartDate = value.plannedStartDate;
  form.plannedEndDate = value.plannedEndDate;
  form.countryIds = [...value.countryIds];
}, { immediate: true });

const busy = ref(false);
const confirmDelete = ref(false);
const saved = ref(false);
const formError = ref("");
const deleteError = ref("");

async function save() {
  if (busy.value) return;
  formError.value = "";
  saved.value = false;
  const input: ITripProjectInput = {
    title: form.title.trim(),
    destinationLabel: form.destinationLabel?.trim() || null,
    plannedStartDate: form.plannedStartDate || null,
    plannedEndDate: form.plannedEndDate || null,
    countryIds: form.countryIds,
  };
  if (!input.title) {
    formError.value = "Saisissez un titre.";
    return;
  }
  if (input.plannedEndDate && (!input.plannedStartDate || input.plannedEndDate < input.plannedStartDate)) {
    formError.value = "La date de fin exige une date de début et doit être égale ou postérieure à celle-ci.";
    return;
  }

  busy.value = true;
  try {
    if (isNew) {
      const created = await createTripProject(api, input);
      clearNuxtData(`private-trip-projects-${scope.value.version}`);
      await navigateTo(`/planner/${created.id}`, { replace: true });
    } else {
      project.value = await updateTripProject(api, id, input);
      clearNuxtData(`private-trip-projects-${scope.value.version}`);
      saved.value = true;
    }
  } catch (error) {
    formError.value = statusCodeFrom(error) === 400
      ? "Vérifiez le titre, les dates et les pays sélectionnés."
      : "Impossible d’enregistrer le projet. Réessayez.";
  } finally {
    busy.value = false;
  }
}

async function remove() {
  if (busy.value) return;
  busy.value = true;
  deleteError.value = "";
  try {
    await deleteTripProject(api, id);
    clearNuxtData(`private-trip-projects-${scope.value.version}`);
    confirmDelete.value = false;
    await navigateTo("/planner", { replace: true });
  } catch {
    deleteError.value = "Impossible de supprimer le projet. Réessayez.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="py-8" aria-labelledby="project-title">
    <VBtn to="/planner" variant="text" prepend-icon="mdi-arrow-left">Mes projets</VBtn>
    <h1 id="project-title" class="mb-6">{{ isNew ? "Nouveau projet" : showSettings ? "Paramètres du projet" : project?.title ?? "Planificateur" }}</h1>

    <div v-if="loadError" role="alert">
      {{ statusCodeFrom(loadError) === 404 ? "Projet introuvable." : "Impossible de charger le projet." }}
      <VBtn v-if="statusCodeFrom(loadError) !== 404" variant="text" @click="refresh()">Réessayer</VBtn>
    </div>
    <p v-else-if="!isNew && !project" role="status">Chargement du projet…</p>

    <div v-else-if="!showSettings && project">
      <VBtn :to="{ query: { view: 'settings' } }" variant="text" prepend-icon="mdi-cog" class="mb-4">Paramètres du projet</VBtn>
      <TripdexTripPlanner :key="scope.version" :project="project" />
    </div>
    <VRow v-else>
      <VCol cols="12" md="8" lg="7">
        <VCard variant="outlined" class="pa-4 pa-sm-6">
          <form novalidate @submit.prevent="save">
            <VTextField v-model="form.title" label="Titre du projet" required maxlength="160" :disabled="busy" />
            <VAutocomplete
              v-model="form.countryIds"
              :items="countries ?? []"
              item-title="name"
              item-value="id"
              label="Pays envisagés"
              multiple
              auto-select-first="exact"
              chips
              closable-chips
              :disabled="busy || !countries"
              :loading="countriesStatus === 'pending'"
            />
            <div v-if="countriesStatus === 'error'" role="alert" class="mb-4">
              Impossible de charger le catalogue des pays.
              <VBtn variant="text" @click="refreshCountries()">Réessayer</VBtn>
            </div>
            <VTextField v-model="form.destinationLabel" label="Libellé libre de destination" maxlength="160" :disabled="busy" />
            <VRow>
              <VCol cols="12" sm="6">
                <VTextField v-model="form.plannedStartDate" type="date" label="Début prévu" :disabled="busy" />
              </VCol>
              <VCol cols="12" sm="6">
                <VTextField v-model="form.plannedEndDate" type="date" label="Fin prévue" :disabled="busy" />
              </VCol>
            </VRow>
            <p v-if="!form.plannedStartDate && !form.plannedEndDate" class="text-medium-emphasis mb-4">Sans dates</p>
            <p v-if="formError" role="alert" class="text-error mb-4">{{ formError }}</p>
            <p v-if="saved" role="status" class="mb-4">Projet enregistré.</p>
            <div class="d-flex flex-wrap ga-3">
              <VBtn v-if="!isNew" :to="`/planner/${id}`" variant="text">Retour au planificateur</VBtn>
              <VBtn type="submit" color="primary" :loading="busy && !confirmDelete">Enregistrer le projet</VBtn>
              <VBtn
                v-if="!isNew"
                color="error"
                variant="text"
                :disabled="busy"
                @click="deleteError = ''; confirmDelete = true"
              >Supprimer le projet</VBtn>
            </div>
          </form>
        </VCard>
      </VCol>
    </VRow>

    <VDialog v-model="confirmDelete" max-width="480" :persistent="busy" aria-labelledby="delete-project-title">
      <VCard>
        <VCardTitle id="delete-project-title">Supprimer ce projet ?</VCardTitle>
        <VCardText>
          La suppression du projet est définitive.
          <p v-if="deleteError" role="alert" class="text-error mt-3">{{ deleteError }}</p>
        </VCardText>
        <VCardActions>
          <VBtn :disabled="busy" @click="confirmDelete = false">Annuler</VBtn>
          <VBtn color="error" :loading="busy" @click="remove">Confirmer la suppression</VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
  </section>
</template>
