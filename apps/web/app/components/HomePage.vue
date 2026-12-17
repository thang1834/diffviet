<script setup lang="ts">
import { TOOL_PAGES } from '../utils/tools'

const { locale, prefix, t } = useLocale()
// Main home strings in all three locales (#73); tool cards fall back to
// English copy under /zh until tools.ts gains zh fields.
const pick = (vi: string, en: string, zh: string) =>
  locale.value === 'vi' ? vi : locale.value === 'zh' ? zh : en
useSeoMeta({
  title: () => pick(
    'DiffViet — So sánh diff 100% tại trình duyệt',
    'DiffViet — Diff 100% in your browser',
    'DiffViet — 100% 在浏览器中对比差异',
  ),
  description: () => pick(
    'So sánh text, code, JSON, Excel, PDF, Word, ảnh, thư mục ngay trong trình duyệt. Không tài khoản, nội dung không rời khỏi máy.',
    'Compare text, code, JSON, Excel, PDF, Word, images and folders right in your browser. No account, content never leaves your device.',
    '直接在浏览器中对比文本、代码、JSON、Excel、PDF、Word、图片和文件夹。无需账户,内容不会离开您的设备。',
  ),
})
useHead({ htmlAttrs: { lang: locale.value } })
</script>

<template>
  <div class="space-y-8">
    <section>
      <h1 class="text-3xl font-bold sm:text-4xl">
        {{ pick('So sánh khác biệt, ngay trên máy của bạn', 'Compare differences, right on your device', '在您的设备上直接对比差异') }}
      </h1>
      <p class="mt-3 max-w-3xl text-lg text-neutral-600 dark:text-neutral-300">
        {{ pick(
          'Dán hoặc kéo-thả hai bản text/code để thấy dòng thêm, xoá, sửa theo dòng, từ hoặc ký tự. Không cần tài khoản, không giới hạn lượt cho tính năng cốt lõi, và nội dung không bao giờ rời khỏi trình duyệt.',
          'Paste or drop two versions of text or code to see added, removed and changed lines by line, word or character. No account, no metering of core features, and your content never leaves the browser.',
          '粘贴或拖放两个版本的文本/代码,按行、词或字符查看新增、删除和修改。无需账户,核心功能不限次数,内容永不离开浏览器。',
        ) }}
      </p>
    </section>

    <DiffTool />

    <section class="space-y-4">
      <h2 class="text-2xl font-semibold">
        {{ pick('So sánh theo định dạng: JSON, Excel, PDF, Word, ảnh, thư mục', 'Compare by format: JSON, Excel, PDF, Word, images, folders', '按格式对比:JSON、Excel、PDF、Word、图片、文件夹') }}
      </h2>
      <p class="max-w-3xl text-neutral-600 dark:text-neutral-300">
        {{ pick(
          'Kéo-thả file vào đây, DiffViet tự nhận diện định dạng và mở đúng chế độ so sánh. Mọi parser chạy trên máy của bạn, file nặng được xử lý trong Web Worker.',
          'Drop a file here and DiffViet detects the format and opens the right comparison mode. Every parser runs on your device; heavy files use a Web Worker.',
          '将文件拖放到此处,DiffViet 会自动识别格式并打开正确的对比模式。所有解析器都在您的设备上运行,大文件在 Web Worker 中处理。',
        ) }}
      </p>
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

    <section class="max-w-3xl space-y-2">
      <h2 class="text-2xl font-semibold">{{ pick('Vì sao DiffViet?', 'Why DiffViet?', '为什么选择 DiffViet?') }}</h2>
      <ul class="list-disc space-y-1 pl-5 text-neutral-700 dark:text-neutral-200">
        <li>{{ pick('Riêng tư kiểm chứng được: diff chạy trong Web Worker trên máy bạn, không analytics chứa nội dung.', 'Verifiable privacy: diffing runs in a Web Worker on your machine, with no content analytics.', '可验证的隐私:差异计算在您机器上的 Web Worker 中运行,不收集内容分析。') }}</li>
        <li>{{ pick('Việt hoá thật: bỏ qua dấu tiếng Việt, chuẩn hoá Unicode NFC/NFD, đọc file Windows-1258.', 'Real Vietnamese support: diacritic-insensitive comparison, NFC/NFD normalization, Windows-1258 files.', '真正的越南语支持:忽略声调符号对比、NFC/NFD 规范化、Windows-1258 文件。') }}</li>
        <li>{{ pick('Merge từng khối, xuất unified patch/HTML, lịch sử và profile lưu cục bộ, dùng offline như PWA.', 'Per-block merge, unified patch/HTML export, local history and profiles, offline PWA.', '逐块合并、导出统一补丁/HTML、本地历史与设置、离线 PWA。') }}</li>
      </ul>
    </section>
  </div>
</template>
