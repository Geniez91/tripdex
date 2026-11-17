<script setup lang="ts">
import type { Country } from "~/types/tripdex";
import { getCountries } from "~/services/api/countries";
import { getVisitedCountries } from "~/services/api/profile";
import ProgressionDashboard from "~/components/progression/ProgressionDashboard.vue";
import PassportBook from "~/components/passport/PassportBook.vue";

const config = useRuntimeConfig();
const auth = useAuth();
const api = useTripdexApi();
const owner = computed(() => auth.status.value === "authenticated" ? auth.profile.value?.id : undefined);
const { data: countries, error: catalogError, refresh: refreshCatalog } = useLazyAsyncData<Country[]>(
  "atlas-country-catalog",
  (_app, { signal }) => getCountries(config.public.apiBase, signal),
  { server: false, default: () => [] },
);
const { data: visited, status, error, refresh } = useLazyAsyncData(
  computed(() => "private-atlas-visits:" + (owner.value ?? "guest")),
  async () => {
    const ownerId = owner.value;
    return { ownerId, countries: ownerId ? await getVisitedCountries(api) : [] };
  },
  { server: false },
);
const visitedCountries = computed(() => visited.value?.ownerId === owner.value ? visited.value?.countries ?? [] : []);
const visitedIso3 = computed(() => visitedCountries.value.map(country => country.iso3));
const loading = computed(() => status.value === "idle" || status.value === "pending");
</script>

<template>
  <div>
    <p v-if="catalogError" role="alert">
      Impossible de charger le référentiel des pays.
      <button class="text-button" type="button" @click="refreshCatalog()">Réessayer</button>
    </p>
    <ProgressionDashboard
      :countries="countries"
      :visited-iso3="visitedIso3"
      :map-loading="loading || (!countries.length && !catalogError)"
      :map-available="status === 'success' && countries.length > 0"
      :map-error="error ? 'Impossible de récupérer vos pays visités.' : null"
      @retry-map="refresh()"
    />
    <ClientOnly>
      <section v-if="owner" class="mt-8 mt-md-12" aria-labelledby="atlas-passport-title">
        <h2 id="atlas-passport-title" class="mb-4">Mon passeport</h2>
        <PassportBook :profile="auth.profile.value" :countries="visitedCountries"
          :loading="loading" :failed="!!error" hide-account-actions @retry="refresh()" />
      </section>
    </ClientOnly>
  </div>
</template>