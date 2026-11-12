<script setup lang="ts">
import type { City, JournalTrip } from "~/types/tripdex";
import type { IPlaceDiscoveryCandidate, IPlaceDiscoveryResponse, TPlaceDiscoveryGroup } from "~/types/interfaces/places";
import { addTripPlace } from "~/services/api/trips";
import { discoverPlaces, materializePlace } from "~/services/api/places";

const props = defineProps<{ modelValue: boolean; trip: JournalTrip }>();
const emit = defineEmits<{ "update:modelValue": [value: boolean]; added: [] }>();
const api = useTripdexApi();
const countryId = ref<string | null>(null);
const cityId = ref<string | null>(null);
const discovery = ref<IPlaceDiscoveryResponse | null>(null);
const loading = ref(false);
const error = ref("");
const addError = ref("");
const candidate = ref<IPlaceDiscoveryCandidate | null>(null);
const confirmOpen = ref(false);
const addingKey = ref<string | null>(null);
const materialized = ref<Record<string, string>>({});
const imageFailed = ref<Record<string, boolean>>({});
const added = ref<string[]>([]);
const success = ref("");
let controller: AbortController | null = null;
let version = 0;
const countries = computed(() => props.trip.countries.map((link) => link.country));
const tripCities = computed(() =>
  (props.trip.cities ?? [])
    .filter((city) => city.countryId === countryId.value)
    .sort((first, second) => first.name.localeCompare(second.name, "fr")),
);
const groups: TPlaceDiscoveryGroup[] = [
  "sights-landmarks",
  "culture-museums",
  "nature-parks",
  "heritage",
];
const keyFor = (value: IPlaceDiscoveryCandidate) => `${value.provider}:${value.externalId}`;
const labelFor = (group: TPlaceDiscoveryGroup) => ({ "sights-landmarks": "Sites & monuments", "culture-museums": "Culture & musées", "nature-parks": "Nature & parcs", heritage: "Patrimoine" })[group];
const hasCandidates = computed(() => groups.some((group) => (discovery.value?.groups[group]?.length ?? 0) > 0));

function clearDiscovery(): void { version += 1; controller?.abort(); controller = null; discovery.value = null; error.value = ""; addError.value = ""; loading.value = false; }
function cityForCountry(countryId: string | null): City | null {
  const cities = (props.trip.cities ?? []).filter((city) => city.countryId === countryId);
  return cities.length === 1 ? cities[0] ?? null : null;
}
function reset(): void { clearDiscovery(); countryId.value = countries.value.length === 1 ? countries.value[0]?.id ?? null : null; cityId.value = cityForCountry(countryId.value)?.id ?? null; candidate.value = null; confirmOpen.value = false; addingKey.value = null; materialized.value = {}; imageFailed.value = {}; added.value = []; success.value = ""; }
function close(): void { reset(); emit("update:modelValue", false); }
function chooseCandidate(value: IPlaceDiscoveryCandidate): void { if (!addingKey.value && !added.value.includes(keyFor(value))) { candidate.value = value; addError.value = ""; confirmOpen.value = true; } }
function markImageFailed(value: IPlaceDiscoveryCandidate): void { imageFailed.value = { ...imageFailed.value, [keyFor(value)]: true }; }
async function explore(): Promise<void> {
  if (!countryId.value || !cityId.value || loading.value) return;
  const requestVersion = ++version; controller?.abort(); controller = new AbortController(); discovery.value = null; error.value = ""; loading.value = true;
  try { const result = await discoverPlaces(api, countryId.value, cityId.value, controller.signal); if (!controller.signal.aborted && requestVersion === version) discovery.value = result; }
  catch { if (!controller?.signal.aborted && requestVersion === version) error.value = "La découverte des lieux est indisponible. Réessayez."; }
  finally { if (!controller?.signal.aborted && requestVersion === version) loading.value = false; }
}
async function confirm(): Promise<void> {
  if (!candidate.value || !countryId.value || addingKey.value) return;
  const selected = candidate.value; const key = keyFor(selected); addingKey.value = key; error.value = "";
  try {
    const placeId = materialized.value[key] ?? (await materializePlace(api, { provider: selected.provider, externalId: selected.externalId, expectedCountryId: countryId.value })).placeId;
    materialized.value = { ...materialized.value, [key]: placeId };
    await addTripPlace(api, props.trip.id, placeId);
    added.value = [...added.value, key]; success.value = selected.name; confirmOpen.value = false; candidate.value = null; addError.value = ""; emit("added");
  } catch { addError.value = materialized.value[key] ? "Le lieu est prêt, mais son ajout au voyage n’est pas confirmé. Réessayez." : "L’ajout du lieu n’est pas confirmé. Réessayez."; }
  finally { addingKey.value = null; }
}
watch(countryId, () => { cityId.value = cityForCountry(countryId.value)?.id ?? null; candidate.value = null; confirmOpen.value = false; clearDiscovery(); });
watch(cityId, () => { candidate.value = null; confirmOpen.value = false; clearDiscovery(); });
watch(() => props.modelValue, (open) => { if (open) reset(); else clearDiscovery(); });
onBeforeUnmount(() => controller?.abort());
</script>

