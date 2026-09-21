<script setup lang="ts">
import type { Country } from "~/types/tripdex";
import CountryFlag from "~/components/tripdex/CountryFlag.vue";

defineProps<{ country: Country }>();
</script>

<template>
  <section
    class="country-atlas-experience"
    aria-labelledby="country-atlas-title"
  >
    <header class="country-atlas-header">
      <span class="eyebrow">COUNTRY ATLAS</span>
      <h2 id="country-atlas-title">
        <CountryFlag :iso2="country.iso2" :name="country.name" />
        {{ country.name }}
      </h2>
    </header>
    <CountryAtlas :country="country" />
  </section>
</template>

<style scoped>
.country-atlas-experience {
  margin: 24px 20px 0;
  padding: 20px;
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: var(--tripdex-radius-lg);
  background: rgb(var(--v-theme-surface));
}
.country-atlas-header h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 6px 0;
}
@media (max-width: 600px) {
  .country-atlas-experience {
    margin-inline: 16px;
    padding: 16px;
  }
}
</style>
