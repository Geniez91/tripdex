<script setup lang="ts">
const { query, hash } = useRoute();
await navigateTo({ path: "/profile/want-to-go", query, hash }, { replace: true });
</script>

<template><div /></template>