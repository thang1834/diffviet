<script setup lang="ts">
import type { ToolPage } from '../utils/tools'
import { canonicalUrl } from '../utils/seo'

const props = defineProps<{ tool: ToolPage }>()
const { locale, prefix } = useLocale()
const siteUrl = useRuntimeConfig().public.siteUrl as string
const title = computed(() => locale.value === 'vi' ? props.tool.titleVi : props.tool.titleEn)
const intro = computed(() => locale.value === 'vi' ? props.tool.introVi : props.tool.introEn)

useSeoMeta({
  title: () => `${title.value} — DiffViet`,
  description: () => intro.value,
  ogTitle: () => `${title.value} — DiffViet`,
  ogDescription: () => intro.value,
  twitterTitle: () => `${title.value} — DiffViet`,
  twitterDescription: () => intro.value,
})
useHead({
  htmlAttrs: { lang: locale.value },
  link: [
    { rel: 'alternate', hreflang: 'vi', href: canonicalUrl(siteUrl, `/tools/${props.tool.slug}`) },
    { rel: 'alternate', hreflang: 'en', href: canonicalUrl(siteUrl, `/en/tools/${props.tool.slug}`) },
    { rel: 'alternate', hreflang: 'zh', href: canonicalUrl(siteUrl, `/zh/tools/${props.tool.slug}`) },
  ],
})
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-3xl font-bold">{{ title }}</h1>
      <p class="mt-2 max-w-3xl text-neutral-600 dark:text-neutral-300">{{ intro }}</p>
    </div>
    <FormatTool v-if="tool.formatMode" :initial-mode="tool.formatMode" :initial-kind="tool.formatKind" />
    <DiffTool v-else :preset-language="tool.language" :sample-left="tool.sampleLeft" :sample-right="tool.sampleRight" />
  </div>
</template>
