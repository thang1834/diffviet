<script setup lang="ts">
// 3-way merge page (phase 4, feature 58): base / ours / theirs, per-
// conflict choice, export. Runs entirely in the browser via the merge3
// adapter (diff-core merge3 when it ships, local fallback until then).
import { hasCoreMerge3, runMerge3, runResolveMerge } from '../utils/merge3'
import type { Merge3Result, MergeChoice } from '../utils/merge3'

const { locale, prefix } = useLocale()

useSeoMeta({
  title: () => locale.value === 'vi' ? 'Merge 3 chiều (base/ours/theirs) — DiffViet' : '3-way merge (base/ours/theirs) — DiffViet',
  description: () => locale.value === 'vi'
    ? 'Gộp ba bản văn bản/code ngay trong trình duyệt: chọn từng xung đột theo ours/theirs/base rồi tải kết quả.'
    : 'Merge three versions of text/code in your browser: resolve each conflict as ours/theirs/base and download the result.',
})
useHead({ htmlAttrs: { lang: locale.value } })

const L = computed(() => locale.value === 'vi' ? {
  title: 'Merge 3 chiều',
  intro: 'Dán bản gốc chung (base) và hai bản đã sửa (ours/theirs). Phần chỉ một phía sửa được gộp tự động; phần cả hai cùng sửa khác nhau thành xung đột để bạn chọn từng khối. Mọi thứ chạy trên trình duyệt, không gửi lên máy chủ.',
  base: 'Base (bản gốc chung)', ours: 'Ours (bản của mình)', theirs: 'Theirs (bản của họ)',
  sample: 'Ví dụ mẫu', clear: 'Xoá hết', run: 'Chạy merge',
  engineCore: 'Engine: merge3 từ @diffviet/diff-core.',
  engineFallback: 'Engine: bản merge3 tích hợp trong web (diff-core chưa xuất merge3; khi có sẽ tự dùng).',
  conflicts: 'xung đột', noConflicts: 'Không có xung đột — hai phía gộp sạch.',
  unresolved: 'chưa chọn (giữ dấu <<<<<<< trong kết quả)',
  chooseOurs: 'Lấy ours', chooseTheirs: 'Lấy theirs', chooseBase: 'Giữ base',
  result: 'Kết quả merge', copy: 'Copy kết quả', copied: 'Đã copy.', download: 'Tải kết quả (.txt)',
  githubLink: 'Lấy nội dung từ GitHub / URL công khai',
  emptySide: '(trống)',
} : {
  title: '3-way merge',
  intro: 'Paste the common ancestor (base) and two edited versions (ours/theirs). Changes made by only one side merge automatically; overlapping different changes become conflicts you resolve block by block. Everything runs in your browser.',
  base: 'Base (common ancestor)', ours: 'Ours', theirs: 'Theirs',
  sample: 'Load sample', clear: 'Clear all', run: 'Run merge',
  engineCore: 'Engine: merge3 from @diffviet/diff-core.',
  engineFallback: 'Engine: built-in web merge3 (diff-core does not export merge3 yet; it will be used automatically once it does).',
  conflicts: 'conflicts', noConflicts: 'No conflicts — both sides merged cleanly.',
  unresolved: 'unresolved (<<<<<<< markers kept in the result)',
  chooseOurs: 'Take ours', chooseTheirs: 'Take theirs', chooseBase: 'Keep base',
  result: 'Merge result', copy: 'Copy result', copied: 'Copied.', download: 'Download result (.txt)',
  githubLink: 'Fetch content from GitHub / a public URL',
  emptySide: '(empty)',
})

const base = ref('')
const ours = ref('')
const theirs = ref('')
const result = ref<Merge3Result | null>(null)
const choices = reactive<Record<string, MergeChoice>>({})
const notice = ref('')

const resolvedText = computed(() => result.value ? runResolveMerge(result.value, choices) : '')
const unresolvedCount = computed(() =>
  result.value ? result.value.conflicts.filter(conflict => !choices[conflict.id]).length : 0)

function run() {
  notice.value = ''
  for (const key of Object.keys(choices)) delete choices[key]
  result.value = runMerge3(base.value, ours.value, theirs.value)
}

function loadSample() {
  base.value = 'Báo cáo tháng 11\nDoanh thu 120 triệu.\nChi phí 45 triệu.\nKết luận: ổn định.'
  ours.value = 'Báo cáo tháng 12\nDoanh thu 138 triệu.\nChi phí 45 triệu.\nKết luận: tăng trưởng.'
  theirs.value = 'Báo cáo tháng 11\nDoanh thu 125 triệu.\nChi phí 40 triệu.\nKết luận: ổn định.\nGhi chú: đã rà soát.'
  run()
}

function clearAll() {
  base.value = ''
  ours.value = ''
  theirs.value = ''
  result.value = null
  for (const key of Object.keys(choices)) delete choices[key]
}

