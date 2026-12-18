<script setup lang="ts">
// Document compare frame (Walter 18/12): rich text / plain text /
// redline / page image / OCR / file details, two synced page columns
// and a change-card panel — same interaction language as the image
// frame. Own Vietnamese design; parsers/renderers reused from
// format-core, OCR from the image frame util.
import {
  buildDocumentDiff, isHeadingLine, redlineTokens,
  type DocGranularity, type DocSideData,
} from '../utils/document-diff'
import { diffOcrText, runOcr, type OcrResult } from '../utils/image-ocr'
import { formatFileSize } from '../utils/image-details'

const props = defineProps<{ left: DocSideData, right: DocSideData, vi: boolean }>()
const vi = computed(() => props.vi)

type DocMode = 'rich' | 'plain' | 'redline' | 'image' | 'ocr' | 'details'
const docMode = ref<DocMode>('rich')
const tabs = [
  { id: 'rich', vi: 'Văn bản giàu định dạng', en: 'Rich text', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/>' },
  { id: 'plain', vi: 'Văn bản thường', en: 'Plain text', icon: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h10"/>' },
  { id: 'redline', vi: 'Redline', en: 'Redline', icon: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>' },
  { id: 'image', vi: 'Hình ảnh trang', en: 'Page image', icon: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>' },
  { id: 'ocr', vi: 'OCR', en: 'OCR', icon: '<path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M12 4v16"/><path d="M9 20h6"/>' },
  { id: 'details', vi: 'Chi tiết file', en: 'File details', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><path d="M12 8h.01"/>' },
] as const

const granularity = ref<DocGranularity>('smart')
const ignoreWhitespace = ref(false)
const ignoreCase = ref(false)
const diff = computed(() => buildDocumentDiff(props.left.pages, props.right.pages, {
  granularity: granularity.value,
  ignoreWhitespace: ignoreWhitespace.value,
  ignoreCase: ignoreCase.value,
}))
const pageCount = computed(() => diff.value.pages.length)
const page = ref(1)
const zoom = ref(1)
const panelOpen = ref(true)
const selectedChange = ref(-1)
const currentPage = computed(() => diff.value.pages[page.value - 1] ?? diff.value.pages[0])
const pageLabel = computed(() => currentPage.value?.label ?? '')

watch(() => [props.left, props.right], () => {
  page.value = 1
  selectedChange.value = -1
  ocrState.value = 'idle'
  ocrKey.value = ''
})
watch([granularity, ignoreWhitespace, ignoreCase], () => { selectedChange.value = -1 })

function setPage(next: number) {
  page.value = Math.min(pageCount.value, Math.max(1, next))
}
function onPageInput(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) setPage(value)
}

// --- synced column scroll -------------------------------------------------
const leftScroll = ref<HTMLElement | null>(null)
const rightScroll = ref<HTMLElement | null>(null)
let syncing = false
function syncScroll(from: 'left' | 'right') {
  if (syncing) return
  const source = from === 'left' ? leftScroll.value : rightScroll.value
  const target = from === 'left' ? rightScroll.value : leftScroll.value
  if (!source || !target) return
  syncing = true
  target.scrollTop = source.scrollTop
  target.scrollLeft = source.scrollLeft
  requestAnimationFrame(() => { syncing = false })
}

// --- change cards -----------------------------------------------------------
function focusChange(index: number) {
  const change = diff.value.changes[index]
  if (!change) return
  selectedChange.value = index
  page.value = change.page
  if (docMode.value === 'details' || docMode.value === 'ocr') docMode.value = 'rich'
  nextTick(() => {
    document.querySelector(`[data-doc-row="${change.rowIndex}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    document.querySelector(`[data-doc-card="${index}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
}
function stepChange(delta: number) {
  const total = diff.value.changes.length
  if (!total) return
  const next = selectedChange.value < 0
    ? (delta > 0 ? 0 : total - 1)
    : (selectedChange.value + delta + total) % total
  focusChange(next)
}
function onArrowKeydown(event: KeyboardEvent) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  if (!diff.value.changes.length) return
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, select, [contenteditable]')) return
  event.preventDefault()
  stepChange(event.key === 'ArrowDown' ? 1 : -1)
}
onMounted(() => window.addEventListener('keydown', onArrowKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onArrowKeydown))

const changeBadge = (type: string) => type === 'added'
  ? { vi: 'Thêm', en: 'Added', cls: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200' }
  : type === 'removed'
    ? { vi: 'Xoá', en: 'Removed', cls: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200' }
    : { vi: 'Thay', en: 'Replaced', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200' }

// --- page image (PDF vector primitives re-rendered) ------------------------
const canvasLeft = ref<HTMLCanvasElement | null>(null)
const canvasRight = ref<HTMLCanvasElement | null>(null)
const hasPdfImage = computed(() => Boolean(props.left.pdf && props.right.pdf))
async function renderPageImages() {
  if (docMode.value !== 'image' || !hasPdfImage.value) return
  const pdf = await import('@diffviet/format-core/pdf')
  await nextTick()
  const draw = (canvas: HTMLCanvasElement | null, side: DocSideData) => {
    if (!canvas || !side.pdf) return
    const dims = side.pdf.pageDims[page.value - 1] ?? { width: 595, height: 842 }
    const width = Math.round(620 * zoom.value)
    canvas.width = width
    canvas.height = Math.round(width * dims.height / dims.width)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    pdf.drawPdfPrimitives(ctx as any, side.pdf.primitives.filter((p: any) => p.page === page.value), {
      pageWidth: dims.width, pageHeight: dims.height,
      width: canvas.width, height: canvas.height, background: '#ffffff',
    })
  }
  draw(canvasLeft.value, props.left)
  draw(canvasRight.value, props.right)
}
watch([docMode, page, zoom, () => props.left, () => props.right], renderPageImages)

// --- OCR (rendered PDF page, on-device; DOCX/PPTX already carry text) -----
const ocrState = ref<'idle' | 'running' | 'done' | 'error'>('idle')
const ocrStatus = ref('')
const ocrError = ref('')
const ocrLeft = ref<OcrResult | null>(null)
const ocrRight = ref<OcrResult | null>(null)
const ocrKey = ref('')
const ocrTextDiff = computed(() => {
  const leftText = ocrLeft.value?.text ?? props.left.pages[page.value - 1]?.lines.map(l => l.text).join('\n') ?? ''
  const rightText = ocrRight.value?.text ?? props.right.pages[page.value - 1]?.lines.map(l => l.text).join('\n') ?? ''
  return diffOcrText(leftText, rightText)
})
async function pagePngBytes(side: DocSideData): Promise<Uint8Array> {
  const pdf = await import('@diffviet/format-core/pdf')
  const dims = side.pdf!.pageDims[page.value - 1] ?? { width: 595, height: 842 }
  const canvas = document.createElement('canvas')
  canvas.width = 1240
  canvas.height = Math.round(1240 * dims.height / dims.width)
  const ctx = canvas.getContext('2d')!
  pdf.drawPdfPrimitives(ctx as any, side.pdf!.primitives.filter((p: any) => p.page === page.value), {
    pageWidth: dims.width, pageHeight: dims.height,
    width: canvas.width, height: canvas.height, background: '#ffffff',
  })
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Không render được trang PDF để OCR.')
  return new Uint8Array(await blob.arrayBuffer())
}
async function ensureOcr() {
  if (!hasPdfImage.value) return
  const key = `${props.left.name}:${props.left.sizeBytes}|${props.right.name}:${props.right.sizeBytes}|p${page.value}`
  if (ocrState.value === 'running' || (ocrState.value === 'done' && ocrKey.value === key)) return
  ocrState.value = 'running'
  ocrError.value = ''
  ocrStatus.value = vi.value ? 'Đang chuẩn bị OCR tại máy…' : 'Preparing on-device OCR…'
  try {
    const statusText = (status: string) => {
      ocrStatus.value = status === 'loading-engine'
        ? (vi.value ? 'Đang tải engine OCR (Tesseract, tiếng Việt + Anh) — chỉ tải engine, trang xử lý tại máy…' : 'Downloading OCR engine (Tesseract, Vietnamese + English) — engine only, pages stay on this device…')
        : (vi.value ? 'Đang nhận diện chữ tại máy…' : 'Recognizing text on this device…')
    }
    ocrLeft.value = await runOcr(await pagePngBytes(props.left), statusText)
    ocrRight.value = await runOcr(await pagePngBytes(props.right), statusText)
    ocrKey.value = key
    ocrState.value = 'done'
  } catch (error: any) {
    ocrState.value = 'error'
    ocrError.value = error?.message ?? String(error)
  }
}
watch([docMode, page], () => { if (docMode.value === 'ocr') void ensureOcr() })

// --- file details -------------------------------------------------------------
function sideStats(side: DocSideData) {
  const lines = side.pages.flatMap(p => p.lines)
  const text = lines.map(l => l.text).join('\n')
  return {
    lines: lines.length,
    words: text.split(/\s+/).filter(Boolean).length,
    chars: text.length,
  }
}
const detailRows = computed(() => {
  const l = sideStats(props.left)
  const r = sideStats(props.right)
  const dims = (side: DocSideData) => side.pdf?.pageDims[0]
    ? `${Math.round(side.pdf.pageDims[0].width)}×${Math.round(side.pdf.pageDims[0].height)} pt`
    : '—'
  return [
    { label: vi.value ? 'Tên file' : 'File name', left: props.left.name, right: props.right.name },
    { label: vi.value ? 'Loại file' : 'File type', left: props.left.kind.toUpperCase(), right: props.right.kind.toUpperCase() },
    { label: vi.value ? 'Dung lượng' : 'Size', left: formatFileSize(props.left.sizeBytes), right: formatFileSize(props.right.sizeBytes) },
    { label: vi.value ? 'Số trang' : 'Pages', left: String(props.left.pages.length), right: String(props.right.pages.length) },
    { label: vi.value ? 'Kích thước trang' : 'Page size', left: dims(props.left), right: dims(props.right) },
    { label: vi.value ? 'Số dòng' : 'Lines', left: String(l.lines), right: String(r.lines) },
    { label: vi.value ? 'Số từ' : 'Words', left: String(l.words), right: String(r.words) },
    { label: vi.value ? 'Số ký tự' : 'Characters', left: String(l.chars), right: String(r.chars) },
    {
      label: vi.value ? 'Ảnh nhúng' : 'Embedded images',
      left: String(props.left.pdf?.embeddedImages ?? 0),
      right: String(props.right.pdf?.embeddedImages ?? 0),
    },
  ]
})

const textStyle = computed(() => ({ fontSize: `${Math.round(15 * zoom.value)}px` }))
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap gap-1 rounded-lg bg-neutral-100 p-1 text-sm dark:bg-neutral-900" role="tablist" :aria-label="vi ? 'Chế độ xem tài liệu' : 'Document view mode'">
      <button
        v-for="item in tabs" :key="item.id" type="button" role="tab" :aria-selected="docMode === item.id"
        class="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5"
        :class="docMode === item.id ? 'bg-white font-medium shadow-sm dark:bg-neutral-800' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'"
        @click="docMode = item.id"
      ><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="item.icon" />{{ vi ? item.vi : item.en }}</button>
    </div>

    <div class="flex flex-wrap items-center gap-2 text-sm">
      <div class="flex overflow-hidden rounded-md ring-1 ring-neutral-200 dark:ring-neutral-700" role="group" :aria-label="vi ? 'Độ chi tiết' : 'Granularity'">
        <button
          v-for="g in ([{ id: 'smart', vi: 'Thông minh', en: 'Smart' }, { id: 'word', vi: 'Từ', en: 'Word' }, { id: 'char', vi: 'Ký tự', en: 'Char' }] as const)"
          :key="g.id" type="button" class="px-2.5 py-1"
          :class="granularity === g.id ? 'bg-teal-600 font-medium text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'"
          @click="granularity = g.id"
        >{{ vi ? g.vi : g.en }}</button>
      </div>
      <label class="flex items-center gap-1.5"><input v-model="ignoreWhitespace" type="checkbox"> {{ vi ? 'Bỏ qua khoảng trắng' : 'Ignore whitespace' }}</label>
      <label class="flex items-center gap-1.5"><input v-model="ignoreCase" type="checkbox"> {{ vi ? 'Bỏ qua hoa/thường' : 'Ignore case' }}</label>
      <span class="ml-auto flex items-center gap-1">
        <button type="button" class="px-1 text-neutral-500 hover:text-teal-700" :aria-label="vi ? 'Thu nhỏ' : 'Zoom out'" @click="zoom = Math.max(0.5, +(zoom - 0.1).toFixed(2))">−</button>
        <input v-model.number="zoom" type="range" min="0.5" max="2" step="0.05" class="w-24" :aria-label="vi ? 'Thu phóng' : 'Zoom'">
        <button type="button" class="px-1 text-neutral-500 hover:text-teal-700" :aria-label="vi ? 'Phóng to' : 'Zoom in'" @click="zoom = Math.min(2, +(zoom + 0.1).toFixed(2))">+</button>
        <span class="w-12 text-center">{{ Math.round(zoom * 100) }}%</span>
      </span>
    </div>

    <div class="flex items-start gap-3">
      <div class="relative min-w-0 flex-1">
        <button
          v-if="!panelOpen" type="button"
          class="absolute right-2 top-2 z-10 rounded-full bg-white/80 p-1 text-neutral-500 shadow hover:text-teal-700 dark:bg-neutral-900/80 dark:hover:text-teal-300"
          :title="`${vi ? 'Danh sách thay đổi' : 'Change list'} (${diff.changes.length})`"
          :aria-label="`${vi ? 'Danh sách thay đổi' : 'Change list'} (${diff.changes.length})`"
          @click="panelOpen = true"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m11 17-5-5 5-5"/><path d="m18 17-5-5 5-5"/></svg>
        </button>

        <!-- Rich / plain: two synced page columns -->
        <div v-if="docMode === 'rich' || docMode === 'plain'" class="grid gap-3 md:grid-cols-2">
          <div v-for="side in (['left', 'right'] as const)" :key="side" class="min-w-0">
            <div class="mb-1 flex items-center gap-2 text-sm text-neutral-500">
              <span class="min-w-0 truncate font-medium text-neutral-700 dark:text-neutral-200" :title="side === 'left' ? left.name : right.name">{{ side === 'left' ? left.name : right.name }}</span>
              <span class="ml-auto flex shrink-0 items-center gap-1">
                {{ vi ? 'Trang' : 'Page' }}
                <input :value="page" type="number" min="1" :max="pageCount" class="w-14 rounded border border-neutral-300 bg-transparent px-1 py-0.5 text-center dark:border-neutral-700" :aria-label="vi ? 'Trang' : 'Page'" @change="onPageInput">
                / {{ pageCount }}
                <button type="button" class="px-1 hover:text-teal-700 disabled:opacity-30" :disabled="page <= 1" :aria-label="vi ? 'Trang trước' : 'Previous page'" @click="setPage(page - 1)">↑</button>
                <button type="button" class="px-1 hover:text-teal-700 disabled:opacity-30" :disabled="page >= pageCount" :aria-label="vi ? 'Trang sau' : 'Next page'" @click="setPage(page + 1)">↓</button>
              </span>
            </div>
            <div
              :ref="el => { if (side === 'left') leftScroll = el as HTMLElement; else rightScroll = el as HTMLElement }"
              class="h-[72vh] overflow-auto rounded-lg border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-950"
              @scroll="syncScroll(side)"
            >
              <div :style="textStyle" :class="docMode === 'plain' ? 'font-mono leading-6' : 'font-serif leading-7'">
                <p
                  v-for="(row, rowIndex) in currentPage?.rows ?? []" :key="rowIndex"
                  :data-doc-row="side === 'left' ? rowIndex : undefined"
                  class="min-h-[1.4em] whitespace-pre-wrap break-words rounded px-1"
                  :class="[
                    selectedChange >= 0 && diff.changes[selectedChange]?.page === page && diff.changes[selectedChange]?.rowIndex === rowIndex
                      ? 'outline outline-2 outline-orange-400' : '',
                    docMode === 'rich' && isHeadingLine(side === 'left' ? currentPage?.leftMeta[rowIndex] ?? null : currentPage?.rightMeta[rowIndex] ?? null, (side === 'left' ? row.leftText : row.rightText) ?? '')
                      ? 'mt-3 font-sans font-bold' : '',
                    (side === 'left' ? currentPage?.leftMeta[rowIndex]?.italic : currentPage?.rightMeta[rowIndex]?.italic) ? 'italic' : '',
                  ]"
                ><template v-if="(side === 'left' ? row.leftText : row.rightText) !== null"><span
                  v-for="(segment, si) in (side === 'left' ? row.leftSegments : row.rightSegments)" :key="si"
                  :class="segment.changed
                    ? (side === 'left'
                      ? 'rounded bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-100'
                      : 'rounded bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-100')
                    : ''"
                >{{ segment.text }}</span></template><span v-else class="select-none text-neutral-300 dark:text-neutral-700">∅</span></p>
                <p v-if="!(currentPage?.rows.length)" class="text-neutral-500">{{ vi ? 'Trang không có chữ.' : 'No text on this page.' }}</p>
              </div>
            </div>
          </div>
        </div>

        <!-- Redline: one column, struck/inserted inline -->
        <div v-else-if="docMode === 'redline'" class="mx-auto max-w-3xl">
          <div class="mb-1 flex items-center gap-2 text-sm text-neutral-500">
            <span class="font-medium text-neutral-700 dark:text-neutral-200">{{ pageLabel }}</span>
            <span class="ml-auto flex items-center gap-1">
              {{ vi ? 'Trang' : 'Page' }}
              <input :value="page" type="number" min="1" :max="pageCount" class="w-14 rounded border border-neutral-300 bg-transparent px-1 py-0.5 text-center dark:border-neutral-700" :aria-label="vi ? 'Trang' : 'Page'" @change="onPageInput">
              / {{ pageCount }}
              <button type="button" class="px-1 hover:text-teal-700 disabled:opacity-30" :disabled="page <= 1" :aria-label="vi ? 'Trang trước' : 'Previous page'" @click="setPage(page - 1)">↑</button>
              <button type="button" class="px-1 hover:text-teal-700 disabled:opacity-30" :disabled="page >= pageCount" :aria-label="vi ? 'Trang sau' : 'Next page'" @click="setPage(page + 1)">↓</button>
            </span>
          </div>
          <div class="h-[72vh] overflow-auto rounded-lg border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-950">
            <div :style="textStyle" class="font-serif leading-7">
              <p
                v-for="(row, rowIndex) in currentPage?.rows ?? []" :key="rowIndex"
                :data-doc-row="rowIndex"
                class="min-h-[1.4em] whitespace-pre-wrap break-words rounded px-1"
                :class="[
                  selectedChange >= 0 && diff.changes[selectedChange]?.page === page && diff.changes[selectedChange]?.rowIndex === rowIndex
                    ? 'outline outline-2 outline-orange-400' : '',
                  isHeadingLine(currentPage?.rightMeta[rowIndex] ?? currentPage?.leftMeta[rowIndex] ?? null, row.rightText ?? row.leftText ?? '')
                    ? 'mt-3 font-sans font-bold' : '',
                ]"
              ><span
                v-for="(token, ti) in redlineTokens(row)" :key="ti"
                :class="token.type === 'removed'
                  ? 'rounded bg-red-100 text-red-800 line-through dark:bg-red-950 dark:text-red-200'
                  : token.type === 'added'
                    ? 'rounded bg-green-100 text-green-800 underline dark:bg-green-950 dark:text-green-200'
                    : ''"
              >{{ token.text }}</span></p>
            </div>
          </div>
        </div>

        <!-- Page image: PDF primitives re-rendered per page -->
        <div v-else-if="docMode === 'image'" class="space-y-2">
          <div class="flex items-center gap-2 text-sm text-neutral-500">
            <span class="font-medium text-neutral-700 dark:text-neutral-200">{{ pageLabel }}</span>
            <span class="ml-auto flex items-center gap-1">
              {{ vi ? 'Trang' : 'Page' }}
              <input :value="page" type="number" min="1" :max="pageCount" class="w-14 rounded border border-neutral-300 bg-transparent px-1 py-0.5 text-center dark:border-neutral-700" :aria-label="vi ? 'Trang' : 'Page'" @change="onPageInput">
              / {{ pageCount }}
              <button type="button" class="px-1 hover:text-teal-700 disabled:opacity-30" :disabled="page <= 1" :aria-label="vi ? 'Trang trước' : 'Previous page'" @click="setPage(page - 1)">↑</button>
              <button type="button" class="px-1 hover:text-teal-700 disabled:opacity-30" :disabled="page >= pageCount" :aria-label="vi ? 'Trang sau' : 'Next page'" @click="setPage(page + 1)">↓</button>
            </span>
          </div>
          <div v-if="hasPdfImage" class="grid gap-3 md:grid-cols-2">
            <div class="overflow-auto rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900" style="max-height:72vh" @scroll="syncScroll('left')">
              <canvas ref="canvasLeft" class="mx-auto block" :aria-label="vi ? 'Trang PDF gốc' : 'Original PDF page'" />
            </div>
            <div class="overflow-auto rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900" style="max-height:72vh" @scroll="syncScroll('right')">
              <canvas ref="canvasRight" class="mx-auto block" :aria-label="vi ? 'Trang PDF mới' : 'Modified PDF page'" />
            </div>
          </div>
          <p v-else class="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            {{ vi ? 'Hình ảnh trang chỉ có với PDF (vẽ lại từ primitive đã parse). DOCX/PPTX xem ở Văn bản giàu định dạng hoặc Redline.' : 'Page image is available for PDF only (re-drawn from parsed primitives). Use Rich text or Redline for DOCX/PPTX.' }}
          </p>
          <p v-if="hasPdfImage" class="text-xs text-neutral-500">
            {{ vi ? 'Canvas vẽ lại từ primitive đã parse — không phải render PDF đầy đủ: font thay bằng sans-serif hệ thống, chưa có shading/trong suốt/Form XObject/object stream.' : 'Canvas is re-drawn from parsed primitives — not a full PDF renderer: system sans-serif fonts; no shadings/transparency/Form XObjects/object streams.' }}
          </p>
        </div>

        <!-- OCR -->
        <div v-else-if="docMode === 'ocr'" class="space-y-3">
          <p v-if="!hasPdfImage" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">
            {{ vi ? 'DOCX/PPTX đã có lớp chữ sẵn — dưới đây là diff chữ trích xuất của trang hiện tại, không cần OCR.' : 'DOCX/PPTX already carry a text layer — below is the extracted-text diff of the current page, no OCR needed.' }}
          </p>
          <p v-else-if="ocrState === 'running'" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ ocrStatus }}</p>
          <p v-else-if="ocrState === 'error'" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ vi ? 'OCR lỗi:' : 'OCR failed:' }} {{ ocrError }}</p>
          <p v-else-if="ocrState === 'done'" class="text-xs text-neutral-500">
            {{ vi ? 'OCR trang' : 'OCR page' }} {{ page }} · {{ ocrLeft?.engine === 'text-detector' ? 'TextDetector' : 'Tesseract (vie+eng)' }} · {{ vi ? 'xử lý tại máy, trang không gửi lên máy chủ.' : 'on-device, pages never uploaded.' }}
          </p>
          <div v-if="!hasPdfImage || ocrState === 'done'" class="grid gap-3 md:grid-cols-2">
            <div v-for="side in (['left', 'right'] as const)" :key="side" class="whitespace-pre-wrap rounded-lg border border-neutral-200 p-3 text-sm leading-6 dark:border-neutral-800"><span v-for="(token, i) in ocrTextDiff[side]" :key="i" :class="token.type === 'removed' ? 'rounded bg-red-100 text-red-800 line-through dark:bg-red-950 dark:text-red-200' : token.type === 'added' ? 'rounded bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200' : ''">{{ token.text }}</span><span v-if="!ocrTextDiff[side].length" class="text-neutral-500">{{ vi ? 'Không nhận diện được chữ.' : 'No text recognized.' }}</span></div>
          </div>
        </div>

        <!-- File details -->
        <div v-else class="grid gap-3 md:grid-cols-2">
          <div v-for="side in (['left', 'right'] as const)" :key="side" class="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
            <p class="mb-2 truncate font-medium" :title="side === 'left' ? left.name : right.name">{{ side === 'left' ? left.name : right.name }}</p>
            <dl class="text-sm">
              <div v-for="row in detailRows" :key="row.label" class="flex items-baseline justify-between gap-3 border-b border-neutral-100 py-1.5 last:border-0 dark:border-neutral-800" :class="row.left !== row.right ? 'rounded bg-amber-50 px-1 dark:bg-amber-950' : ''">
                <dt class="text-neutral-500">{{ row.label }}</dt>
                <dd class="min-w-0 truncate font-medium" :title="side === 'left' ? row.left : row.right">{{ side === 'left' ? row.left : row.right }}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      <aside v-if="panelOpen" class="w-72 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-800">
        <div class="flex items-center justify-between border-b border-neutral-200 px-3 py-2 dark:border-neutral-800">
          <h4 class="text-sm font-semibold">
            {{ vi ? 'Danh sách thay đổi' : 'Change list' }}
            <span v-if="selectedChange >= 0" class="font-normal text-neutral-500">{{ selectedChange + 1 }} / {{ diff.changes.length }}</span>
            <span v-else class="font-normal text-neutral-500">({{ diff.changes.length }})</span>
          </h4>
          <span class="flex items-center gap-0.5">
            <button type="button" class="px-1 text-neutral-500 hover:text-teal-700 disabled:opacity-30 dark:hover:text-teal-300" :disabled="!diff.changes.length" :title="vi ? 'Thay đổi trước (↑)' : 'Previous change (↑)'" :aria-label="vi ? 'Thay đổi trước' : 'Previous change'" @click="stepChange(-1)">↑</button>
            <button type="button" class="px-1 text-neutral-500 hover:text-teal-700 disabled:opacity-30 dark:hover:text-teal-300" :disabled="!diff.changes.length" :title="vi ? 'Thay đổi sau (↓)' : 'Next change (↓)'" :aria-label="vi ? 'Thay đổi sau' : 'Next change'" @click="stepChange(1)">↓</button>
            <button type="button" class="px-1 text-neutral-500" :aria-label="vi ? 'Thu gọn panel' : 'Collapse panel'" @click="panelOpen = false">»</button>
          </span>
        </div>
        <p v-if="!diff.changes.length" class="p-3 text-sm text-neutral-500">{{ vi ? 'Không có thay đổi nào.' : 'No changes.' }}</p>
        <ol class="max-h-[calc(72vh-2.75rem)] space-y-2 overflow-y-auto p-2">
          <li
            v-for="(change, i) in diff.changes" :key="change.id" :data-doc-card="i"
            class="cursor-pointer rounded-md border p-2 hover:border-teal-400"
            :class="selectedChange === i ? 'border-orange-400 bg-orange-50 dark:bg-orange-950' : 'border-neutral-200 dark:border-neutral-800'"
            role="button" tabindex="0" @click="focusChange(i)" @keydown.enter="focusChange(i)"
          >
            <div class="mb-1 flex items-center gap-2 text-sm">
              <span class="rounded px-1.5 py-0.5 text-xs font-medium" :class="changeBadge(change.type).cls">{{ vi ? changeBadge(change.type).vi : changeBadge(change.type).en }}</span>
              <span class="text-xs text-neutral-500">{{ vi ? 'Trang' : 'Page' }} {{ change.page }}</span>
              <span class="ml-auto rounded bg-neutral-100 px-1.5 text-xs dark:bg-neutral-800">{{ i + 1 }}</span>
            </div>
            <p v-if="change.before" class="text-xs text-neutral-500">{{ vi ? 'Trước:' : 'Before:' }}</p>
            <p v-if="change.before" class="mb-1 border-l-2 border-red-300 pl-2 text-sm">{{ change.before }}</p>
            <p v-if="change.after" class="text-xs text-neutral-500">{{ vi ? 'Sau:' : 'After:' }}</p>
            <p v-if="change.after" class="border-l-2 border-green-300 pl-2 text-sm">{{ change.after }}</p>
          </li>
        </ol>
      </aside>
    </div>
  </div>
</template>
