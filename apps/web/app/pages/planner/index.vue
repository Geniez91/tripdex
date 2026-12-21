<script setup lang="ts">
import { getTripProjects } from "~/services/api/trip-projects";
import { formatTripPeriod } from "~/utils/dates";

const api = useTripdexApi();
const { scope } = usePrivateSession();
const { data: projects, status, refresh } = await useAsyncData(
  () => `private-trip-projects-${scope.value.version}`,
  (_app, { signal }) => getTripProjects(api, signal),
  { server: false },
);
</script>

<template>
  <section class="py-8" aria-labelledby="projects-title">
    <header class="d-flex flex-wrap justify-space-between align-center ga-4 mb-6">
      <h1 id="projects-title">Mes projets</h1>
      <VBtn to="/planner/new" color="primary" prepend-icon="mdi-plus">Nouveau projet</VBtn>
    </header>

    <div v-if="status === 'error'" role="alert">
      Impossible de charger vos projets.
      <VBtn variant="text" @click="refresh()">Réessayer</VBtn>
    </div>
    <p v-else-if="!projects" role="status">Chargement des projets…</p>
    <p v-else-if="!projects.length">Vous n’avez encore aucun projet de voyage.</p>

    <VRow v-else tag="ul" class="list-none" aria-label="Projets de voyage">
      <VCol v-for="project in projects" :key="project.id" tag="li" cols="12" sm="6" lg="4">
        <VCard :to="`/planner/${project.id}`" variant="outlined" height="100%">
          <VCardText class="project-summary">
            <h2 class="text-h6">{{ project.title }}</h2>
            <p v-if="project.destinationLabel">{{ project.destinationLabel }}</p>
            <p class="text-medium-emphasis">
              {{ project.plannedStartDate ? formatTripPeriod(project.plannedStartDate, project.plannedEndDate) : "Sans dates" }}
            </p>
          </VCardText>
        </VCard>
      </VCol>
    </VRow>
  </section>
</template>

<style scoped>
.list-none { list-style: none; }
.project-summary { overflow-wrap: anywhere; }
</style>
