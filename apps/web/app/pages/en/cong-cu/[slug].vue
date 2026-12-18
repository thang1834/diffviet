<script setup lang="ts">
import { findItTool } from '~/utils/it-tools'
const route = useRoute()
const tool = findItTool(String(route.params.slug))
if (!tool) throw createError({ statusCode: 404, statusMessage: 'Không có công cụ này' })
if (tool.link) await navigateTo(tool.link)
useSeoMeta({ title: `${tool.name} — DiffViet`, description: tool.desc })
</script>

<template>
  <div v-if="tool" class="mx-auto max-w-4xl space-y-4">
    <NuxtLink to="/cong-cu" class="text-sm text-teal-700 hover:underline dark:text-teal-300">← Công cụ IT</NuxtLink>
    <h1 class="text-2xl font-bold">{{ tool.name }}</h1>
    <p class="text-sm text-neutral-500">{{ tool.desc }} Xử lý tại trình duyệt, dữ liệu không gửi lên máy chủ.</p>
    <ItToolRunner :tool="tool" />
  </div>
</template>
