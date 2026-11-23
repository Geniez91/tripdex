<script setup lang="ts">
import TravelActivity from '~/components/activity/TravelActivity.vue';
const {profile,sessionVersion}=useAuth();
</script>
<template><ClientOnly><TravelActivity v-if="profile" :key="sessionVersion" /></ClientOnly></template>
