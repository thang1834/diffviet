<script setup lang="ts">
// Spreadsheet compare frame (Walter 18/12): grid / by-row / file
// details, redline-original-modified views, options panel and a
// change-card panel addressed by cell — same interaction language as
// the image/document frames. Own Vietnamese design.
import {
  buildSpreadsheetDiff, columnLetter, visibleGrid,
  type SheetDiffOptions, type SheetSideData,
} from '../utils/spreadsheet-diff'
import { formatFileSize } from '../utils/image-details'

const props = defineProps<{ left: SheetSideData, right: SheetSideData, vi: boolean, keyColumn: string }>()
const emit = defineEmits<{ 'update:keyColumn': [value: string] }>()
const vi = computed(() => props.vi)

type SheetMode = 'grid' | 'rows' | 'details'
type ViewMode = 'redline' | 'original' | 'modified'
const sheetMode = ref<SheetMode>('grid')
const viewMode = ref<ViewMode>('redline')
const tabs = [
  { id: 'grid', vi: 'Bảng', en: 'Grid', icon: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/>' },
  { id: 'rows', vi: 'Theo dòng', en: 'By row', icon: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h10"/>' },
  { id: 'details', vi: 'Chi tiết file', en: 'File details', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><path d="M12 8h.01"/>' },
] as const

const options = reactive<SheetDiffOptions>({
  valueMode: 'value',
  granularity: 'smart',
  matchColumnsByHeader: true,
  ignoreWhitespace: false,
  ignoreCase: false,
  hideUnchangedRows: false,
  hideUnchangedCols: false,
  keyColumn: props.keyColumn,
})
watch(() => props.keyColumn, value => { options.keyColumn = value })
watch(() => options.keyColumn, value => emit('update:keyColumn', value))

const diff = computed(() => buildSpreadsheetDiff(props.left.sheets, props.right.sheets, options))
const activeSheet = ref('')
watch(diff, (value) => {
  if (!value.sheets.some(s => s.name === activeSheet.value)) {
    activeSheet.value = value.sheets[0]?.name ?? ''
  }
}, { immediate: true })
const sheet = computed(() => diff.value.sheets.find(s => s.name === activeSheet.value) ?? diff.value.sheets[0])
const view = computed(() => sheet.value ? visibleGrid(sheet.value, options) : { rows: [], cols: [] })
const headers = computed(() => [...new Set(diff.value.sheets.flatMap(s => s.headers).filter(Boolean))])
const panelOpen = ref(true)
const selectedChange = ref(-1)
watch(() => [props.left, props.right], () => { selectedChange.value = -1 })
watch(options, () => { selectedChange.value = -1 })

function focusChange(index: number) {
  const change = diff.value.changes[index]
  if (!change) return
  selectedChange.value = index
  activeSheet.value = change.sheet
  if (sheetMode.value === 'details') sheetMode.value = 'grid'
  nextTick(() => {
    document.querySelector(`[data-sheet-cell="${change.sheet}:${change.rowNumber}:${change.colIndex}"]`)
      ?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' })
    document.querySelector(`[data-sheet-card="${index}"]`)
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
    : { vi: 'Sửa', en: 'Edited', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200' }

const cellCls = (state: string) => state === 'edited'
  ? 'bg-amber-50 dark:bg-amber-950'
  : state === 'added'
    ? 'bg-green-50 dark:bg-green-950'
    : state === 'removed'
      ? 'bg-red-50 dark:bg-red-950'
      : ''

const detailRows = computed(() => {
  const stats = (side: SheetSideData) => ({
    sheets: side.sheets.length,
    rows: side.sheets.reduce((sum, s) => sum + s.table.rows.length, 0),
    cols: Math.max(0, ...side.sheets.map(s => s.table.headers.length)),
    formulas: side.sheets.reduce((sum, s) =>
      sum + (s.formulas ?? []).flat().filter(Boolean).length, 0),
  })
  const l = stats(props.left)
  const r = stats(props.right)
  return [
    { label: vi.value ? 'Tên file' : 'File name', left: props.left.name, right: props.right.name },
    { label: vi.value ? 'Loại file' : 'File type', left: props.left.kind.toUpperCase(), right: props.right.kind.toUpperCase() },
    { label: vi.value ? 'Dung lượng' : 'Size', left: formatFileSize(props.left.sizeBytes), right: formatFileSize(props.right.sizeBytes) },
    { label: vi.value ? 'Số sheet' : 'Sheets', left: String(l.sheets), right: String(r.sheets) },
    { label: 'Sheet', left: props.left.sheets.map(s => s.name).join(' · '), right: props.right.sheets.map(s => s.name).join(' · ') },
    { label: vi.value ? 'Tổng số hàng' : 'Total rows', left: String(l.rows), right: String(r.rows) },
    { label: vi.value ? 'Số cột tối đa' : 'Max columns', left: String(l.cols), right: String(r.cols) },
    { label: vi.value ? 'Ô có công thức' : 'Formula cells', left: String(l.formulas), right: String(r.formulas) },
  ]
})
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap gap-1 rounded-lg bg-neutral-100 p-1 text-sm dark:bg-neutral-900" role="tablist" :aria-label="vi ? 'Chế độ xem bảng tính' : 'Spreadsheet view mode'">
      <button
        v-for="item in tabs" :key="item.id" type="button" role="tab" :aria-selected="sheetMode === item.id"
        class="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5"
        :class="sheetMode === item.id ? 'bg-white font-medium shadow-sm dark:bg-neutral-800' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'"
        @click="sheetMode = item.id"
      ><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="item.icon" />{{ vi ? item.vi : item.en }}</button>
    </div>

    <div class="flex flex-wrap items-center gap-2 text-sm">
      <div class="flex overflow-hidden rounded-md ring-1 ring-neutral-200 dark:ring-neutral-700" role="group" :aria-label="vi ? 'Cách xem' : 'View'">
        <button
          v-for="v in ([{ id: 'redline', vi: 'Redline', en: 'Redline' }, { id: 'original', vi: 'Gốc', en: 'Original' }, { id: 'modified', vi: 'Đã đổi', en: 'Modified' }] as const)"
          :key="v.id" type="button" class="px-2.5 py-1"
          :class="viewMode === v.id ? 'bg-teal-600 font-medium text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'"
          @click="viewMode = v.id"
        >{{ vi ? v.vi : v.en }}</button>
      </div>
      <div class="flex overflow-hidden rounded-md ring-1 ring-neutral-200 dark:ring-neutral-700" role="group" :aria-label="vi ? 'Giá trị hay công thức' : 'Values or formulas'">
        <button
          v-for="v in ([{ id: 'value', vi: 'Chuẩn', en: 'Values' }, { id: 'formula', vi: 'Công thức', en: 'Formulas' }] as const)"
          :key="v.id" type="button" class="px-2.5 py-1"
          :class="options.valueMode === v.id ? 'bg-teal-600 font-medium text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'"
          @click="options.valueMode = v.id"
        >{{ vi ? v.vi : v.en }}</button>
      </div>
      <div class="flex overflow-hidden rounded-md ring-1 ring-neutral-200 dark:ring-neutral-700" role="group" :aria-label="vi ? 'Độ chi tiết' : 'Granularity'">
        <button
          v-for="g in ([{ id: 'smart', vi: 'Thông minh', en: 'Smart' }, { id: 'word', vi: 'Từ', en: 'Word' }, { id: 'char', vi: 'Ký tự', en: 'Char' }] as const)"
          :key="g.id" type="button" class="px-2.5 py-1"
          :class="options.granularity === g.id ? 'bg-teal-600 font-medium text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'"
          @click="options.granularity = g.id"
        >{{ vi ? g.vi : g.en }}</button>
      </div>
      <label class="flex items-center gap-1.5">
        {{ vi ? 'Khoá hàng' : 'Row key' }}
        <select v-model="options.keyColumn" class="rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
          <option value="">{{ vi ? '(theo vị trí)' : '(by position)' }}</option>
          <option v-for="header in headers" :key="header" :value="header">{{ header }}</option>
        </select>
      </label>
    </div>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <label class="flex items-center gap-1.5"><input v-model="options.matchColumnsByHeader" type="checkbox"> {{ vi ? 'Khớp cột theo tiêu đề' : 'Match columns by header' }}</label>
      <label class="flex items-center gap-1.5"><input v-model="options.ignoreWhitespace" type="checkbox"> {{ vi ? 'Bỏ qua khoảng trắng' : 'Ignore whitespace' }}</label>
      <label class="flex items-center gap-1.5"><input v-model="options.ignoreCase" type="checkbox"> {{ vi ? 'Bỏ qua hoa/thường' : 'Ignore case' }}</label>
      <label class="flex items-center gap-1.5"><input v-model="options.hideUnchangedRows" type="checkbox"> {{ vi ? 'Ẩn hàng không đổi' : 'Hide unchanged rows' }}</label>
      <label class="flex items-center gap-1.5"><input v-model="options.hideUnchangedCols" type="checkbox"> {{ vi ? 'Ẩn cột không đổi' : 'Hide unchanged columns' }}</label>
    </div>

    <div v-if="diff.sheets.length > 1" class="flex flex-wrap gap-1 text-sm" role="tablist" :aria-label="vi ? 'Sheet' : 'Sheets'">
      <button
        v-for="s in diff.sheets" :key="s.name" type="button" role="tab" :aria-selected="activeSheet === s.name"
        class="rounded-md px-2.5 py-1 ring-1 ring-neutral-200 dark:ring-neutral-700"
        :class="activeSheet === s.name ? 'bg-teal-600 font-medium text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'"
        @click="activeSheet = s.name"
      >{{ s.name }}<span v-if="s.status !== 'compared'" class="ml-1 text-xs">({{ s.status === 'added' ? (vi ? 'mới' : 'new') : (vi ? 'đã xoá' : 'removed') }})</span></button>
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

        <!-- Grid -->
        <div v-if="sheetMode === 'grid' && sheet" class="max-h-[72vh] overflow-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
          <table class="min-w-full border-collapse text-sm">
            <thead class="sticky top-0 z-10 bg-neutral-100 dark:bg-neutral-900">
              <tr>
                <th class="sticky left-0 z-20 w-12 border-b border-r border-neutral-200 bg-neutral-100 px-2 py-1 text-neutral-400 dark:border-neutral-800 dark:bg-neutral-900" />
                <th v-for="c in view.cols" :key="c" class="border-b border-r border-neutral-200 px-2 py-1 font-medium text-neutral-500 dark:border-neutral-800">{{ columnLetter(c) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in view.rows" :key="row.number" :class="row.type === 'header' ? 'bg-neutral-50 font-semibold dark:bg-neutral-900' : ''">
                <th class="sticky left-0 z-10 w-12 border-b border-r border-neutral-200 bg-neutral-50 px-2 py-1 text-right font-normal text-neutral-400 dark:border-neutral-800 dark:bg-neutral-900">{{ row.number }}</th>
                <td
                  v-for="c in view.cols" :key="c"
                  :data-sheet-cell="`${sheet.name}:${row.number}:${c}`"
                  class="max-w-64 whitespace-pre-wrap break-words border-b border-r border-neutral-100 px-2 py-1 align-top dark:border-neutral-800"
                  :class="[
                    cellCls(row.cells[c]?.state ?? 'same'),
                    selectedChange >= 0 && diff.changes[selectedChange]?.sheet === sheet.name
                      && diff.changes[selectedChange]?.rowNumber === row.number
                      && diff.changes[selectedChange]?.colIndex === c
                      ? 'outline outline-2 -outline-offset-2 outline-orange-400' : '',
                  ]"
                >
                  <template v-if="viewMode === 'original'">{{ row.cells[c]?.left }}</template>
                  <template v-else-if="viewMode === 'modified'">{{ row.cells[c]?.right }}</template>
                  <template v-else-if="row.cells[c]?.state === 'edited'">
                    <span v-for="(segment, si) in row.cells[c]!.leftSegments" :key="`l${si}`" :class="segment.changed ? 'rounded bg-red-100 text-red-800 line-through dark:bg-red-950 dark:text-red-200' : ''">{{ segment.text }}</span><span v-for="(segment, si) in row.cells[c]!.rightSegments.filter(s => s.changed)" :key="`r${si}`" class="rounded bg-green-100 text-green-800 underline dark:bg-green-950 dark:text-green-200">{{ segment.text }}</span>
                  </template>
                  <template v-else>{{ row.type === 'removed' ? row.cells[c]?.left : row.cells[c]?.right }}</template>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="view.rows.length <= 1" class="p-3 text-sm text-neutral-500">{{ vi ? 'Không có hàng nào để hiển thị.' : 'No rows to show.' }}</p>
        </div>

        <!-- By row -->
        <div v-else-if="sheetMode === 'rows' && sheet" class="max-h-[72vh] space-y-2 overflow-auto pr-1">
          <div
            v-for="row in view.rows.filter(r => r.type !== 'header')" :key="row.number"
            class="rounded-lg border p-2 text-sm"
            :class="row.type === 'added' ? 'border-green-300 dark:border-green-800' : row.type === 'removed' ? 'border-red-300 dark:border-red-800' : row.type === 'edited' ? 'border-amber-300 dark:border-amber-800' : 'border-neutral-200 dark:border-neutral-800'"
          >
            <p class="mb-1 text-xs text-neutral-500">
              {{ vi ? 'Hàng' : 'Row' }} {{ row.number }}
              <span v-if="row.type !== 'same'" class="ml-1 rounded px-1.5 py-0.5 font-medium" :class="changeBadge(row.type === 'edited' ? 'edited' : row.type).cls">{{ vi ? changeBadge(row.type === 'edited' ? 'edited' : row.type).vi : changeBadge(row.type === 'edited' ? 'edited' : row.type).en }}</span>
            </p>
            <div class="flex flex-wrap gap-x-4 gap-y-1">
              <span v-for="c in view.cols" :key="c" :data-sheet-cell="`${sheet.name}:${row.number}:${c}`" class="rounded px-1" :class="cellCls(row.cells[c]?.state ?? 'same')">
                <span class="text-neutral-400">{{ sheet.headers[c] || columnLetter(c) }}:</span>
                <template v-if="viewMode === 'original'">{{ row.cells[c]?.left }}</template>
                <template v-else-if="viewMode === 'modified'">{{ row.cells[c]?.right }}</template>
                <template v-else-if="row.cells[c]?.state === 'edited'">
                  <span v-for="(segment, si) in row.cells[c]!.leftSegments" :key="`l${si}`" :class="segment.changed ? 'rounded bg-red-100 text-red-800 line-through dark:bg-red-950 dark:text-red-200' : ''">{{ segment.text }}</span><span v-for="(segment, si) in row.cells[c]!.rightSegments.filter(s => s.changed)" :key="`r${si}`" class="rounded bg-green-100 text-green-800 underline dark:bg-green-950 dark:text-green-200">{{ segment.text }}</span>
                </template>
                <template v-else>{{ row.type === 'removed' ? row.cells[c]?.left : row.cells[c]?.right }}</template>
              </span>
            </div>
          </div>
          <p v-if="view.rows.length <= 1" class="text-sm text-neutral-500">{{ vi ? 'Không có hàng nào để hiển thị.' : 'No rows to show.' }}</p>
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
            v-for="(change, i) in diff.changes" :key="change.id" :data-sheet-card="i"
            class="cursor-pointer rounded-md border p-2 hover:border-teal-400"
            :class="selectedChange === i ? 'border-orange-400 bg-orange-50 dark:bg-orange-950' : 'border-neutral-200 dark:border-neutral-800'"
            role="button" tabindex="0" @click="focusChange(i)" @keydown.enter="focusChange(i)"
          >
            <div class="mb-1 flex items-center gap-2 text-sm">
              <span class="rounded px-1.5 py-0.5 text-xs font-medium" :class="changeBadge(change.type).cls">{{ vi ? changeBadge(change.type).vi : changeBadge(change.type).en }}</span>
              <span class="font-mono text-xs text-neutral-500">{{ change.sheet }}!{{ change.address }}</span>
              <span class="ml-auto rounded bg-neutral-100 px-1.5 text-xs dark:bg-neutral-800">{{ i + 1 }}</span>
            </div>
            <p v-if="change.before" class="mb-1 break-words border-l-2 border-red-300 pl-2 text-sm">{{ change.before }}</p>
            <p v-if="change.after" class="break-words border-l-2 border-green-300 pl-2 text-sm">{{ change.after }}</p>
          </li>
        </ol>
      </aside>
    </div>
  </div>
</template>
