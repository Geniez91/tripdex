<script setup lang="ts">
import type { Country } from "~/types/tripdex";

const props = withDefaults(
  defineProps<{
    country: Country | null;
    selectable?: boolean;
    modelValue?: string[];
  }>(),
  { selectable: false, modelValue: () => [] },
);
const emit = defineEmits<{ "update:modelValue": [cityIds: string[]] }>();
const config = useRuntimeConfig();
const countryId = computed<string | null>(() => props.country?.id ?? null);
const { cities, loading, failed, reload } = useCountryCities(
  countryId,
  config.public.apiBase,
);
const selectedCityIds = computed({
  get: (): string[] => props.modelValue,
  set: (cityIds: string[]): void => emit("update:modelValue", cityIds),
});
</script>

<template>
  <section class="supported-cities" :aria-busy="loading">
    <p v-if="!country" class="muted" role="status">
      Choisissez un pays pour voir les villes prises en charge.
    </p>
    <p v-else-if="loading" class="muted" role="status">
      Chargement des villes prises en charge pour {{ country.name }}…
    </p>
    <div v-else-if="failed" class="feedback error" role="alert">
      Impossible de charger les villes prises en charge.
      <button class="text-button" type="button" @click="reload()">Réessayer</button>
    </div>
    <p v-else-if="!cities.length" class="muted" role="status">
      Aucune ville prise en charge n’est actuellement disponible pour {{ country.name }}.
    </p>
    <VAutocomplete
      v-else-if="selectable"
      v-model="selectedCityIds"
      :items="cities"
      item-title="name"
      item-value="id"
      label="Rechercher des villes"
      multiple
      chips
      closable-chips
      clearable
      :loading="loading"
      :menu-props="{ maxHeight: 320 }"
      no-data-text="Aucune ville prise en charge trouvée."
    />
    <ul v-else class="supported-city-list">
      <li v-for="city in cities" :key="city.id">{{ city.name }}</li>
    </ul>
  </section>
</template>
