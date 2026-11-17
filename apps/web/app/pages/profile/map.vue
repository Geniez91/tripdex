<script setup lang="ts">
const { query, hash } = useRoute();
await navigateTo({ path: "/map", query, hash }, { replace: true });
</script>

<template><div /></template>
