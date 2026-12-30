<script setup lang="ts">
import type { ITripProject } from "~/types/interfaces/trip-projects";
import type { ITripProjectActivity, ITripProjectActivityInput } from "~/types/interfaces/trip-project-activities";
import { getTripProjectActivities, saveTripProjectActivity, deleteTripProjectActivity } from "~/services/api/trip-projects";
import { searchCollectionPlaces } from "~/services/api/personal-collections";
import { activitiesOverlap, googleAgendaUrl, plannerDate, plannerIcs } from "~/utils/trip-planner-calendar";

const props = defineProps<{ project: ITripProject }>();
const api = useTripdexApi();
const { scope } = usePrivateSession();
const { data, status, error, refresh } = useAsyncData(
  () => `trip-planner-${scope.value.version}-${props.project.id}`,
  (_app, { signal }) => getTripProjectActivities(api, props.project.id, signal),
  { server: false },
);
const day = ref(1);
const weekly = ref(false);
const busy = ref(false);
const message = ref("");
const editor = ref<ITripProjectActivityInput>();
const editing = ref<string>();
const deleting = ref<ITripProjectActivity>();
const dragged = ref<ITripProjectActivity>();
const placeQuery = ref("");
const places = ref<Awaited<ReturnType<typeof searchCollectionPlaces>>["places"]>([]);
const searching = ref(false);
const activityList = computed(() => data.value ?? []);
const days = computed(() => {
  const first = weekly.value ? 1 + Math.floor((day.value - 1) / 7) * 7 : day.value;
  return Array.from({ length: weekly.value ? Math.min(7, 3661 - first) : 1 }, (_, index) => first + index);
});
const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const timeZones = [...new Set([zone, "UTC", ...Intl.supportedValuesOf("timeZone")])];
const pendingOps = ref(0);
const bySlot = computed(() => {
  const slots = new Map<string, ITripProjectActivity[]>();
  for (const activity of activityList.value) {
    const key = `${activity.day}:${activity.startTime?.slice(0, 2) ?? ""}`;
    const bucket = slots.get(key) ?? [];
    bucket.push(activity);
    slots.set(key, bucket);
  }
  return slots;
});
const conflicts = computed(() => new Set(activityList.value.filter(activity =>
  activityList.value.some(other => activitiesOverlap(props.project.plannedStartDate, activity, other)),
).map(activity => activity.id)));
const sortedSlots = (current: number) => ["", ...hours].map(hour => ({
  hour, activities: bySlot.value.get(`${current}:${hour}`) ?? [],
}));

function open(activity?: ITripProjectActivity, duplicate = false, current = day.value, hour = "") {
  message.value = "";
  placeQuery.value = "";
  places.value = [];
  pendingOps.value++;
  editing.value = duplicate ? undefined : activity?.id;
  if (activity) {
    const { id: _id, ...input } = activity;
    editor.value = { ...input, ...(duplicate ? { title: input.title.slice(0, 151) + " (copie)", position: input.position + 1 } : {}) };
  } else {
    editor.value = { title: "", description: "", location: "", imageUrl: null, placeId: null,
      day: current, position: activityList.value.filter(a => a.day === current).at(-1)?.position ?? 0,
      startTime: hour ? hour + ":00" : null, endTime: null, timeZone: zone };
    if (activityList.value.some(a => a.day === current)) editor.value.position++;
  }
}

async function findPlaces() {
  if (searching.value || placeQuery.value.trim().length < 2) return;
  const request = ++pendingOps.value;
  searching.value = true;
  try {
    const response = await searchCollectionPlaces(api, placeQuery.value.trim());
    if (request === pendingOps.value) places.value = response.places;
  } catch {
    if (request === pendingOps.value) message.value = "Recherche de lieux indisponible.";
  } finally { searching.value = false; }
}

async function run(operation: () => Promise<ITripProjectActivity[]>, success?: () => void) {
  if (busy.value) return;
  const version = scope.value.version;
  busy.value = true;
  message.value = "";
  try {
    const result = await operation();
    if (version === scope.value.version) { data.value = result; success?.(); }
  } catch {
    if (version === scope.value.version) message.value = "Modification impossible. Vérifiez les données ou rechargez le planning.";
  } finally { busy.value = false; }
}

function save() {
  if (!editor.value) return;
  const input = { ...editor.value, day: Number(editor.value.day) };
  void run(() => saveTripProjectActivity(api, props.project.id, input, editing.value), () => {
    day.value = input.day; editor.value = undefined;
  });
}

