<script setup lang="ts">
const route = useRoute();
const { view, ...query } = route.query;
const path = view === "want-to-go" ? "/profile/want-to-go" : "/profile/favorites";
await navigateTo({ path, query, hash: route.hash }, { replace: true });
</script>

<template><div /></template>