<script setup lang="ts">
// Command-palette style shortcut list: blurred overlay, search box on top,
// one row per shortcut with icon, description and kbd badges on the right.
// Layout inspired by common command palettes; content is DiffViet's own.
const emit = defineEmits<{ close: [] }>()
const { locale } = useLocale()

const query = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
onMounted(() => searchInput.value?.focus())

interface ShortcutItem {
  icon: string
  title: Record<string, string>
  description: Record<string, string>
  keys: string[]
}

const ITEMS: ShortcutItem[] = [
  {
    icon: 'keyboard',
    title: { vi: 'Hiện / ẩn phím tắt', en: 'Show / hide shortcuts', zh: '显示 / 隐藏快捷键' },
    description: { vi: 'Mở hoặc đóng bảng phím tắt này', en: 'Open or close this shortcut panel', zh: '打开或关闭此快捷键面板' },
    keys: ['Ctrl', 'K'],
  },
  {
    icon: 'chevron-down',
    title: { vi: 'Thay đổi sau', en: 'Next change', zh: '下一个更改' },
    description: { vi: 'Nhảy tới khối thay đổi tiếp theo', en: 'Jump to the next changed block', zh: '跳到下一个更改块' },
    keys: ['Alt', '↓'],
  },
  {
    icon: 'chevron-up',
    title: { vi: 'Thay đổi trước', en: 'Previous change', zh: '上一个更改' },
    description: { vi: 'Nhảy về khối thay đổi phía trước', en: 'Jump to the previous changed block', zh: '跳到上一个更改块' },
    keys: ['Alt', '↑'],
  },
  {
    icon: 'chevron-left',
    title: { vi: 'Merge giữ bản gốc', en: 'Merge: keep original', zh: '合并：保留原文' },
    description: { vi: 'Giữ bản gốc cho khối thay đổi hiện tại', en: 'Keep the original for the current block', zh: '为当前块保留原文' },
    keys: ['Alt', '1'],
  },
  {
    icon: 'chevron-right',
    title: { vi: 'Merge lấy bản mới', en: 'Merge: take modified', zh: '合并：采用新版' },
    description: { vi: 'Lấy bản mới cho khối thay đổi hiện tại', en: 'Take the modified text for the current block', zh: '为当前块采用新版' },
    keys: ['Alt', '2'],
  },
  {
    icon: 'compare',
    title: { vi: 'So sánh ngay', en: 'Compare now', zh: '立即比较' },
    description: { vi: 'Chạy so sánh ngay, không chờ tự động', en: 'Run the comparison immediately', zh: '立即运行比较' },
    keys: ['Ctrl', 'Enter'],
  },
  {
    icon: 'columns',
    title: { vi: 'Đổi hai cột / một cột', en: 'Toggle side-by-side / unified', zh: '切换双栏 / 单栏' },
    description: { vi: 'Chuyển cách xem kết quả so sánh', en: 'Switch the result layout', zh: '切换结果布局' },
    keys: ['Ctrl', 'Shift', 'U'],
  },
  {
    icon: 'undo',
    title: { vi: 'Hoàn tác', en: 'Undo', zh: '撤销' },
    description: { vi: 'Hoàn tác sửa nội dung / quyết định merge (ngoài ô nhập; trong ô nhập giữ undo gõ chữ)', en: 'Undo content edits / merge decisions (outside text boxes)', zh: '撤销内容编辑 / 合并决定' },
    keys: ['Ctrl', 'Z'],
  },
  {
    icon: 'redo',
    title: { vi: 'Làm lại', en: 'Redo', zh: '重做' },
    description: { vi: 'Làm lại thao tác vừa hoàn tác', en: 'Redo the undone action', zh: '重做已撤销的操作' },
    keys: ['Ctrl', 'Shift', 'Z'],
  },
  {
    icon: 'first-change',
    title: { vi: 'Thay đổi đầu tiên', en: 'First change', zh: '第一个更改' },
    description: { vi: 'Nhảy tới khối thay đổi đầu tiên', en: 'Jump to the first changed block', zh: '跳到第一个更改块' },
    keys: ['Alt', 'Home'],
  },
  {
    icon: 'x',
    title: { vi: 'Đóng / huỷ', en: 'Close / cancel', zh: '关闭 / 取消' },
    description: { vi: 'Đóng bảng này, thu nhỏ khung phóng to hoặc huỷ đang tính', en: 'Close this panel, shrink the expanded view or cancel computing', zh: '关闭面板、缩小展开视图或取消计算' },
    keys: ['Esc'],
  },
]

