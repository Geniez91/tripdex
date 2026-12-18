<script setup lang="ts">
import type { ICountryAtlasCity } from "~/types/interfaces/city-exploration";

const props = defineProps<{
  cities: ICountryAtlasCity[];
  selectedCityId: string | null;
  projectCoordinates: (
    longitude: number | undefined,
    latitude: number | undefined,
  ) => [number, number] | null;
}>();
const emit = defineEmits<{ select: [cityId: string] }>();
const markers = computed(() =>
  props.cities.flatMap((city) => {
    const point = props.projectCoordinates(city.longitude, city.latitude);
    return point ? [{ city, point }] : [];
  }),
);
</script>

<template>
  <g class="country-atlas-markers">
    <path
      v-for="{ city, point } in markers"
      :key="city.id"
      :transform="`translate(${point[0]} ${point[1]})`"
      d="M 0 -5 L 5 0 L 0 5 L -5 0 Z"
      class="country-atlas-city-marker"
      :class="{
        visited: city.visitCount !== undefined,
        selected: selectedCityId === city.id,
      }"
      :data-city-id="city.id"
      tabindex="0"
      role="button"
      :aria-pressed="selectedCityId === city.id"
      :aria-label="`${city.name} \u2014 ${city.visitCount === undefined ? 'Ville prise en charge' : 'Ville visit\u00e9e'}`"
      @click.stop="emit('select', city.id)"
      @keydown.enter.prevent="emit('select', city.id)"
      @keydown.space.prevent="emit('select', city.id)"
    >
      <title>
        {{ city.name }} &middot;
        {{
          city.visitCount === undefined
            ? "Ville prise en charge"
            : "Ville visit\u00e9e"
        }}
      </title>
    </path>
  </g>
</template>

<style scoped>
.country-atlas-city-marker {
  fill: rgb(var(--v-theme-surface));
  stroke: rgb(var(--v-theme-primary));
  stroke-width: 1.7;
  vector-effect: non-scaling-stroke;
  cursor: pointer;
}
.country-atlas-city-marker.visited {
  fill: rgb(var(--v-theme-primary));
}
.country-atlas-city-marker.selected,
.country-atlas-city-marker:focus-visible {
  stroke: rgb(var(--v-theme-ink));
  stroke-width: 2.5;
  outline: none;
}
</style>
