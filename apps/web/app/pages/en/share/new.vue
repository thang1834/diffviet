<script setup lang="ts">
const { locale } = useLocale()
</script>

<template>
  <div class="space-y-4">
    <h1 class="text-2xl font-bold">{{ locale === 'vi' ? 'Tạo link chia sẻ' : 'Create a share link' }}</h1>
    <ShareCreateForm />
  </div>
</template>
