<script setup lang="ts">
// PWA share target landing (#74). The service worker intercepts the
// share POST, stashes the payload in Cache Storage, and redirects here.
// We read + delete the stash, then preload one side of the diff tool.
// Needs HTTPS + an installed PWA for the OS share sheet to offer
// DiffViet; opening this page directly just explains that.
import {
  SHARE_CACHE,
  SHARE_CACHE_KEY,
  isSharedPayload,
  parseShareFields,
  sharePayloadToSideContent,
} from '../../utils/share-target'
import type { SharedPayload } from '../../utils/share-target'

const { t, locale } = useLocale()
useSeoMeta({ title: () => `${t('sharedContent')} — DiffViet`, robots: 'noindex, nofollow' })
useHead({ htmlAttrs: { lang: locale.value } })

const status = ref<'loading' | 'loaded' | 'empty' | 'error'>('loading')
const sideContent = ref<{ name: string, content: string } | null>(null)
const payload = ref<SharedPayload | null>(null)

const pick = (vi: string, en: string, zh: string) =>
  locale.value === 'vi' ? vi : locale.value === 'zh' ? zh : en

onMounted(async () => {
  try {
    if (!('caches' in window)) {
      status.value = 'empty'
      return
    }
    const cache = await caches.open(SHARE_CACHE)
    const response = await cache.match(SHARE_CACHE_KEY)
    if (!response) {
      status.value = 'empty'
      return
    }
    const raw = await response.json() as unknown
    // One-shot stash: delete before rendering so shared content does not
    // linger in Cache Storage.
    await cache.delete(SHARE_CACHE_KEY)
    if (!isSharedPayload(raw)) {
      status.value = 'error'
      return
    }
    payload.value = parseShareFields(raw)
    sideContent.value = sharePayloadToSideContent(payload.value)
    status.value = sideContent.value ? 'loaded' : 'empty'
  } catch {
    status.value = 'error'
  }
})
</script>

<template>
  <div class="space-y-4">
    <h1 class="text-2xl font-bold">{{ t('sharedContent') }}</h1>
    <p v-if="status === 'loading'" class="text-neutral-600 dark:text-neutral-300">
      {{ pick('Đang nạp nội dung được chia sẻ…', 'Loading shared content…', '正在加载分享的内容…') }}
    </p>
    <template v-else-if="status === 'loaded' && sideContent">
      <p class="text-neutral-600 dark:text-neutral-300">
        {{ pick(
          `Đã nạp "${sideContent.name}" vào phía bản gốc. Dán hoặc mở bản còn lại để so sánh — nội dung chỉ nằm trên máy này.`,
          `Loaded "${sideContent.name}" into the original side. Paste or open the other version to compare — content stays on this device.`,
          `已将 "${sideContent.name}" 加载到原始版本一侧。粘贴或打开另一版本进行对比 — 内容仅保留在本机。`,
        ) }}
      </p>
      <DiffTool :initial-left="sideContent.content" :initial-left-name="sideContent.name" />
    </template>
    <p v-else class="max-w-3xl text-neutral-600 dark:text-neutral-300">
      {{ pick(
        'Chưa có nội dung nào được chia sẻ vào đây. Hãy cài DiffViet như PWA (HTTPS) rồi dùng nút Chia sẻ của ứng dụng khác và chọn DiffViet; nội dung sẽ tự nạp vào một phía của công cụ so sánh.',
        'Nothing has been shared here yet. Install DiffViet as a PWA (HTTPS), then use another app\'s Share button and pick DiffViet; the content loads into one side of the diff tool.',
        '尚无内容分享到此处。请将 DiffViet 安装为 PWA(HTTPS),然后使用其他应用的分享按钮选择 DiffViet;内容将加载到对比工具的一侧。',
      ) }}
    </p>
  </div>
</template>
