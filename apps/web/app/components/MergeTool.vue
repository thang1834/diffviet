<script setup lang="ts">
// 3-way merge page (phase 4, feature 58): base / ours / theirs, per-
// conflict choice, export. Runs entirely in the browser via the merge3
// adapter (diff-core merge3 when it ships, local fallback until then).
import { runMerge3, runResolveMerge } from '../utils/merge3'
import type { Merge3Result, MergeChoice } from '../utils/merge3'
import { highlightConflict } from '../utils/conflict-highlight'
import type { ConflictLineKind } from '../utils/conflict-highlight'

const { locale, prefix } = useLocale()

const seoTitle = computed(() => locale.value === 'vi' ? 'Merge 3 chiều (base/ours/theirs) — DiffViet' : '3-way merge (base/ours/theirs) — DiffViet')
const seoDescription = computed(() => locale.value === 'vi'
    ? 'Gộp ba bản văn bản/code ngay trong trình duyệt: chọn từng xung đột theo ours/theirs/base rồi tải kết quả.'
    : 'Merge three versions of text/code in your browser: resolve each conflict as ours/theirs/base and download the result.')
useSeoMeta({
  title: seoTitle,
  description: seoDescription,
  ogTitle: seoTitle,
  ogDescription: seoDescription,
  twitterTitle: seoTitle,
  twitterDescription: seoDescription,
})
useHead({ htmlAttrs: { lang: locale.value } })

const L = computed(() => locale.value === 'vi' ? {
  title: 'Merge 3 chiều',
  intro: 'Dán bản gốc chung (base) và hai bản đã sửa (ours/theirs). Phần chỉ một phía sửa được gộp tự động; phần cả hai cùng sửa khác nhau thành xung đột để bạn chọn từng khối.',
  base: 'Base (bản gốc chung)', ours: 'Ours (bản của mình)', theirs: 'Theirs (bản của họ)',
  sample: 'Ví dụ mẫu', clear: 'Xoá hết', run: 'Chạy merge',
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

// Conflict columns with per-line/per-word highlighting against base.
const conflictViews = computed(() => (result.value?.conflicts ?? []).map((conflict) => {
  const highlight = highlightConflict(conflict.base, conflict.ours, conflict.theirs)
  return {
    conflict,
    columns: [
      { key: 'base' as const, label: L.value.base, text: conflict.base, lines: highlight.base, boxClass: 'bg-neutral-100 dark:bg-neutral-900' },
      { key: 'ours' as const, label: L.value.ours, text: conflict.ours, lines: highlight.ours, boxClass: 'bg-teal-50 dark:bg-teal-950' },
      { key: 'theirs' as const, label: L.value.theirs, text: conflict.theirs, lines: highlight.theirs, boxClass: 'bg-sky-50 dark:bg-sky-950' },
    ],
  }
}))

function conflictLineClass(kind: ConflictLineKind): string {
  switch (kind) {
    case 'change': return 'diff-row-change-right'
    case 'add': return 'diff-row-add'
    case 'remove': return 'diff-row-remove line-through'
    case 'equal': return ''
  }
}

function conflictLineSign(kind: ConflictLineKind): string {
  switch (kind) {
    case 'change': return '~'
    case 'add': return '+'
    case 'remove': return '−'
    case 'equal': return ' '
  }
}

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

async function onPick(side: 'base' | 'ours' | 'theirs', event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const text = await file.text()
  if (side === 'base') base.value = text
  else if (side === 'ours') ours.value = text
  else theirs.value = text
  ;(event.target as HTMLInputElement).value = ''
}

const { copiedKey, onLinePointerDown, onLineClick } = useLineCopy()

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
    </div>

    <div class="grid gap-4 lg:grid-cols-3">
      <EditorPane v-model="base" :label="L.base" :vi="locale === 'vi'" accept="" @pick="onPick('base', $event)" />
      <EditorPane v-model="ours" :label="L.ours" :vi="locale === 'vi'" accept="" @pick="onPick('ours', $event)" />
      <EditorPane v-model="theirs" :label="L.theirs" :vi="locale === 'vi'" accept="" @pick="onPick('theirs', $event)" />
    </div>

    <div class="flex flex-wrap gap-2">
      <IconBtn icon="merge" primary :label="L.run" :text="L.run" @click="run" />
      <IconBtn icon="sample" :label="L.sample" @click="loadSample" />
      <IconBtn icon="trash" danger :label="L.clear" @click="clearAll" />
    </div>

    <template v-if="result">
      <p role="status" class="text-sm font-medium">
        {{ result.conflicts.length }} {{ L.conflicts }}
        <template v-if="result.conflicts.length === 0">— {{ L.noConflicts }}</template>
        <template v-else-if="unresolvedCount">· {{ unresolvedCount }} {{ L.unresolved }}</template>
      </p>

      <div v-for="({ conflict, columns }, index) in conflictViews" :key="conflict.id" class="space-y-3 rounded-lg border border-amber-300 p-4 dark:border-amber-800">
        <h2 class="font-semibold">{{ L.conflicts }} #{{ index + 1 }} <span v-if="copiedKey.startsWith(`conflict-${index}-`)" role="status" class="ml-2 rounded bg-teal-600 px-1.5 py-0.5 text-xs font-normal text-white">{{ locale === 'vi' ? 'Đã copy.' : 'Copied.' }}</span></h2>
        <div class="grid gap-3 lg:grid-cols-3">
          <div v-for="column in columns" :key="column.key">
            <h3 class="text-sm font-medium">{{ column.label }}</h3>
            <pre
              class="diff-line-copyable mt-1 overflow-x-auto rounded-md p-1 font-mono text-sm" :class="column.boxClass"
              :title="locale === 'vi' ? 'Click để copy' : 'Click to copy'"
              @pointerdown="onLinePointerDown" @click="onLineClick($event, `conflict-${index}-${column.key}`, column.text)"
            ><template v-if="column.lines.length"><div
                v-for="(line, lineIndex) in column.lines" :key="lineIndex"
                class="min-h-[1.25rem] w-max min-w-full rounded-sm px-1 whitespace-pre" :class="conflictLineClass(line.kind)"
              ><span class="inline-block w-4 select-none" aria-hidden="true">{{ conflictLineSign(line.kind) }}</span><span
                  v-for="(segment, segmentIndex) in line.segments" :key="segmentIndex"
                  :class="segment.changed ? (column.key === 'base' || line.kind === 'remove' ? 'diff-seg-changed-remove' : 'diff-seg-changed-add') : ''"
                >{{ segment.text }}</span></div></template><div v-else class="px-1">{{ L.emptySide }}</div></pre>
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

      <div class="space-y-2 rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
        <EditorPane :model-value="resolvedText" :label="L.result" sublabel="merged.txt" :rows="14" readonly copy-all-on-click :vi="locale === 'vi'">
          <template #actions>
            <IconBtn icon="copy" :label="L.copy" @click="copyResult" />
            <DownloadMenu align="right" :label="locale === 'vi' ? 'Tải xuống' : 'Download'" :options="[{ id: 'txt', label: L.download, detail: 'merged.txt', icon: 'file-text' }]" @select="downloadResult" />
          </template>
        </EditorPane>
        <p v-if="notice" role="status" class="text-sm">{{ notice }}</p>
      </div>
    </template>
  </section>
</template>
