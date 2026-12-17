<script setup lang="ts">
import { TOOL_PAGES } from '../utils/tools'

const { locale, prefix, t } = useLocale()
useSeoMeta({
  title: () => locale.value === 'vi'
    ? 'DiffViet — So sánh diff 100% tại trình duyệt'
    : 'DiffViet — Diff 100% in your browser',
  description: () => locale.value === 'vi'
    ? 'So sánh text, code, JSON, Excel, PDF, Word, ảnh, thư mục ngay trong trình duyệt. Không tài khoản, nội dung không rời khỏi máy.'
    : 'Compare text, code, JSON, Excel, PDF, Word, images and folders right in your browser. No account, content never leaves your device.',
})
useHead({ htmlAttrs: { lang: locale.value } })
</script>

<template>
  <div class="space-y-8">
    <section>
      <h1 class="text-3xl font-bold sm:text-4xl">
        {{ locale === 'vi' ? 'So sánh khác biệt, ngay trên máy của bạn' : 'Compare differences, right on your device' }}
      </h1>
      <p class="mt-3 max-w-3xl text-lg text-neutral-600 dark:text-neutral-300">
        {{ locale === 'vi'
          ? 'Dán hoặc kéo-thả hai bản text/code để thấy dòng thêm, xoá, sửa theo dòng, từ hoặc ký tự. Không cần tài khoản, không giới hạn lượt cho tính năng cốt lõi, và nội dung không bao giờ rời khỏi trình duyệt.'
          : 'Paste or drop two versions of text or code to see added, removed and changed lines by line, word or character. No account, no metering of core features, and your content never leaves the browser.' }}
      </p>
    </section>

    <DiffTool />

    <section class="space-y-4">
      <h2 class="text-2xl font-semibold">
        {{ locale === 'vi' ? 'So sánh theo định dạng: JSON, Excel, PDF, Word, ảnh, thư mục' : 'Compare by format: JSON, Excel, PDF, Word, images, folders' }}
      </h2>
      <p class="max-w-3xl text-neutral-600 dark:text-neutral-300">
        {{ locale === 'vi'
          ? 'Kéo-thả file vào đây, DiffViet tự nhận diện định dạng và mở đúng chế độ so sánh. Mọi parser chạy trên máy của bạn, file nặng được xử lý trong Web Worker.'
          : 'Drop a file here and DiffViet detects the format and opens the right comparison mode. Every parser runs on your device; heavy files use a Web Worker.' }}
      </p>
      <FormatTool />
    </section>

    <section class="space-y-3">
      <h2 class="text-2xl font-semibold">{{ locale === 'vi' ? 'Merge 3 chiều, GitHub/URL và team' : '3-way merge, GitHub/URL and teams' }}</h2>
      <div class="flex flex-wrap gap-3 text-sm">
        <NuxtLink :to="`${prefix}/merge`" class="rounded-lg border border-neutral-200 px-4 py-3 font-medium hover:border-teal-500 dark:border-neutral-800">
          {{ locale === 'vi' ? 'Merge base/ours/theirs' : 'Merge base/ours/theirs' }}
        </NuxtLink>
        <NuxtLink :to="`${prefix}/tools/github-diff`" class="rounded-lg border border-neutral-200 px-4 py-3 font-medium hover:border-teal-500 dark:border-neutral-800">
          {{ locale === 'vi' ? 'Diff từ GitHub / URL' : 'Diff from GitHub / URL' }}
        </NuxtLink>
        <NuxtLink :to="`${prefix}/team`" class="rounded-lg border border-neutral-200 px-4 py-3 font-medium hover:border-teal-500 dark:border-neutral-800">
          Team · API key · Webhook
        </NuxtLink>
        <NuxtLink :to="`${prefix}/admin`" class="rounded-lg border border-neutral-200 px-4 py-3 font-medium hover:border-teal-500 dark:border-neutral-800">
          {{ locale === 'vi' ? 'Quản trị' : 'Admin' }}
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

    <section class="max-w-3xl space-y-2">
      <h2 class="text-2xl font-semibold">{{ locale === 'vi' ? 'Vì sao DiffViet?' : 'Why DiffViet?' }}</h2>
      <ul class="list-disc space-y-1 pl-5 text-neutral-700 dark:text-neutral-200">
        <li>{{ locale === 'vi' ? 'Riêng tư kiểm chứng được: diff chạy trong Web Worker trên máy bạn, không analytics chứa nội dung.' : 'Verifiable privacy: diffing runs in a Web Worker on your machine, with no content analytics.' }}</li>
        <li>{{ locale === 'vi' ? 'Việt hoá thật: bỏ qua dấu tiếng Việt, chuẩn hoá Unicode NFC/NFD, đọc file Windows-1258.' : 'Real Vietnamese support: diacritic-insensitive comparison, NFC/NFD normalization, Windows-1258 files.' }}</li>
        <li>{{ locale === 'vi' ? 'Merge từng khối, xuất unified patch/HTML, lịch sử và profile lưu cục bộ, dùng offline như PWA.' : 'Per-block merge, unified patch/HTML export, local history and profiles, offline PWA.' }}</li>
      </ul>
    </section>
  </div>
</template>
