<script setup lang="ts">
import { findItTool } from '~/utils/it-tools'
import { IT_FRAME } from '~/utils/it-tools/locale'

const route = useRoute()
const { locale, prefix } = useLocale()
const frame = computed(() => IT_FRAME[locale.value])
const tool = findItTool(String(route.params.slug))
if (!tool) throw createError({ statusCode: 404, statusMessage: frame.value.missing })
if (tool.link) await navigateTo(`${prefix.value}${tool.link}`)
useSeoMeta({ title: `${tool.name} — DiffViet`, description: tool.desc })
</script>

<template>
  <div v-if="tool" class="mx-auto max-w-4xl space-y-4">
    <NuxtLink :to="`${prefix}/cong-cu`" class="text-sm text-teal-700 hover:underline dark:text-teal-300">← {{ frame.title }}</NuxtLink>
    <h1 class="text-2xl font-bold">{{ tool.name }}</h1>
    <p class="text-sm text-neutral-500">{{ tool.desc }} {{ frame.privacy }}</p>
    <ItToolRunner :tool="tool" />
  </div>
</template>