const ICONS: Record<string, string> = {
  keyboard: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M6 12h.01M18 12h.01M7 16h10"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'chevron-up': '<path d="m18 15-6-6-6 6"/>',
  'chevron-left': '<path fill="currentColor" stroke="none" d="M10.8284 12.0007L15.7782 16.9504L14.364 18.3646L8 12.0007L14.364 5.63672L15.7782 7.05093L10.8284 12.0007Z"/>',
  'chevron-right': '<path fill="currentColor" stroke="none" d="M13.1717 12.0007L8.22192 7.05093L9.63614 5.63672L16.0001 12.0007L9.63614 18.3646L8.22192 16.9504L13.1717 12.0007Z"/>',
  compare: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M11 18H8a2 2 0 0 1-2-2V9"/>',
  columns: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M12 3v18"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13"/>',
  'first-change': '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/><path d="M5 3h14"/>',
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
}

const filtered = computed(() => {
  const q = normalize(query.value.trim())
  if (!q) return ITEMS
  return ITEMS.filter(item =>
    normalize(`${item.title[locale.value] ?? item.title.vi} ${item.description[locale.value] ?? item.description.vi} ${item.keys.join(' ')}`).includes(q))
})
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-[60] flex items-start justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
      @click.self="emit('close')"
    >
      <div
        role="dialog" aria-modal="true"
        :aria-label="locale === 'vi' ? 'Phím tắt' : locale === 'zh' ? '键盘快捷键' : 'Keyboard shortcuts'"
        class="mt-[10vh] w-full max-w-xl overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-neutral-200 dark:bg-neutral-900 dark:ring-neutral-700"
      >
        <div class="flex items-center gap-3 border-b border-neutral-200 px-4 dark:border-neutral-700">
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="shrink-0 text-neutral-400"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input
            ref="searchInput" v-model="query" type="search"
            class="h-12 w-full bg-transparent text-sm outline-none placeholder:text-neutral-400"
            :placeholder="locale === 'vi' ? 'Tìm phím tắt…' : locale === 'zh' ? '搜索快捷键…' : 'Search shortcuts…'"
            :aria-label="locale === 'vi' ? 'Tìm phím tắt' : 'Search shortcuts'"
          >
          <button
            type="button"
            class="shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            :title="locale === 'vi' ? 'Đóng (Esc)' : 'Close (Esc)'"
            :aria-label="locale === 'vi' ? 'Đóng' : 'Close'"
            @click="emit('close')"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
        <ul class="max-h-[55vh] overflow-y-auto p-2">
          <li
            v-for="item in filtered" :key="item.title.vi"
            class="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
              class="shrink-0 text-neutral-500 dark:text-neutral-400" v-html="ICONS[item.icon]"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium">{{ item.title[locale] ?? item.title.vi }}</span>
              <span class="block truncate text-xs text-neutral-500 dark:text-neutral-400">{{ item.description[locale] ?? item.description.vi }}</span>
            </span>
            <span class="flex shrink-0 items-center gap-1">
              <template v-for="(key, index) in item.keys" :key="key">
                <span v-if="index" class="text-xs text-neutral-400">+</span>
                <kbd class="rounded border border-neutral-300 bg-neutral-50 px-1.5 py-0.5 font-sans text-[11px] font-medium uppercase text-neutral-600 shadow-[0_1px_0_rgba(0,0,0,0.08)] dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">{{ key }}</kbd>
              </template>
            </span>
          </li>
          <li v-if="!filtered.length" class="px-3 py-6 text-center text-sm text-neutral-500">
            {{ locale === 'vi' ? 'Không tìm thấy phím tắt nào.' : locale === 'zh' ? '未找到快捷键。' : 'No shortcuts found.' }}
          </li>
        </ul>
      </div>
    </div>
  </Teleport>
</template>
