<script setup lang="ts">
// Large-file diff + 3-way merge UI (feature 67). Desktop-only, like the
// folder sync page: files are streamed in Rust (diffviet-core) with
// progress events and a cancel button, previewed chunk by chunk, and
// merge3 results are written back only through the native save dialog
// plus the backup-keeping save_text_file command.
import {
  LARGE_PROGRESS_EVENT,
  desktopInvoke,
  formatBytes,
  isDesktop,
  pathBasename,
  progressPercent,
  tauriBridge,
} from '../utils/desktop'
import type {
  FileInfo,
  LargeDiffStats,
  LargeProgress,
  LineChunk,
  Merge3FileResult,
  SavedFile,
} from '../utils/desktop'

const { locale, prefix } = useLocale()

useSeoMeta({
  title: () => locale.value === 'vi'
    ? 'File lớn & merge 3 chiều (Desktop) — DiffViet'
    : 'Large files & 3-way merge (Desktop) — DiffViet',
  description: () => locale.value === 'vi'
    ? 'Diff file rất lớn dạng stream có tiến trình và huỷ, xem trước theo từng đoạn dòng, merge 3 chiều nối core Rust — trong ứng dụng DiffViet Desktop.'
    : 'Streaming very-large-file diff with progress and cancel, chunked line preview, and 3-way merge on the Rust core — in the DiffViet Desktop app.',
})
useHead({ htmlAttrs: { lang: locale.value } })

const L = computed(() => locale.value === 'vi' ? {
  title: 'File lớn & merge 3 chiều',
  intro: 'File được đọc dạng stream trong Rust (chỉ giữ hash từng dòng), có thanh tiến trình và nút huỷ. Xem trước nạp từng đoạn 200 dòng. Merge 3 chiều dùng core Rust; lưu kết quả qua hộp thoại hệ điều hành, ghi đè luôn giữ .bak.',
  needDesktop: 'Tính năng này chỉ chạy trong ứng dụng DiffViet Desktop (Tauri) vì trình duyệt không đọc được file lớn trực tiếp từ đĩa theo đường dẫn. Hãy mở trang này trong bản desktop.',
  syncLink: 'Đồng bộ thư mục (Desktop)',
  largeTitle: 'Diff file lớn (stream)',
  leftFile: 'File trái', rightFile: 'File phải',
  pick: 'Chọn file…', notPicked: '(chưa chọn)',
  run: 'Chạy diff', running: 'Đang diff…', cancel: 'Huỷ',
  phase: { reading_left: 'Đang đọc file trái', reading_right: 'Đang đọc file phải', diffing: 'Đang so sánh', done: 'Xong' } as Record<string, string>,
  stats: (s: LargeDiffStats) =>
    `Trái ${s.left_lines} dòng · Phải ${s.right_lines} dòng · +${s.added_lines} / −${s.removed_lines} · giống ${s.unchanged_lines} · tương tự ${(s.similarity * 100).toFixed(1)}% · ${s.elapsed_ms} ms`,
  deadline: 'Diff chạm giới hạn thời gian: số liệu là xấp xỉ.',
  cancelled: 'Đã huỷ.',
  preview: 'Xem trước theo đoạn',
  previewOf: (name: string, start: number, count: number) => `${name} — dòng ${start + 1}…${start + count}`,
  prevChunk: 'Đoạn trước', nextChunk: 'Đoạn sau',
  mergeTitle: 'Merge 3 chiều (file trên đĩa)',
  base: 'Base (bản gốc chung)', ours: 'Ours (bản của mình)', theirs: 'Theirs (bản của họ)',
  runMerge: 'Chạy merge', merging: 'Đang merge…',
  mergeClean: 'Không có xung đột — hai phía gộp sạch.',
  mergeConflicts: (n: number) => `${n} xung đột (giữ dấu <<<<<<< trong kết quả để bạn sửa tay).`,
  saveResult: 'Lưu kết quả…',
  confirmOverwrite: (path: string) => `${path} đã tồn tại. Ghi đè? (Bản cũ được giữ thành .bak)`,
  saved: (path: string, backup: string | null) =>
    backup ? `Đã lưu ${path} (bản cũ: ${backup}).` : `Đã lưu ${path}.`,
  error: 'Lỗi',
} : {
  title: 'Large files & 3-way merge',
  intro: 'Files are streamed in Rust (only one hash per line is kept), with a progress bar and cancel button. Preview loads 200 lines at a time. 3-way merge runs on the Rust core; saving goes through the OS dialog and overwrites keep a .bak.',
  needDesktop: 'This feature only runs in the DiffViet Desktop (Tauri) app because browsers cannot stream large files from disk by path. Open this page in the desktop app.',
  syncLink: 'Folder sync (Desktop)',
  largeTitle: 'Large-file diff (streaming)',
  leftFile: 'Left file', rightFile: 'Right file',
  pick: 'Pick file…', notPicked: '(not picked)',
  run: 'Run diff', running: 'Diffing…', cancel: 'Cancel',
  phase: { reading_left: 'Reading left file', reading_right: 'Reading right file', diffing: 'Diffing', done: 'Done' } as Record<string, string>,
  stats: (s: LargeDiffStats) =>
    `Left ${s.left_lines} lines · Right ${s.right_lines} lines · +${s.added_lines} / −${s.removed_lines} · unchanged ${s.unchanged_lines} · similarity ${(s.similarity * 100).toFixed(1)}% · ${s.elapsed_ms} ms`,
  deadline: 'The diff hit its time deadline: statistics are approximate.',
  cancelled: 'Cancelled.',
  preview: 'Chunked preview',
  previewOf: (name: string, start: number, count: number) => `${name} — lines ${start + 1}…${start + count}`,
  prevChunk: 'Previous chunk', nextChunk: 'Next chunk',
  mergeTitle: '3-way merge (files on disk)',
  base: 'Base (common ancestor)', ours: 'Ours', theirs: 'Theirs',
  runMerge: 'Run merge', merging: 'Merging…',
  mergeClean: 'No conflicts — both sides merged cleanly.',
  mergeConflicts: (n: number) => `${n} conflict(s) (<<<<<<< markers kept in the result for manual fixing).`,
  saveResult: 'Save result…',
  confirmOverwrite: (path: string) => `${path} already exists. Overwrite? (The old content is kept as .bak)`,
  saved: (path: string, backup: string | null) =>
    backup ? `Saved ${path} (previous content: ${backup}).` : `Saved ${path}.`,
  error: 'Error',
})

