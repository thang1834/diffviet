<script setup lang="ts">
// Folder diff + two-way sync UI (feature 66). Desktop-only: in a normal
// browser this explains that the Tauri app is required; inside Tauri it
// drives the Rust commands (pick_folder / scan_folder_diff / sync_plan /
// sync_apply). Safety mirrors diffviet-core: planning writes nothing,
// applying needs an explicit confirm, files are never deleted, and
// overwrites keep a .bak backup (listed in the report).
import {
  desktopInvoke,
  isDesktop,
  pathBasename,
  summarizeSyncPlan,
} from '../utils/desktop'
import type { FolderDiffResult, SyncPlan, SyncReport } from '../utils/desktop'

const { locale, prefix } = useLocale()

const seoTitle = computed(() => locale.value === 'vi'
    ? 'Đồng bộ thư mục (Desktop) — DiffViet'
    : 'Folder sync (Desktop) — DiffViet')
const seoDescription = computed(() => locale.value === 'vi'
    ? 'So sánh và đồng bộ hai thư mục hai chiều trong ứng dụng DiffViet Desktop: xem kế hoạch trước, xác nhận mới ghi, luôn giữ bản sao lưu .bak, không bao giờ xoá file.'
    : 'Compare and two-way sync two folders in the DiffViet Desktop app: preview the plan first, confirm before writing, .bak backups kept, files are never deleted.')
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
  title: 'Đồng bộ thư mục',
  intro: 'Chọn hai thư mục, xem kế hoạch đồng bộ hai chiều rồi xác nhận mới ghi. File khác nhau ở cả hai phía thành xung đột để bạn tự quyết — không ghi đè lặng lẽ, không bao giờ xoá file, ghi đè luôn giữ bản sao lưu .bak.',
  needDesktop: 'Tính năng này chỉ chạy trong ứng dụng DiffViet Desktop (Tauri) vì trình duyệt không được đọc/ghi thư mục trên máy. Hãy mở trang này trong bản desktop.',
  largeLink: 'Diff file lớn / merge 3 chiều (Desktop)',
  left: 'Thư mục trái', right: 'Thư mục phải',
  pick: 'Chọn thư mục…', notPicked: '(chưa chọn)',
  plan: 'Xem kế hoạch', planning: 'Đang quét thư mục…',
  apply: 'Áp dụng đồng bộ', applying: 'Đang đồng bộ…',
  confirmLabel: 'Tôi đã xem kế hoạch và xác nhận ghi các file sao chép ở trên (xung đột được bỏ qua, ghi đè có .bak).',
  summary: (l2r: number, r2l: number, conflicts: number, unchanged: number) =>
    `Sao chép trái → phải: ${l2r} · phải → trái: ${r2l} · xung đột: ${conflicts} · giống nhau: ${unchanged}`,
  copyL2R: 'Trái → Phải', copyR2L: 'Phải → Trái', conflict: 'Xung đột',
  noop: 'Hai thư mục đã giống nhau, không có gì để đồng bộ.',
  warnings: 'Cảnh báo khi quét',
  report: 'Kết quả đồng bộ',
  copied: 'Đã sao chép', backups: 'Bản sao lưu .bak đã tạo',
  skipped: 'Xung đột bỏ qua (chưa ghi)',
  dryRun: 'Đây là chạy thử (chưa ghi file nào).',
  error: 'Lỗi',
} : {
  title: 'Folder sync',
  intro: 'Pick two folders, preview the two-way sync plan, then confirm before anything is written. Files that differ on both sides become conflicts for you to resolve — no silent overwrites, files are never deleted, overwrites always keep a .bak backup.',
  needDesktop: 'This feature only runs in the DiffViet Desktop (Tauri) app because browsers cannot read/write folders on your machine. Open this page in the desktop app.',
  largeLink: 'Large-file diff / 3-way merge (Desktop)',
  left: 'Left folder', right: 'Right folder',
  pick: 'Pick folder…', notPicked: '(not picked)',
  plan: 'Preview plan', planning: 'Scanning folders…',
  apply: 'Apply sync', applying: 'Syncing…',
  confirmLabel: 'I reviewed the plan and confirm writing the copies above (conflicts are skipped, overwrites keep a .bak).',
  summary: (l2r: number, r2l: number, conflicts: number, unchanged: number) =>
    `Copy left → right: ${l2r} · right → left: ${r2l} · conflicts: ${conflicts} · identical: ${unchanged}`,
  copyL2R: 'Left → Right', copyR2L: 'Right → Left', conflict: 'Conflict',
  noop: 'The two folders are already identical; nothing to sync.',
  warnings: 'Scan warnings',
  report: 'Sync result',
  copied: 'Copied', backups: '.bak backups created',
  skipped: 'Conflicts skipped (not written)',
  dryRun: 'This was a dry run (nothing was written).',
  error: 'Error',
})