<template>
  <VDialog :model-value="modelValue" max-width="760" :persistent="!!addingKey" @update:model-value="close">
    <VCard class="add-place-dialog">
      <div class="dialog-heading"><div><span class="section-kicker">NOUVEAU LIEU</span><h2>Ajouter un lieu au voyage</h2></div><VBtn variant="text" :disabled="!!addingKey" @click="close">Terminer</VBtn></div>
      <VAutocomplete v-model="countryId" :items="countries" item-title="name" item-value="id" label="Pays du voyage" clearable :disabled="!!addingKey" />
      <VAutocomplete v-if="countryId && tripCities.length" v-model="cityId" :items="tripCities" item-title="name" item-value="id" label="Ville du voyage pour la découverte" clearable :disabled="!!addingKey" />
      <p v-else-if="countryId" class="feedback" role="status">Aucune ville n’est enregistrée pour ce pays dans ce voyage. Ajoutez d’abord une ville au voyage pour découvrir des lieux.</p>
      <VBtn color="primary" :loading="loading" :disabled="!countryId || !cityId || !!addingKey" @click="explore">Explorer les lieux</VBtn>
      <VAlert v-if="success" class="place-added-success" type="success" variant="tonal" role="status">{{ success }} a été ajouté au voyage. Vous pouvez ajouter un autre lieu ou terminer.</VAlert>
      <p v-if="error" class="feedback error" role="alert">{{ error }} <button class="text-button" type="button" @click="explore">Réessayer</button></p>
      <p v-else-if="loading" role="status">Découverte des lieux…</p>
      <template v-else-if="discovery">
        <p v-if="discovery.unavailableGroups.length" class="discovery-note" role="status">Certaines catégories sont temporairement indisponibles : {{ discovery.unavailableGroups.map(labelFor).join(", ") }}.</p>
        <p v-if="!hasCandidates" class="feedback" role="status">Aucun lieu n’est disponible pour cette ville actuellement.</p>
        <section v-for="group in groups" :key="group" class="discovery-group"><h3>{{ labelFor(group) }}</h3><p v-if="discovery.unavailableGroups.includes(group)" class="muted">Cette catégorie est temporairement indisponible.</p><p v-else-if="!discovery.groups[group]?.length" class="muted">Aucun lieu trouvé dans cette catégorie.</p><ul v-else><li v-for="item in discovery.groups[group]" :key="keyFor(item)"><div class="candidate-media"><div class="candidate-image"><img v-if="item.image && !imageFailed[keyFor(item)]" :src="item.image.thumbnailUrl" :alt="item.name" loading="lazy" @error="markImageFailed(item)"><div v-else class="candidate-image-placeholder" aria-hidden="true"></div></div><div class="candidate-copy"><strong>{{ item.name }}</strong><p v-if="item.address">{{ item.address }}</p><a v-if="item.image && !imageFailed[keyFor(item)]" class="candidate-attribution" :href="item.image.attributionUrl" target="_blank" rel="noreferrer">{{ item.image.attributionText }}</a></div></div><VBtn v-if="!added.includes(keyFor(item))" variant="text" :disabled="!!addingKey" @click="chooseCandidate(item)">Ajouter</VBtn><span v-else class="candidate-added"><VIcon icon="mdi-check-circle" size="18" />Ajouté au voyage</span></li></ul></section>
      </template>
    </VCard>
  </VDialog>
  <VDialog v-model="confirmOpen" max-width="480" :persistent="!!addingKey"><VCard class="add-place-dialog"><h2>Ajouter ce lieu à ce voyage ?</h2><p v-if="candidate">{{ candidate.name }} sera ajouté à ce voyage.</p><p v-if="addError" class="feedback error" role="alert">{{ addError }}</p><div class="dialog-actions"><VBtn variant="text" :disabled="!!addingKey" @click="confirmOpen = false">Annuler</VBtn><VBtn color="travel-action" :loading="!!addingKey" :disabled="!candidate || !!addingKey" @click="confirm">Ajouter au voyage</VBtn></div></VCard></VDialog>
</template>

<style scoped>
.add-place-dialog { padding: 24px; }.dialog-heading,.dialog-actions { display:flex; justify-content:space-between; gap:12px; }.dialog-actions { justify-content:flex-end; margin-top:24px; }.dialog-heading h2 { margin:8px 0 16px; }.add-place-dialog :deep(.v-autocomplete),.add-place-dialog > .v-btn,.place-added-success { margin-top:12px; }.discovery-group { margin-top:24px; }.discovery-group ul { display:grid; gap:8px; padding:0; list-style:none; }.discovery-group li { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px; border:1px solid rgba(var(--v-theme-primary),.16); border-radius:10px; }.discovery-group p { margin:4px 0 0; color:rgba(var(--v-theme-on-surface),.68); }.candidate-media { display:flex; align-items:center; min-width:0; gap:12px; }.candidate-image,.candidate-image-placeholder { width:96px; height:72px; flex:none; border-radius:6px; overflow:hidden; background:rgba(var(--v-theme-on-surface),.08); }.candidate-image img { width:100%; height:100%; display:block; object-fit:cover; }.candidate-copy { min-width:0; }.candidate-attribution { display:block; max-width:260px; overflow:hidden; color:rgba(var(--v-theme-on-surface),.56); font-size:11px; text-overflow:ellipsis; white-space:nowrap; }.candidate-added { align-items:center; color:rgb(var(--v-theme-success)); display:inline-flex; font-size:13px; font-weight:600; gap:4px; } @media (max-width:600px){.dialog-heading,.discovery-group li{align-items:stretch;flex-direction:column;}.candidate-media{align-items:flex-start;}}
</style>
