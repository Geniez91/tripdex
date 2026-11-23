<script setup lang="ts">
import FriendTrip from '~/components/activity/FriendTrip.vue';
const {profile,sessionVersion}=useAuth();
const route=useRoute();
</script>
<template><main class="py-6"><ClientOnly><FriendTrip v-if="profile" :key="sessionVersion+':'+route.params.id" :id="String(route.params.id)" /></ClientOnly></main></template>
