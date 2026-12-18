<script setup lang="ts">
// Shared editor pane (UX sync 2026-12-18): line-number gutter without
// background, upload icon instead of "Mở file" text, expand icon with
// a fullscreen overlay (Esc closes). Same pattern as DiffTool's panes.
import { gutterWidthCh, lineCount } from '../utils/line-numbers'

const props = withDefaults(defineProps<{
  modelValue: string
  label: string
  sublabel?: string
  placeholder?: string
  rows?: number
  readonly?: boolean
  vi?: boolean
  /** When set (even empty string), show the upload icon file picker. */
  accept?: string
  /** Readonly result pane: click copies the whole content (drag-select wins). */
  copyAllOnClick?: boolean
  /** Hide the label/expand header row (parent renders its own title row). */
  hideHeader?: boolean
  /** Controlled expanded state; omit for internal state. */
  expanded?: boolean
}>(), { sublabel: '', placeholder: '', rows: 12, readonly: false, vi: true, accept: undefined, copyAllOnClick: false, hideHeader: false, expanded: undefined })

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:expanded': [value: boolean]
  pick: [event: Event]
  input: []
}>()

const expandedInternal = ref(false)
const expanded = computed({
  get: () => props.expanded ?? expandedInternal.value,
  set: (value: boolean) => { expandedInternal.value = value; emit('update:expanded', value) },
})
const gutterScroll = ref(0)
const expandedGutterScroll = ref(0)
const count = computed(() => lineCount(props.modelValue))

const copiedAll = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | null = null
async function onTextareaClick() {
  if (!props.copyAllOnClick || !props.modelValue) return
  if (window.getSelection()?.toString()) return
  await navigator.clipboard.writeText(props.modelValue).catch(() => {})
  copiedAll.value = true
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => { copiedAll.value = false }, 2000)
}

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
  emit('input')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && expanded.value) expanded.value = false
}
watch(expanded, (open) => {
  if (import.meta.client) {
    if (open) window.addEventListener('keydown', onKeydown)
    else window.removeEventListener('keydown', onKeydown)
  }
})
onBeforeUnmount(() => {
  if (import.meta.client) window.removeEventListener('keydown', onKeydown)
})

const iconBtnCls = 'rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-teal-700 dark:hover:bg-neutral-800 dark:hover:text-teal-300'
</script>

<template>
  <div>
    <div v-if="!hideHeader" class="mb-2 flex items-center justify-between gap-2">
      <span class="min-w-0 truncate text-sm font-medium" :title="sublabel ? `${label} (${sublabel})` : label">
        {{ label }}
        <span v-if="sublabel" class="text-sm font-normal text-neutral-500">({{ sublabel }})</span>
        <span v-if="copiedAll" role="status" class="ml-2 rounded bg-teal-600 px-1.5 py-0.5 text-xs font-normal text-white">{{ vi ? 'Đã copy toàn bộ.' : 'Copied all.' }}</span>
      </span>
      <span class="flex shrink-0 items-center gap-1">
        <button
          type="button" :class="iconBtnCls"
          :title="vi ? 'Phóng to để xem' : 'Expand to view'"
          :aria-label="vi ? 'Phóng to để xem' : 'Expand to view'"
          @click="expanded = true"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" x2="14" y1="3" y2="10" /><line x1="3" x2="10" y1="21" y2="14" /></svg>
        </button>
        <slot name="actions" />
        <label
          v-if="accept !== undefined" class="cursor-pointer" :class="iconBtnCls"
          :title="vi ? 'Mở file' : 'Open file'" :aria-label="vi ? 'Mở file' : 'Open file'"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" x2="12" y1="3" y2="15" /></svg>
          <span class="sr-only">{{ vi ? 'Mở file' : 'Open file' }}</span>
          <input type="file" class="sr-only" :accept="accept" @change="emit('pick', $event)">
        </label>
      </span>
    </div>
    <div class="flex overflow-hidden rounded-md border border-neutral-300 dark:border-neutral-700">
      <div
        aria-hidden="true"
        class="shrink-0 select-none overflow-hidden py-3 pl-2 text-right font-mono text-sm leading-6 text-neutral-400 dark:text-neutral-500"
        :style="{ width: `${gutterWidthCh(count)}ch` }"
      >
        <div :style="{ transform: `translateY(${-gutterScroll}px)` }">
          <div v-for="n in count" :key="n" class="pr-3 leading-6">{{ n }}</div>
        </div>
      </div>
      <textarea
        :value="modelValue" :rows="rows" wrap="off" spellcheck="false" :readonly="readonly"
        class="min-w-0 flex-1 resize-y bg-transparent p-3 pl-2 font-mono text-sm leading-6 outline-none"
        :class="copyAllOnClick ? 'cursor-copy' : ''"
        :placeholder="placeholder" :aria-label="label"
        :title="copyAllOnClick ? (vi ? 'Click để copy toàn bộ kết quả' : 'Click to copy the whole result') : undefined"
        @input="onInput" @click="onTextareaClick" @scroll="gutterScroll = ($event.target as HTMLTextAreaElement).scrollTop"
      />
    </div>

    <div
      v-if="expanded" class="fixed inset-0 z-50 flex flex-col bg-white p-4 dark:bg-neutral-950"
      role="dialog" aria-modal="true" :aria-label="label"
    >
      <div class="mb-3 flex items-center justify-between gap-2">
        <span class="font-medium">
          {{ label }}
          <span v-if="sublabel" class="text-sm font-normal text-neutral-500">({{ sublabel }})</span>
        </span>
        <button
          type="button" :class="iconBtnCls"
          :title="vi ? 'Thu nhỏ (Esc)' : 'Close (Esc)'" :aria-label="vi ? 'Thu nhỏ' : 'Close'"
          @click="expanded = false"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" /><line x1="14" x2="21" y1="10" y2="3" /><line x1="3" x2="10" y1="21" y2="14" /></svg>
        </button>
      </div>
      <div class="flex min-h-0 flex-1 overflow-hidden rounded-md border border-neutral-300 dark:border-neutral-700">
        <div
          aria-hidden="true"
          class="shrink-0 select-none overflow-hidden py-3 pl-2 text-right font-mono text-sm leading-6 text-neutral-400 dark:text-neutral-500"
          :style="{ width: `${gutterWidthCh(count)}ch` }"
        >
          <div :style="{ transform: `translateY(${-expandedGutterScroll}px)` }">
            <div v-for="n in count" :key="n" class="pr-3 leading-6">{{ n }}</div>
          </div>
        </div>
        <textarea
          :value="modelValue" wrap="off" spellcheck="false" :readonly="readonly" autofocus
          class="min-w-0 flex-1 resize-none bg-transparent p-3 pl-2 font-mono text-sm leading-6 outline-none"
          :class="copyAllOnClick ? 'cursor-copy' : ''"
          :placeholder="placeholder" :aria-label="label"
          :title="copyAllOnClick ? (vi ? 'Click để copy toàn bộ kết quả' : 'Click to copy the whole result') : undefined"
          @input="onInput" @click="onTextareaClick" @scroll="expandedGutterScroll = ($event.target as HTMLTextAreaElement).scrollTop"
        />
      </div>
    </div>
  </div>
</template>
