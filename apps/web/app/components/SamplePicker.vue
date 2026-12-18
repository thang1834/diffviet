<script setup lang="ts">
// Sample picker (Walter 18/12): ten built-in examples in one modal,
// shared by the text and format frames. Picking one loads it into its
// own frame (the parent navigates when the frame differs).
import { SAMPLES } from '../utils/samples'

const emit = defineEmits<{ close: [], select: [id: string] }>()
const { locale } = useLocale()
const vi = computed(() => locale.value === 'vi')

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); emit('close') }
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-[60] flex items-start justify-center bg-neutral-950/40 p-4 backdrop-blur-sm" @click.self="emit('close')">
      <div
        role="dialog" aria-modal="true" :aria-label="vi ? 'Ví dụ mẫu' : 'Samples'"
        class="mt-[6vh] max-h-[86vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-4 shadow-2xl ring-1 ring-neutral-200 dark:bg-neutral-900 dark:ring-neutral-700"
      >
        <div class="mb-3 flex items-center justify-between">
          <h3 class="font-semibold">{{ vi ? 'Ví dụ mẫu' : 'Samples' }} ({{ SAMPLES.length }})</h3>
          <button type="button" class="px-1 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200" :aria-label="vi ? 'Đóng' : 'Close'" @click="emit('close')">✕</button>
        </div>
        <div class="grid gap-2 sm:grid-cols-2">
          <button
            v-for="sample in SAMPLES" :key="sample.id" type="button"
            class="rounded-lg border border-neutral-200 p-3 text-left hover:border-teal-500 hover:bg-teal-50 dark:border-neutral-700 dark:hover:bg-teal-950"
            @click="emit('select', sample.id)"
          >
            <span class="block font-medium">{{ vi ? sample.titleVi : sample.titleEn }}</span>
            <span class="mt-0.5 block text-sm text-neutral-500">{{ vi ? sample.descVi : sample.descEn }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
