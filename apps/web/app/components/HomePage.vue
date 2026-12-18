<script setup lang="ts">
const { locale } = useLocale()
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



  </div>
</template>