const desktop = ref(false)
onMounted(() => { desktop.value = isDesktop() })

const error = ref('')
const notice = ref('')

// --- Large-file diff -------------------------------------------------------
const leftPath = ref('')
const rightPath = ref('')
const leftInfo = ref<FileInfo | null>(null)
const rightInfo = ref<FileInfo | null>(null)
const stats = ref<LargeDiffStats | null>(null)
const progress = ref<LargeProgress | null>(null)
const runningJob = ref('')
const percent = computed(() => progress.value ? progressPercent(progress.value) : null)

async function pickFile(title: string): Promise<string | null> {
  return desktopInvoke<string | null>('pick_file', { title })
}

async function pickLarge(side: 'left' | 'right') {
  error.value = ''
  try {
    const picked = await pickFile(side === 'left' ? L.value.leftFile : L.value.rightFile)
    if (!picked) return
    const info = await desktopInvoke<FileInfo>('file_info', { path: picked })
    if (side === 'left') {
      leftPath.value = picked
      leftInfo.value = info
    } else {
      rightPath.value = picked
      rightInfo.value = info
    }
    stats.value = null
    progress.value = null
  } catch (e) {
    error.value = String(e)
  }
}

async function runLarge() {
  const bridge = tauriBridge()
  if (!bridge || !leftPath.value || !rightPath.value) return
  error.value = ''
  notice.value = ''
  stats.value = null
  progress.value = null
  const jobId = `large-${Date.now()}`
  runningJob.value = jobId
  let unlisten: (() => void) | null = null
  try {
    unlisten = await bridge.event.listen<LargeProgress>(LARGE_PROGRESS_EVENT, (event) => {
      if (event.payload.job_id === jobId) progress.value = event.payload
    })
    stats.value = await desktopInvoke<LargeDiffStats>('large_file_diff_job', {
      jobId,
      left: leftPath.value,
      right: rightPath.value,
    })
  } catch (e) {
    const message = String(e)
    if (message.includes('cancelled')) notice.value = L.value.cancelled
    else error.value = message
  } finally {
    unlisten?.()
    runningJob.value = ''
  }
}