function drop(current: number, hour: string, before?: ITripProjectActivity) {
  const activity = dragged.value;
  dragged.value = undefined;
  if (!activity || activity.id === before?.id) return;
  const { id, ...input } = activity;
  const sameSlot = activity.startTime?.slice(0, 2) === hour;
  const startTime = hour ? sameSlot ? activity.startTime : hour + ":00" : null;
  let endTime = startTime ? activity.endTime : null;
  if (!sameSlot && startTime && activity.startTime && activity.endTime) {
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    const end = minutes(startTime) + minutes(activity.endTime) - minutes(activity.startTime);
    if (end >= 24 * 60) {
      message.value = "Ce déplacement dépasse minuit. Modifiez la durée avant de déplacer l’activité.";
      return;
    }
    endTime = String(Math.floor(end / 60)).padStart(2, "0") + ":" + String(end % 60).padStart(2, "0");
  }
  const position = before?.position ?? (activityList.value.filter(a => a.day === current).at(-1)?.position ?? 0) + 1;
  void run(() => saveTripProjectActivity(api, props.project.id, {
    ...input, day: current, position, startTime, endTime,
  }, id));
}

function exportCalendar(activity?: ITripProjectActivity) {
  const start = props.project.plannedStartDate;
  if (!start) return;
  message.value = "";
  try {
    if (activity) {
      window.open(googleAgendaUrl(start, activity), "_blank", "noopener,noreferrer");
      return;
    }
    const url = URL.createObjectURL(new Blob([plannerIcs(start, activityList.value)], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "planning-tripdex.ics"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { message.value = "Impossible d’exporter : vérifiez les horaires et les changements d’heure."; }
}
</script>

<template>
  <div>
    <div class="d-flex flex-wrap ga-2 align-center mb-4">
      <VBtn color="primary" prepend-icon="mdi-plus" :disabled="busy || status !== 'success'" @click="open()">Activité</VBtn>
      <VBtn variant="outlined" :disabled="!project.plannedStartDate || !activityList.length" @click="exportCalendar()">Exporter ICS</VBtn>
      <VBtnToggle :model-value="weekly" mandatory density="compact" @update:model-value="weekly = $event === true">
        <VBtn :value="false">Journée</VBtn><VBtn :value="true">Semaine</VBtn>
      </VBtnToggle>
      <div class="d-flex ga-2 align-center">
        <VBtn icon="mdi-chevron-left" aria-label="Période précédente" :disabled="day === 1" @click="day = Math.max(1, day - (weekly ? 7 : 1))" />
        <span>Jour {{ days[0] }}<template v-if="weekly"> à {{ days.at(-1) }}</template></span>
        <VBtn icon="mdi-chevron-right" aria-label="Période suivante" :disabled="day === 3660" @click="day = Math.min(3660, day + (weekly ? 7 : 1))" />
      </div>
    </div>
    <p v-if="!project.plannedStartDate" class="mb-4">Projet sans dates. Ajoutez une date de début dans les paramètres pour exporter le planning.</p>
    <p v-if="message && !editor && !deleting" role="alert">{{ message }}</p>
    <p v-if="status === 'pending'" role="status">Chargement du planning…</p>
    <div v-else-if="error" role="alert">Planning indisponible. <VBtn variant="text" @click="refresh()">Réessayer</VBtn></div>
    <div v-else class="planner-scroll">
      <div class="planner-grid" :class="{ 'planner-week': weekly }">
        <section v-for="current in days" :key="current" :aria-label="'Jour ' + current">
          <h2 class="text-h6 pa-3">Jour {{ current }}<small v-if="project.plannedStartDate"> · {{ plannerDate(project.plannedStartDate, current) }}</small></h2>
          <div v-for="{ hour, activities } in sortedSlots(current)" :key="hour" class="planner-slot pa-2"
            @dragover.prevent @drop.prevent="drop(current, hour)">
            <VBtn variant="text" size="small" :aria-label="'Ajouter au jour ' + current + (hour ? ' à ' + hour + ' h' : ' sans horaire')"
              @click="open(undefined, false, current, hour)">{{ hour ? hour + ':00' : 'Sans horaire' }}</VBtn>
            <VCard v-for="activity in activities" :key="activity.id" variant="tonal" class="mb-2"
              :draggable="!busy" @dragstart="dragged = activity; $event.dataTransfer?.setData('text/plain', activity.id)"
              @dragend="dragged = undefined" @drop.stop.prevent="drop(current, hour, activity)">
              <VImg v-if="activity.imageUrl" :src="activity.imageUrl" alt="" max-height="120" cover referrerpolicy="no-referrer" />
              <VCardTitle class="text-wrap">{{ activity.title }}</VCardTitle>
              <VCardText>
                <p v-if="activity.startTime">{{ activity.startTime }}<template v-if="activity.endTime"> – {{ activity.endTime }}</template> · {{ activity.timeZone }}</p>
                <p v-if="activity.location">{{ activity.location }}</p>
                <p v-if="activity.description">{{ activity.description }}</p>
                <p v-if="conflicts.has(activity.id)" class="text-warning">Chevauchement horaire</p>
              </VCardText>
              <VCardActions class="flex-wrap">
                <VBtn size="small" :disabled="busy" @click="open(activity)">Modifier</VBtn>
                <VBtn size="small" :disabled="busy" @click="open(activity, true)">Dupliquer</VBtn>
                <VBtn size="small" :disabled="busy" color="error" @click="message = ''; deleting = activity">Supprimer</VBtn>
                <VBtn size="small" :disabled="!project.plannedStartDate" @click="exportCalendar(activity)">Google Agenda</VBtn>
              </VCardActions>
            </VCard>
          </div>
        </section>
      </div>
    </div>
    <VDialog :model-value="!!editor" max-width="650" :persistent="busy" aria-labelledby="planner-activity-title"
      @update:model-value="value => { if (!value) editor = undefined; }">
      <VCard v-if="editor" tag="form" @submit.prevent="save">
        <VCardTitle id="planner-activity-title">{{ editing ? "Modifier l’activité" : "Nouvelle activité" }}</VCardTitle>
        <VCardText>
          <VTextField v-model="editor.title" label="Titre" aria-label="Titre" required maxlength="160" />
          <VTextarea v-model="editor.description" label="Description" maxlength="2000" rows="2" />
          <VTextField v-model="editor.location" label="Lieu" maxlength="200" />
          <div class="d-flex flex-wrap ga-2 align-center">
            <VTextField v-model="placeQuery" label="Chercher un lieu TripDex" maxlength="100" />
            <VBtn type="button" :loading="searching" @click="findPlaces">Chercher</VBtn>
          </div>
          <VBtn v-for="place in places" :key="place.placeId" type="button" variant="text"
            @click="editor.placeId = place.placeId; editor.location = place.name; places = []">{{ place.name }} · {{ place.country }}</VBtn>
          <VBtn v-if="editor.placeId" type="button" variant="text" @click="editor.placeId = null">Dissocier le lieu TripDex</VBtn>
          <VTextField v-model="editor.imageUrl" label="URL HTTPS de l’image" maxlength="2048" />
          <VRow>
            <VCol cols="12" sm="4"><VTextField v-model="editor.day" type="number" label="Jour" min="1" max="3660" required /></VCol>
            <VCol cols="6" sm="4"><VTextField v-model="editor.startTime" type="time" label="Début" /></VCol>
            <VCol cols="6" sm="4"><VTextField v-model="editor.endTime" type="time" label="Fin" /></VCol>
          </VRow>
          <VAutocomplete v-model="editor.timeZone" :items="timeZones" label="Fuseau de destination" />
          <p v-if="message" role="alert">{{ message }}</p>
        </VCardText>
        <VCardActions>
          <VBtn type="button" :disabled="busy" @click="editor = undefined">Annuler</VBtn>
          <VBtn type="submit" color="primary" :loading="busy">Enregistrer</VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
    <VDialog :model-value="!!deleting" max-width="440" :persistent="busy" @update:model-value="value => { if (!value) deleting = undefined; }">
      <VCard v-if="deleting">
        <VCardTitle>Supprimer l’activité ?</VCardTitle>
        <VCardText>{{ deleting.title }}<p v-if="message" role="alert">{{ message }}</p></VCardText>
        <VCardActions>
          <VBtn :disabled="busy" @click="deleting = undefined">Annuler</VBtn>
          <VBtn color="error" :loading="busy"
            @click="run(() => deleteTripProjectActivity(api, project.id, deleting!.id), () => { deleting = undefined; })">Supprimer</VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
  </div>
</template>

<style scoped>
.planner-scroll { overflow-x: auto; }
.planner-grid { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; }
.planner-week { grid-auto-columns: minmax(13rem, 1fr); grid-template-rows: repeat(26, auto); }
.planner-week > section { display: grid; grid-row: 1 / span 26; grid-template-rows: subgrid; }
.planner-slot { min-height: 3.25rem; border-block-start: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.planner-slot :deep(.v-card) { cursor: grab; overflow-wrap: anywhere; }
</style>
