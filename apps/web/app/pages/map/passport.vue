<script setup lang="ts">
import PassportBook from "~/components/passport/PassportBook.vue";

const auth = useAuth();
const { owner, visitedCountries, loading, error, refresh } = useAtlasVisitedCountries();
</script>

<template>
  <section aria-labelledby="passport-heading">
    <NuxtLink to="/map" class="d-inline-flex align-center ga-2 mb-4">
      <VIcon icon="mdi-arrow-left" size="18" aria-hidden="true" /> Retour à l’Atlas
    </NuxtLink>
    <h2 id="passport-heading" class="mb-4">Mon passeport</h2>
    <ClientOnly>
      <PassportBook v-if="owner" :profile="auth.profile.value" :countries="visitedCountries"
        :loading="loading" :failed="!!error" hide-account-actions @retry="refresh()" />
    </ClientOnly>
  </section>
</template>