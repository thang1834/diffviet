<script setup lang="ts">
import type { ToolPage } from '../utils/tools'
import { canonicalUrl } from '../utils/seo'

const props = defineProps<{ tool: ToolPage }>()
const { locale, prefix } = useLocale()
const siteUrl = useRuntimeConfig().public.siteUrl as string
const title = computed(() => locale.value === 'vi' ? props.tool.titleVi : props.tool.titleEn)
const intro = computed(() => locale.value === 'vi' ? props.tool.introVi : props.tool.introEn)
const guide = computed(() => locale.value === 'vi' ? props.tool.guideVi : props.tool.guideEn)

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
    <section class="max-w-3xl">
      <h2 class="text-xl font-semibold">{{ locale === 'vi' ? 'Cách dùng' : locale === 'zh' ? '使用方法' : 'How to use' }}</h2>
      <ol class="mt-2 list-decimal space-y-1 pl-5 text-neutral-700 dark:text-neutral-200">
        <li v-for="step in guide" :key="step">{{ step }}</li>
      </ol>
      <p class="mt-4 text-sm text-neutral-500">
        {{ locale === 'vi'
          ? 'Toàn bộ quá trình so sánh chạy trong trình duyệt của bạn. DiffViet không cần tài khoản và không gửi nội dung lên máy chủ.'
          : 'The whole comparison runs in your browser. DiffViet needs no account and never sends your content to a server.' }}
      </p>
      <p class="mt-2 text-sm">
        <NuxtLink :to="prefix || '/'" class="text-teal-700 underline dark:text-teal-300">
          {{ locale === 'vi' ? '← Mở công cụ so sánh tổng quát' : locale === 'zh' ? '← 打开通用对比工具' : '← Open the general diff tool' }}
        </NuxtLink>
      </p>
    </section>
  </div>
</template>
