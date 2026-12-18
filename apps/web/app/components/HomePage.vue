<script setup lang="ts">
import { TOOL_PAGES } from '../utils/tools'

const { locale, prefix, t } = useLocale()
// Main home strings in all three locales (#73); tool cards fall back to
// English copy under /zh until tools.ts gains zh fields.
const pick = (vi: string, en: string, zh: string) =>
  locale.value === 'vi' ? vi : locale.value === 'zh' ? zh : en
const seoTitle = computed(() => pick(
    'DiffViet — So sánh diff 100% tại trình duyệt',
    'DiffViet — Diff 100% in your browser',
    'DiffViet — 100% 在浏览器中对比差异',
  ))
const seoDescription = computed(() => pick(
    'So sánh text, code, JSON, Excel, PDF, Word, ảnh, thư mục ngay trong trình duyệt. Không tài khoản, nội dung không rời khỏi máy.',
    'Compare text, code, JSON, Excel, PDF, Word, images and folders right in your browser. No account, content never leaves your device.',
    '直接在浏览器中对比文本、代码、JSON、Excel、PDF、Word、图片和文件夹。无需账户,内容不会离开您的设备。',
  ))
useSeoMeta({
  title: seoTitle,
  description: seoDescription,
  ogTitle: seoTitle,
  ogDescription: seoDescription,
  twitterTitle: seoTitle,
  twitterDescription: seoDescription,
})
useHead({ htmlAttrs: { lang: locale.value } })
</script>

<template>
  <div class="space-y-8">
    <DiffTool />

    <section class="space-y-4">
      <h2 class="text-2xl font-semibold">
        {{ pick('So sánh theo định dạng: JSON, Excel, PDF, Word, ảnh, thư mục', 'Compare by format: JSON, Excel, PDF, Word, images, folders', '按格式对比:JSON、Excel、PDF、Word、图片、文件夹') }}
      </h2>
      <FormatTool />
    </section>

    <section class="space-y-3">
      <h2 class="text-2xl font-semibold">{{ pick('Merge 3 chiều, GitHub/URL và team', '3-way merge, GitHub/URL and teams', '三方合并、GitHub/URL 与团队') }}</h2>
      <div class="flex flex-wrap gap-3 text-sm">
        <NuxtLink :to="`${prefix}/merge`" class="rounded-lg border border-neutral-200 px-4 py-3 font-medium hover:border-teal-500 dark:border-neutral-800">
          {{ locale === 'vi' ? 'Merge base/ours/theirs' : 'Merge base/ours/theirs' }}
        </NuxtLink>
        <NuxtLink :to="`${prefix}/tools/github-diff`" class="rounded-lg border border-neutral-200 px-4 py-3 font-medium hover:border-teal-500 dark:border-neutral-800">
          {{ pick('Diff từ GitHub / URL', 'Diff from GitHub / URL', 'GitHub / URL 差异') }}
        </NuxtLink>
        <NuxtLink :to="`${prefix}/team`" class="rounded-lg border border-neutral-200 px-4 py-3 font-medium hover:border-teal-500 dark:border-neutral-800">
          Team · API key · Webhook
        </NuxtLink>
        <NuxtLink :to="`${prefix}/admin`" class="rounded-lg border border-neutral-200 px-4 py-3 font-medium hover:border-teal-500 dark:border-neutral-800">
          {{ pick('Quản trị', 'Admin', '管理') }}
        </NuxtLink>
      </div>
    </section>

    <section>
      <h2 class="text-2xl font-semibold">{{ t('tools') }}</h2>
      <div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <NuxtLink
          v-for="tool in TOOL_PAGES" :key="tool.slug"
          :to="`${prefix}/tools/${tool.slug}`"
          class="rounded-lg border border-neutral-200 p-4 hover:border-teal-500 dark:border-neutral-800"
        >
          <h3 class="font-semibold">{{ locale === 'vi' ? tool.titleVi : tool.titleEn }}</h3>
          <p class="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
            {{ locale === 'vi' ? tool.introVi : tool.introEn }}
          </p>
        </NuxtLink>
      </div>
    </section>

  </div>
</template>
