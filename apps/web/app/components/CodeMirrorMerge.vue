<script setup lang="ts">
// Live-edit merge editor (#19). Rendered only after the user toggles it
// on in DiffTool (LazyCodeMirrorMerge), and the CodeMirror code itself
// is behind a dynamic import below — neither the component nor
// @codemirror/* is in the initial bundle. While loading, and if the
// lazy chunk fails (offline first visit, blocked asset), the plain
// textareas stay usable as the fallback editor.
import type { MergeEditorHandle } from '../utils/codemirror-merge'

const props = defineProps<{
  left: string
  right: string
  leftLabel: string
  rightLabel: string
}>()

const emit = defineEmits<{
  'update:left': [value: string]
  'update:right': [value: string]
  error: [message: string]
}>()

const { t } = useLocale()
const host = ref<HTMLElement | null>(null)
const state = ref<'loading' | 'ready' | 'failed'>('loading')
const chunkCount = ref(0)
let handle: MergeEditorHandle | null = null
let destroyed = false

function refreshChunks() {
  chunkCount.value = handle?.chunkCount() ?? 0
}

onMounted(async () => {
  try {
    const { createMergeEditor } = await import('../utils/codemirror-merge')
    if (destroyed || !host.value) return
    handle = createMergeEditor({
      parent: host.value,
      left: props.left,
      right: props.right,
      leftLabel: props.leftLabel,
      rightLabel: props.rightLabel,
      onChange(side, text) {
        if (side === 'left') emit('update:left', text)
        else emit('update:right', text)
        // Chunks recompute inside MergeView after the dispatch; read the
        // count on the next frame so the toolbar label is not stale.
        requestAnimationFrame(refreshChunks)
      },
    })
    state.value = 'ready'
    refreshChunks()
  } catch (error) {
    state.value = 'failed'
    emit('error', error instanceof Error ? error.message : String(error))
  }
})

onBeforeUnmount(() => {
  destroyed = true
  handle?.destroy()
  handle = null
})

// External changes (sample, swap, file open, clear) flow in; echoes of
// the editor's own typing are no-ops inside setDoc.
watch(() => props.left, value => handle?.setDoc('left', value))
watch(() => props.right, value => handle?.setDoc('right', value))

function revert(direction: 'right-to-left' | 'left-to-right') {
  if (handle?.revertChunkAtCursor(direction)) refreshChunks()
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex flex-wrap items-center gap-2">
      <UButton size="xs" variant="soft" :disabled="state !== 'ready' || !chunkCount" @click="handle?.goToChunk(-1)">
        ↑ {{ t('prevChange') }}
      </UButton>
      <UButton size="xs" variant="soft" :disabled="state !== 'ready' || !chunkCount" @click="handle?.goToChunk(1)">
        ↓ {{ t('nextChange') }}
      </UButton>
      <UButton size="xs" variant="soft" :disabled="state !== 'ready' || !chunkCount" @click="revert('right-to-left')">
        {{ t('editorAcceptChunk') }}
      </UButton>
      <UButton size="xs" variant="soft" :disabled="state !== 'ready' || !chunkCount" @click="revert('left-to-right')">
        {{ t('editorRejectChunk') }}
      </UButton>
      <span v-if="state === 'ready'" class="text-xs text-neutral-500" aria-live="polite">
        {{ chunkCount }} {{ t('editorChunks') }}
      </span>
      <span v-else-if="state === 'loading'" class="text-xs text-neutral-500" role="status">
        {{ t('editorLoading') }}
      </span>
    </div>

    <p v-if="state === 'failed'" role="alert" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
      {{ t('editorFailed') }}
    </p>

    <!-- Fallback editor: shown while the lazy chunk loads and kept if it
         fails, so editing never depends on CodeMirror arriving. -->
    <div v-if="state !== 'ready'" class="grid gap-4 lg:grid-cols-2">
      <textarea
        :value="left" rows="12" spellcheck="false" :aria-label="leftLabel"
        class="w-full resize-y rounded-md border border-neutral-300 bg-transparent p-3 font-mono text-sm leading-6 dark:border-neutral-700"
        @input="emit('update:left', ($event.target as HTMLTextAreaElement).value)"
      />
      <textarea
        :value="right" rows="12" spellcheck="false" :aria-label="rightLabel"
        class="w-full resize-y rounded-md border border-neutral-300 bg-transparent p-3 font-mono text-sm leading-6 dark:border-neutral-700"
        @input="emit('update:right', ($event.target as HTMLTextAreaElement).value)"
      />
    </div>

    <div
      v-show="state === 'ready'" ref="host"
      class="dv-codemirror overflow-auto rounded-lg border border-neutral-300 dark:border-neutral-700"
      style="height: 420px"
    />
  </div>
</template>

<style>
/* MergeView needs an explicit height + scroll container; the two editors
   share it so changed lines stay vertically aligned. */
.dv-codemirror .cm-mergeView {
  height: 100%;
  overflow: auto;
}
.dv-codemirror .cm-editor {
  height: 100%;
}
</style>
