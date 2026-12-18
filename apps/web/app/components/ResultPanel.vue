<script setup lang="ts">
// Shared result panel layout (UX sync 2026-12-18): rounded bordered
// frame, "Kết quả ..." title (+ file/format sublabel) on the left,
// copy/download/expand actions right-aligned on the title row.
withDefaults(defineProps<{
  title: string
  sublabel?: string
}>(), { sublabel: '' })
</script>

<template>
  <section class="space-y-2 rounded-lg border border-neutral-200 p-3 dark:border-neutral-800" :aria-label="title">
    <div class="flex flex-wrap items-center gap-2">
      <h3 class="font-semibold">
        {{ title }}
        <span v-if="sublabel" class="text-sm font-normal text-neutral-500">({{ sublabel }})</span>
      </h3>
      <span class="ml-auto flex items-center gap-1">
        <slot name="actions" />
      </span>
    </div>
    <slot />
  </section>
</template>