async function copyResult() {
  await navigator.clipboard.writeText(resolvedText.value).catch(() => {})
  notice.value = L.value.copied
}

function downloadResult() {
  const blob = new Blob([resolvedText.value], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'merged.txt'
  link.click()
  URL.revokeObjectURL(url)
}

const paneCls = 'mt-1 w-full rounded-md border border-neutral-300 bg-transparent p-2 font-mono text-sm dark:border-neutral-700'
</script>

<template>
  <section class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold">{{ L.title }}</h1>
      <p class="mt-1 max-w-3xl text-sm text-neutral-600 dark:text-neutral-300">{{ L.intro }}</p>
      <p class="mt-2 flex flex-wrap gap-3 text-sm">
        <NuxtLink :to="`${prefix}/tools/github-diff`" class="underline">{{ L.githubLink }}</NuxtLink>
        <NuxtLink :to="`${prefix}/team`" class="underline">Team</NuxtLink>
      </p>
      <p class="mt-1 text-xs text-neutral-500">{{ hasCoreMerge3 ? L.engineCore : L.engineFallback }}</p>
    </div>

    <div class="grid gap-4 lg:grid-cols-3">
      <label class="text-sm font-medium">{{ L.base }}
        <textarea v-model="base" rows="12" spellcheck="false" :class="paneCls" />
      </label>
      <label class="text-sm font-medium">{{ L.ours }}
        <textarea v-model="ours" rows="12" spellcheck="false" :class="paneCls" />
      </label>
      <label class="text-sm font-medium">{{ L.theirs }}
        <textarea v-model="theirs" rows="12" spellcheck="false" :class="paneCls" />
      </label>
    </div>

    <div class="flex flex-wrap gap-2">
      <UButton @click="run">{{ L.run }}</UButton>
      <UButton variant="soft" @click="loadSample">{{ L.sample }}</UButton>
      <UButton variant="soft" @click="clearAll">{{ L.clear }}</UButton>
    </div>

    <template v-if="result">
      <p role="status" class="text-sm font-medium">
        {{ result.conflicts.length }} {{ L.conflicts }}
        <template v-if="result.conflicts.length === 0">— {{ L.noConflicts }}</template>
        <template v-else-if="unresolvedCount">· {{ unresolvedCount }} {{ L.unresolved }}</template>
      </p>

      <div v-for="(conflict, index) in result.conflicts" :key="conflict.id" class="space-y-3 rounded-lg border border-amber-300 p-4 dark:border-amber-800">
        <h2 class="font-semibold">{{ L.conflicts }} #{{ index + 1 }}</h2>
        <div class="grid gap-3 lg:grid-cols-3">
          <div>
            <h3 class="text-sm font-medium">{{ L.base }}</h3>
            <pre class="mt-1 overflow-x-auto rounded-md bg-neutral-100 p-2 font-mono text-sm dark:bg-neutral-900">{{ conflict.base || L.emptySide }}</pre>
          </div>
          <div>
            <h3 class="text-sm font-medium">{{ L.ours }}</h3>
            <pre class="mt-1 overflow-x-auto rounded-md bg-teal-50 p-2 font-mono text-sm dark:bg-teal-950">{{ conflict.ours || L.emptySide }}</pre>
          </div>
          <div>
            <h3 class="text-sm font-medium">{{ L.theirs }}</h3>
            <pre class="mt-1 overflow-x-auto rounded-md bg-sky-50 p-2 font-mono text-sm dark:bg-sky-950">{{ conflict.theirs || L.emptySide }}</pre>
          </div>
        </div>
        <div class="flex flex-wrap gap-2" role="radiogroup" :aria-label="`${L.conflicts} #${index + 1}`">
          <UButton size="sm" :variant="choices[conflict.id] === 'ours' ? 'solid' : 'soft'" @click="choices[conflict.id] = 'ours'">
            {{ L.chooseOurs }}
          </UButton>
          <UButton size="sm" :variant="choices[conflict.id] === 'theirs' ? 'solid' : 'soft'" @click="choices[conflict.id] = 'theirs'">
            {{ L.chooseTheirs }}
          </UButton>
          <UButton size="sm" :variant="choices[conflict.id] === 'base' ? 'solid' : 'soft'" @click="choices[conflict.id] = 'base'">
            {{ L.chooseBase }}
          </UButton>
        </div>
      </div>

      <div class="space-y-2">
        <h2 class="font-semibold">{{ L.result }}</h2>
        <textarea :value="resolvedText" readonly rows="14" spellcheck="false" :class="paneCls" :aria-label="L.result" />
        <div class="flex flex-wrap items-center gap-2">
          <UButton size="sm" variant="soft" @click="copyResult">{{ L.copy }}</UButton>
          <UButton size="sm" variant="soft" @click="downloadResult">{{ L.download }}</UButton>
          <span v-if="notice" role="status" class="text-sm">{{ notice }}</span>
        </div>
      </div>
    </template>
  </section>
</template>
