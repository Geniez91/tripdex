<script setup lang="ts">
import TravelerProfile from '~/components/profile/TravelerProfile.vue';
const route = useRoute();
const { status } = useAuth();
const { scope } = usePrivateSession();
</script>
<template>
  <main class="py-6 py-md-10">
    <ClientOnly>
      <TravelerProfile v-if="status === 'authenticated' || status === 'anonymous'"
        :key="scope.version + ':' + status + ':' + route.params.username" :username="String(route.params.username)" />
      <p v-else role="status">{{ status === 'error' ? 'Session indisponible.' : 'Chargement du profil…' }}</p>
    </ClientOnly>
  </main>
</template>