// Desktop detection must wait for mount: SSR/prerender has no window.
const desktop = ref(false)
onMounted(() => { desktop.value = isDesktop() })

const leftPath = ref('')
const rightPath = ref('')
const folderDiff = ref<FolderDiffResult | null>(null)
const plan = ref<SyncPlan | null>(null)
const report = ref<SyncReport | null>(null)
const confirmed = ref(false)
const busy = ref('')
const error = ref('')

const summary = computed(() => plan.value ? summarizeSyncPlan(plan.value) : null)
const canPlan = computed(() => desktop.value && !!leftPath.value && !!rightPath.value && !busy.value)
const canApply = computed(() =>
  canPlan.value && !!summary.value?.hasCopies && confirmed.value)

function resetResults() {
  folderDiff.value = null
  plan.value = null
  report.value = null
  confirmed.value = false
  error.value = ''
}

async function pick(side: 'left' | 'right') {
  error.value = ''
  try {
    const picked = await desktopInvoke<string | null>('pick_folder', {
      title: side === 'left' ? L.value.left : L.value.right,
    })
    if (picked) {
      if (side === 'left') leftPath.value = picked
      else rightPath.value = picked
      resetResults()
    }
  } catch (e) {
    error.value = String(e)
  }
}

async function loadPlan() {
  busy.value = 'plan'
  resetResults()
  try {
    folderDiff.value = await desktopInvoke<FolderDiffResult>('scan_folder_diff', {
      left: leftPath.value,
      right: rightPath.value,
    })
    plan.value = await desktopInvoke<SyncPlan>('sync_plan', {
      left: leftPath.value,
      right: rightPath.value,
    })
  } catch (e) {
    error.value = String(e)
  } finally {
    busy.value = ''
  }
}

async function apply() {
  busy.value = 'apply'
  error.value = ''
  try {
    report.value = await desktopInvoke<SyncReport>('sync_apply', {
      left: leftPath.value,
      right: rightPath.value,
      confirm: true,
    })
    // Refresh the plan so the UI shows the post-sync state.
    plan.value = await desktopInvoke<SyncPlan>('sync_plan', {
      left: leftPath.value,
      right: rightPath.value,
    })
    confirmed.value = false
  } catch (e) {
    error.value = String(e)
  } finally {
    busy.value = ''
  }
}

const { copiedKey, onLinePointerDown, onLineClick } = useLineCopy()

function actionLabel(action: SyncPlan['actions'][number]): string {
  if (action.action === 'copy_left_to_right') return L.value.copyL2R
  if (action.action === 'copy_right_to_left') return L.value.copyR2L
  return L.value.conflict
}
</script>