async function cancelLarge() {
  if (!runningJob.value) return
  await desktopInvoke<boolean>('large_file_diff_cancel', { jobId: runningJob.value })
    .catch(() => false)
}

// --- Chunked preview --------------------------------------------------------
const CHUNK_LINES = 200
const chunk = ref<LineChunk | null>(null)
const chunkPath = ref('')

async function loadChunk(path: string, startLine: number) {
  error.value = ''
  try {
    chunk.value = await desktopInvoke<LineChunk>('read_lines_chunk', {
      path,
      startLine,
      maxLines: CHUNK_LINES,
    })
    chunkPath.value = path
  } catch (e) {
    error.value = String(e)
  }
}

// --- Merge3 -----------------------------------------------------------------
const basePath = ref('')
const oursPath = ref('')
const theirsPath = ref('')
const mergeResult = ref<Merge3FileResult | null>(null)
const merging = ref(false)

async function pickMerge(side: 'base' | 'ours' | 'theirs') {
  error.value = ''
  try {
    const title = side === 'base' ? L.value.base : side === 'ours' ? L.value.ours : L.value.theirs
    const picked = await pickFile(title)
    if (!picked) return
    if (side === 'base') basePath.value = picked
    else if (side === 'ours') oursPath.value = picked
    else theirsPath.value = picked
    mergeResult.value = null
  } catch (e) {
    error.value = String(e)
  }
}

async function runMerge() {
  merging.value = true
  error.value = ''
  notice.value = ''
  try {
    mergeResult.value = await desktopInvoke<Merge3FileResult>('merge3', {
      base: basePath.value,
      left: oursPath.value,
      right: theirsPath.value,
    })
  } catch (e) {
    error.value = String(e)
  } finally {
    merging.value = false
  }
}

async function saveMerge() {
  if (!mergeResult.value) return
  error.value = ''
  try {
    const target = await desktopInvoke<string | null>('pick_save_file', {
      title: L.value.saveResult,
      defaultName: 'merged.txt',
    })
    if (!target) return
    let saved: SavedFile
    try {
      saved = await desktopInvoke<SavedFile>('save_text_file', {
        path: target,
        content: mergeResult.value.text,
        confirmOverwrite: false,
      })
    } catch (e) {
      // Existing file: only overwrite after an explicit confirm; the
      // Rust side keeps the previous content as a .bak backup.
      if (!String(e).includes('already exists')) throw e
      if (!window.confirm(L.value.confirmOverwrite(target))) return
      saved = await desktopInvoke<SavedFile>('save_text_file', {
        path: target,
        content: mergeResult.value.text,
        confirmOverwrite: true,
      })
    }
    notice.value = L.value.saved(saved.path, saved.backup)
  } catch (e) {
    error.value = String(e)
  }
}

const paneCls = 'mt-1 w-full rounded-md border border-neutral-300 bg-transparent p-2 font-mono text-sm dark:border-neutral-700'
</script>

