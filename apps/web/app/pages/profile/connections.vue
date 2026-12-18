<script setup lang="ts">
import ConnectionsPanel from '~/components/profile/ConnectionsPanel.vue';
const auth = useAuth();
</script>

<template>
  <ClientOnly>
    <ConnectionsPanel v-if="auth.profile.value" :key="auth.profile.value.id" />
  </ClientOnly>
</template>