<template>
  <section class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold">{{ L.title }}</h1>
      <p class="mt-1 max-w-3xl text-sm text-neutral-600 dark:text-neutral-300">{{ L.intro }}</p>
      <p class="mt-2 text-sm">
        <NuxtLink :to="`${prefix}/desktop/large`" class="underline">{{ L.largeLink }}</NuxtLink>
      </p>
    </div>

    <p v-if="!desktop" role="status" class="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950">
      {{ L.needDesktop }}
    </p>

    <template v-else>
      <div class="grid gap-4 md:grid-cols-2">
        <div v-for="side in (['left', 'right'] as const)" :key="side" class="rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
          <h2 class="font-semibold">{{ side === 'left' ? L.left : L.right }}</h2>
          <p class="mt-1 break-all font-mono text-sm">
            {{ (side === 'left' ? leftPath : rightPath) || L.notPicked }}
          </p>
          <UButton class="mt-3" variant="soft" :disabled="!!busy" @click="pick(side)">
            {{ L.pick }}
          </UButton>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <UButton :disabled="!canPlan" @click="loadPlan">
          {{ busy === 'plan' ? L.planning : L.plan }}
        </UButton>
        <span v-if="leftPath && rightPath" class="text-sm text-neutral-500">
          {{ pathBasename(leftPath) }} ↔ {{ pathBasename(rightPath) }}
        </span>
      </div>

      <p v-if="error" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-4 text-sm dark:border-red-800 dark:bg-red-950">
        {{ L.error }}: {{ error }}
      </p>

      <div v-if="folderDiff?.warnings.length" class="rounded-lg border border-amber-300 p-4 text-sm dark:border-amber-800">
        <h2 class="font-semibold">{{ L.warnings }}</h2>
        <ul class="mt-1 list-disc pl-5">
          <li v-for="warning in folderDiff.warnings" :key="warning">{{ warning }}</li>
        </ul>
      </div>

      <template v-if="plan && summary">
        <p role="status" class="text-sm font-medium">
          {{ L.summary(summary.copyLeftToRight, summary.copyRightToLeft, summary.conflicts, summary.unchanged) }}
        </p>
        <p v-if="plan.actions.length === 0" class="text-sm">{{ L.noop }}</p>
        <p v-if="copiedKey" role="status" class="text-sm text-teal-700 dark:text-teal-300">{{ locale === 'vi' ? 'Đã copy đường dẫn.' : 'Path copied.' }}</p>
        <ul v-else class="max-h-96 space-y-1 overflow-y-auto rounded-lg border border-neutral-200 p-4 font-mono text-sm dark:border-neutral-800">
          <li v-for="action in plan.actions" :key="`${action.action}:${action.path}`" class="diff-line-copyable break-all" :class="{ 'diff-line-copied': copiedKey === `plan-${action.path}` }" :title="locale === 'vi' ? 'Click để copy đường dẫn' : 'Click to copy path'" @pointerdown="onLinePointerDown" @click="onLineClick($event, `plan-${action.path}`, action.path)">
            <span
              class="mr-2 rounded px-1.5 py-0.5 text-xs font-semibold"
              :class="action.action === 'conflict'
                ? 'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100'
                : 'bg-teal-100 text-teal-900 dark:bg-teal-900 dark:text-teal-100'"
            >{{ actionLabel(action) }}</span>
            {{ action.path }}
            <span v-if="action.action === 'conflict'" class="text-neutral-500">— {{ action.reason }}</span>
          </li>
        </ul>

        <label v-if="summary.hasCopies" class="flex items-start gap-2 text-sm">
          <input v-model="confirmed" type="checkbox" class="mt-1">
          <span>{{ L.confirmLabel }}</span>
        </label>
        <UButton v-if="summary.hasCopies" :disabled="!canApply" @click="apply">
          {{ busy === 'apply' ? L.applying : L.apply }}
        </UButton>
      </template>

      <div v-if="report" class="space-y-2 rounded-lg border border-neutral-200 p-4 text-sm dark:border-neutral-800">
        <h2 class="font-semibold">{{ L.report }}</h2>
        <p v-if="report.dry_run">{{ L.dryRun }}</p>
        <p>{{ L.copied }}: {{ report.copied.length }}</p>
        <ul v-if="report.copied.length" class="list-disc pl-5 font-mono">
          <li v-for="path in report.copied" :key="path" class="diff-line-copyable break-all" :class="{ 'diff-line-copied': copiedKey === 'copied-' + path }" :title="locale === 'vi' ? 'Click để copy đường dẫn' : 'Click to copy path'" @pointerdown="onLinePointerDown" @click="onLineClick($event, 'copied-' + path, path)">{{ path }}</li>
        </ul>
        <p>{{ L.backups }}: {{ report.backups.length }}</p>
        <ul v-if="report.backups.length" class="list-disc pl-5 font-mono">
          <li v-for="path in report.backups" :key="path" class="diff-line-copyable break-all" :class="{ 'diff-line-copied': copiedKey === 'backups-' + path }" :title="locale === 'vi' ? 'Click để copy đường dẫn' : 'Click to copy path'" @pointerdown="onLinePointerDown" @click="onLineClick($event, 'backups-' + path, path)">{{ path }}</li>
        </ul>
        <p>{{ L.skipped }}: {{ report.skipped_conflicts.length }}</p>
        <ul v-if="report.skipped_conflicts.length" class="list-disc pl-5 font-mono">
          <li v-for="path in report.skipped_conflicts" :key="path" class="break-all">{{ path }}</li>
        </ul>
      </div>
    </template>
  </section>
</template>