<template>
  <section class="space-y-8">
    <div>
      <h1 class="text-2xl font-bold">{{ L.title }}</h1>
      <p class="mt-1 max-w-3xl text-sm text-neutral-600 dark:text-neutral-300">{{ L.intro }}</p>
      <p class="mt-2 text-sm">
        <NuxtLink :to="`${prefix}/desktop/sync`" class="underline">{{ L.syncLink }}</NuxtLink>
      </p>
    </div>

    <p v-if="!desktop" role="status" class="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950">
      {{ L.needDesktop }}
    </p>

    <template v-else>
      <p v-if="error" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-4 text-sm dark:border-red-800 dark:bg-red-950">
        {{ L.error }}: {{ error }}
      </p>
      <p v-if="notice" role="status" class="text-sm font-medium">{{ notice }}</p>

      <div class="space-y-4">
        <h2 class="text-lg font-semibold">{{ L.largeTitle }}</h2>
        <div class="grid gap-4 md:grid-cols-2">
          <div v-for="side in (['left', 'right'] as const)" :key="side" class="rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
            <h3 class="font-semibold">{{ side === 'left' ? L.leftFile : L.rightFile }}</h3>
            <p class="mt-1 break-all font-mono text-sm">
              {{ (side === 'left' ? leftPath : rightPath) || L.notPicked }}
              <span v-if="side === 'left' ? leftInfo : rightInfo" class="text-neutral-500">
                ({{ formatBytes((side === 'left' ? leftInfo : rightInfo)!.size) }})
              </span>
            </p>
            <div class="mt-3 flex flex-wrap gap-2">
              <UButton variant="soft" :disabled="!!runningJob" @click="pickLarge(side)">{{ L.pick }}</UButton>
              <UButton
                v-if="side === 'left' ? leftPath : rightPath"
                variant="soft"
                @click="loadChunk(side === 'left' ? leftPath : rightPath, 0)"
              >
                {{ L.preview }}
              </UButton>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <UButton :disabled="!leftPath || !rightPath || !!runningJob" @click="runLarge">
            {{ runningJob ? L.running : L.run }}
          </UButton>
          <UButton v-if="runningJob" variant="soft" color="error" @click="cancelLarge">
            {{ L.cancel }}
          </UButton>
        </div>

        <div v-if="progress" class="space-y-1" role="status">
          <p class="text-sm">
            {{ L.phase[progress.phase] ?? progress.phase }}
            <template v-if="percent !== null">· {{ percent }}%</template>
            · {{ formatBytes(progress.bytes_read) }} / {{ formatBytes(progress.total_bytes) }}
            · {{ progress.lines }} {{ locale === 'vi' ? 'dòng' : 'lines' }}
          </p>
          <div class="h-2 overflow-hidden rounded bg-neutral-200 dark:bg-neutral-800">
            <div
              class="h-full bg-teal-600 transition-all"
              :style="{ width: `${percent ?? 0}%` }"
            />
          </div>
        </div>

        <template v-if="stats">
          <p role="status" class="text-sm font-medium">{{ L.stats(stats) }}</p>
          <p v-if="stats.deadline_exceeded" class="text-sm text-amber-700 dark:text-amber-300">
            {{ L.deadline }}
          </p>
        </template>

        <div v-if="chunk" class="space-y-2">
          <p class="text-sm font-medium">
            {{ L.previewOf(pathBasename(chunkPath), chunk.start_line, chunk.lines.length) }}
          </p>
          <pre class="max-h-96 overflow-auto rounded-lg border border-neutral-200 p-4 font-mono text-sm dark:border-neutral-800">{{ chunk.lines.join('\n') }}</pre>
          <div class="flex gap-2">
            <UButton
              size="sm" variant="soft"
              :disabled="chunk.start_line === 0"
              @click="loadChunk(chunkPath, Math.max(0, chunk.start_line - CHUNK_LINES))"
            >
              {{ L.prevChunk }}
            </UButton>
            <UButton
              size="sm" variant="soft"
              :disabled="!chunk.has_more"
              @click="loadChunk(chunkPath, chunk.start_line + chunk.lines.length)"
            >
              {{ L.nextChunk }}
            </UButton>
          </div>
        </div>
      </div>

      <div class="space-y-4">
        <h2 class="text-lg font-semibold">{{ L.mergeTitle }}</h2>
        <div class="grid gap-4 md:grid-cols-3">
          <div v-for="side in (['base', 'ours', 'theirs'] as const)" :key="side" class="rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
            <h3 class="font-semibold">
              {{ side === 'base' ? L.base : side === 'ours' ? L.ours : L.theirs }}
            </h3>
            <p class="mt-1 break-all font-mono text-sm">
              {{ (side === 'base' ? basePath : side === 'ours' ? oursPath : theirsPath) || L.notPicked }}
            </p>
            <UButton class="mt-3" variant="soft" :disabled="merging" @click="pickMerge(side)">
              {{ L.pick }}
            </UButton>
          </div>
        </div>
        <UButton :disabled="!basePath || !oursPath || !theirsPath || merging" @click="runMerge">
          {{ merging ? L.merging : L.runMerge }}
        </UButton>

        <template v-if="mergeResult">
          <p role="status" class="text-sm font-medium">
            {{ mergeResult.clean ? L.mergeClean : L.mergeConflicts(mergeResult.conflicts) }}
          </p>
          <textarea
            :value="mergeResult.text" readonly rows="14" spellcheck="false"
            :class="paneCls" :aria-label="L.mergeTitle"
          />
          <UButton variant="soft" @click="saveMerge">{{ L.saveResult }}</UButton>
        </template>
      </div>
    </template>
  </section>
</template>
