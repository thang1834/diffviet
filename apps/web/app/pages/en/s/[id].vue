<script setup lang="ts">
const route = useRoute()
</script>

<template>
  <SharePanel :share-id="String(route.params.id)" />
</template>
