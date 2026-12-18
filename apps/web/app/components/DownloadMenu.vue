<script setup lang="ts">
// One download icon button that opens a dropdown of formats instead of
// several loose download buttons. First option is the default format
// for the comparison kind; the menu closes on select, outside click
// or Esc.
interface DownloadOption {
  id: string
  label: string
  /** File name shown under the label, e.g. diffviet-merged.json. */
  detail?: string
  icon?: string
  disabled?: boolean
}

const props = withDefaults(defineProps<{
  label: string
  options: DownloadOption[]
  align?: 'left' | 'right'
}>(), { align: 'left' })

const emit = defineEmits<{ select: [id: string] }>()

const open = ref(false)
const root = ref<HTMLElement | null>(null)

const PATHS: Record<string, string> = {
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'file-code': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m10 13-2 2 2 2"/><path d="m14 17 2-2-2-2"/>',
  'file-text': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
}

function onDocumentPointerDown(event: PointerEvent) {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

watch(open, (value) => {
  if (value) {
    document.addEventListener('pointerdown', onDocumentPointerDown)
    document.addEventListener('keydown', onKeydown)
  } else {
    document.removeEventListener('pointerdown', onDocumentPointerDown)
    document.removeEventListener('keydown', onKeydown)
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onKeydown)
})

function choose(option: DownloadOption) {
  if (option.disabled) return
  open.value = false
  emit('select', option.id)
}
</script>

<template>
  <div ref="root" class="relative inline-block">
    <button
      type="button"
      :title="label"
      :aria-label="label"
      aria-haspopup="menu"
      :aria-expanded="open"
      class="inline-flex h-8 items-center justify-center gap-0.5 rounded-md bg-teal-50 px-2 text-sm font-medium text-teal-700 transition-colors hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300 dark:hover:bg-teal-900"
      @click="open = !open"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        v-html="PATHS.download"
      />
      <svg
        xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        class="transition-transform" :class="open ? 'rotate-180' : ''"
        v-html="PATHS['chevron-down']"
      />
      <span class="sr-only">{{ label }}</span>
    </button>
    <div
      v-if="open"
      role="menu"
      :aria-label="label"
      class="absolute z-50 mt-1 min-w-56 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
      :class="props.align === 'right' ? 'right-0' : 'left-0'"
    >
      <button
        v-for="option in options"
        :key="option.id"
        type="button"
        role="menuitem"
        :disabled="option.disabled"
        class="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-neutral-800 transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-neutral-100 dark:hover:bg-teal-950"
        @click="choose(option)"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
          class="shrink-0 text-teal-700 dark:text-teal-300"
          v-html="PATHS[option.icon ?? 'download'] ?? PATHS.download"
        />
        <span class="min-w-0">
          <span class="block font-medium">{{ option.label }}</span>
          <span v-if="option.detail" class="block truncate font-mono text-xs text-neutral-500 dark:text-neutral-400">{{ option.detail }}</span>
        </span>
      </button>
    </div>
  </div>
</template>
