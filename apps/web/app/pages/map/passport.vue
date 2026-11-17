<script setup lang="ts">
import PassportBook from "~/components/passport/PassportBook.vue";

const auth = useAuth();
const { owner, visitedCountries, loading, error, refresh } = useAtlasVisitedCountries();
</script>

<template>
  <ClientOnly>
    <PassportBook v-if="owner" :profile="auth.profile.value" :countries="visitedCountries"
      :loading="loading" :failed="!!error" hide-account-actions @retry="refresh()" />
  </ClientOnly>
</template>
