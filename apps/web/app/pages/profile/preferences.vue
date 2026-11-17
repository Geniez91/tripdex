<script setup lang="ts">
const { query } = useRoute();
const target = query.view === "want-to-go" ? "/lists/want-to-go"
  : query.view === "favorites" ? "/lists/favorites" : "/lists";
await navigateTo(target, { replace: true });
</script>

<template><div /></template>
