<script setup lang="ts">
const { query, hash } = useRoute();
await navigateTo({ path: "/profile/favorites", query, hash }, { replace: true });
</script>

<template><div /></template>