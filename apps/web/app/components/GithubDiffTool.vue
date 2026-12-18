<script setup lang="ts">
// GitHub + public-URL diff (phase 4). GitHub content is fetched by the
// browser directly from raw.githubusercontent.com / api.github.com; an
// optional token lives only in sessionStorage and is sent only to
// GitHub, never to the DiffViet server. Public URLs go through the
// server /url-fetch endpoint (SSRF-guarded server-side) when the
// backend is enabled.
import { computeDiff } from '@diffviet/diff-core'
import type { DiffResult } from '@diffviet/diff-core'
import { classifyDiffLink, extractChangedFiles, githubHeaders } from '../utils/github-url'
import type { GitHubChangedFile } from '../utils/github-url'
import { translateApiError } from '../composables/useApi'

const { locale, prefix } = useLocale()
const api = useApi()

const seoTitle = computed(() => locale.value === 'vi' ? 'Diff từ GitHub / URL — DiffViet' : 'Diff from GitHub / URL — DiffViet')
const seoDescription = computed(() => locale.value === 'vi'
    ? 'Dán hai link GitHub (blob/commit/PR) hoặc hai URL công khai để so sánh ngay trong trình duyệt.'
    : 'Paste two GitHub links (blob/commit/PR) or two public URLs and compare them in your browser.')
useSeoMeta({
  title: seoTitle,
  description: seoDescription,
  ogTitle: seoTitle,
  ogDescription: seoDescription,
  twitterTitle: seoTitle,
  twitterDescription: seoDescription,
})
useHead({ htmlAttrs: { lang: locale.value } })

const TOKEN_KEY = 'diffviet-github-token'

const L = computed(() => locale.value === 'vi' ? {
  title: 'Diff từ GitHub / URL công khai',
  intro: 'Dán một link cho mỗi phía — link GitHub (blob/raw/commit/PR) trình duyệt tự tải thẳng từ GitHub, URL công khai máy chủ DiffViet tải hộ qua /url-fetch (có chống SSRF). Dán xong là tự tải.',
  left: 'Phía trái (bản gốc)', right: 'Phía phải (bản mới)',
  link: 'Link GitHub (blob / raw / commit / PR) hoặc URL công khai',
  pickFile: 'Chọn file đã thay đổi trong commit/PR này',
  urlFetchDisabled: 'URL công khai cần máy chủ DiffViet tải hộ (/url-fetch) nhưng máy chủ chưa bật ở bản này. Hãy dán link GitHub blob/raw thay thế — trình duyệt tải thẳng từ GitHub.',
  loading: 'Đang tải…',
  settings: 'Cài đặt token GitHub', fetchNow: 'Tải / tải lại nội dung từ link',
  sample: 'Ví dụ mẫu', sampleFallback: 'Không tải được từ GitHub (mạng?) — đã nạp nội dung mẫu dự phòng để xem diff.',
  token: 'Token GitHub (tuỳ chọn, cho repo riêng)',
  tokenNote: 'Token chỉ lưu trong sessionStorage của tab này (đóng tab là mất) và chỉ gửi thẳng tới api.github.com / raw.githubusercontent.com — không bao giờ gửi lên máy chủ DiffViet.',
  clearToken: 'Xoá token', tokenCleared: 'Đã xoá token khỏi sessionStorage.',
  badLink: 'Link chưa hợp lệ: dán link GitHub (blob/raw/commit/PR) hoặc URL công khai bắt đầu bằng https://.',
  githubError: 'GitHub trả lỗi',
  loaded: 'Đã nạp nội dung',
  compare: 'So sánh hai phía', added: 'dòng thêm', removed: 'dòng xoá', changed: 'dòng sửa',
  noDiff: 'Không có khác biệt.', showMore: 'Hiện thêm dòng',
} : {
  title: 'Diff from GitHub / public URL',
  intro: 'Paste one link per side — GitHub links (blob/raw/commit/PR) are fetched by your browser directly from GitHub, public URLs via the DiffViet server /url-fetch (SSRF-guarded). Pasting loads it automatically.',
  left: 'Left side (original)', right: 'Right side (modified)',
  link: 'GitHub link (blob / raw / commit / PR) or public URL',
  pickFile: 'Pick a changed file from this commit/PR',
  urlFetchDisabled: 'Public URLs need the DiffViet server to fetch them (/url-fetch), which is not enabled in this build. Paste a GitHub blob/raw link instead — your browser fetches it directly from GitHub.',
  loading: 'Loading…',
  settings: 'GitHub token settings', fetchNow: 'Fetch / reload content from link',
  sample: 'Load sample', sampleFallback: 'Could not fetch from GitHub (network?) — loaded fallback sample content so you can still see a diff.',
  token: 'GitHub token (optional, for private repos)',
  tokenNote: 'The token is kept only in this tab sessionStorage (gone when the tab closes) and sent only to api.github.com / raw.githubusercontent.com — never to the DiffViet server.',
  clearToken: 'Clear token', tokenCleared: 'Token removed from sessionStorage.',
  badLink: 'Not a usable link yet: paste a GitHub link (blob/raw/commit/PR) or a public https:// URL.',
  githubError: 'GitHub returned an error',
  loaded: 'Content loaded',
  compare: 'Compare both sides', added: 'added', removed: 'removed', changed: 'changed',
  noDiff: 'No differences.', showMore: 'Show more rows',
})

// Multi-version compare (Walter 18/12): 2-4 sides, each extra side
// diffs against the left (original) side. State is kept per index so
// changing the count never loses a link/content already loaded.
type Side = number
const versionCount = ref(2)
const visibleSides = computed(() => Array.from({ length: versionCount.value }, (_, i) => i))
const links = reactive<string[]>(['', '', '', ''])
const contents = reactive<string[]>(['', '', '', ''])
const expandedSide = reactive<boolean[]>([false, false, false, false])
const sourceInfo = reactive<string[]>(['', '', '', ''])
const changedFiles = reactive<GitHubChangedFile[][]>([[], [], [], []])
const pickedFile = reactive<string[]>(['', '', '', ''])
const errors = reactive<string[]>(['', '', '', ''])
const busy = reactive<boolean[]>([false, false, false, false])
const extraDiffs = ref<{ version: number, diff: DiffResult }[]>([])
function sideLabel(side: Side): string {
  if (side === 0) return L.value.left
  if (side === 1) return L.value.right
  return locale.value === 'vi' ? `Bản ${side + 1}` : `Version ${side + 1}`
}
const showTokenModal = ref(false)
const token = ref('')
const tokenNotice = ref('')
const diff = ref<DiffResult | null>(null)
const renderLimit = ref(1000)
const resultExpanded = ref(false)
const { copiedKey, onLinePointerDown, onLineClick } = useLineCopy()

const inputCls = 'mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700'

onMounted(() => {
  try {
    token.value = sessionStorage.getItem(TOKEN_KEY) ?? ''
  } catch { /* sessionStorage may be unavailable */ }
})

function saveToken() {
  tokenNotice.value = ''
  try {
    if (token.value.trim()) sessionStorage.setItem(TOKEN_KEY, token.value.trim())
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch { /* best effort */ }
}

function clearToken() {
  token.value = ''
  try {
    sessionStorage.removeItem(TOKEN_KEY)
  } catch { /* best effort */ }
  tokenNotice.value = L.value.tokenCleared
}

async function githubFetchText(url: string, raw: boolean): Promise<string> {
  const response = await fetch(url, { headers: githubHeaders(token.value, raw) })
  if (!response.ok) {
    throw new Error(`${L.value.githubError} HTTP ${response.status} (${url})`)
  }
  return response.text()
}

const fetchTimers: (ReturnType<typeof setTimeout> | null)[] = [null, null, null, null]
const fetchSeq: number[] = [0, 0, 0, 0]
const lastFetchedLink: string[] = ['', '', '', '']

/** Typing/pasting a link loads it automatically (debounced); Enter
 *  (form submit) loads immediately. */
function onLinkInput(side: Side) {
  errors[side] = ''
  if (fetchTimers[side]) clearTimeout(fetchTimers[side])
  if (!links[side]!.trim()) {
    changedFiles[side] = []
    sourceInfo[side] = ''
    lastFetchedLink[side] = ''
    fetchSeq[side] = fetchSeq[side]! + 1
    busy[side] = false
    return
  }
  fetchTimers[side] = setTimeout(() => loadLink(side), 700)
}

function loadLinkNow(side: Side) {
  if (fetchTimers[side]) clearTimeout(fetchTimers[side])
  loadLink(side, true)
}

async function loadLink(side: Side, force = false) {
  const raw = links[side]!.trim()
  if (!raw) return
  if (!force && raw === lastFetchedLink[side]) return
  const classified = classifyDiffLink(raw)
  if (!classified) {
    errors[side] = L.value.badLink
    return
  }
  errors[side] = ''
  changedFiles[side] = []
  const seq = ++fetchSeq[side]!
  busy[side] = true
  try {
    if (classified.kind === 'public') {
      if (!api.enabled.value) {
        errors[side] = L.value.urlFetchDisabled
        return
      }
      const data = await api.request<{ content: string, contentType?: string, size?: number, finalUrl?: string }>(
        '/url-fetch',
        { method: 'POST', body: { url: classified.url } },
      )
      if (seq !== fetchSeq[side]) return
      contents[side] = data.content ?? ''
      sourceInfo[side] = [data.finalUrl, data.contentType, data.size !== undefined ? `${data.size} B` : '']
        .filter(Boolean).join(' · ')
      diff.value = null
      lastFetchedLink[side] = raw
      return
    }
    const link = classified.link
    if (link.kind === 'file') {
      // With a token, go through api.github.com contents (private repos);
      // without, raw.githubusercontent.com is enough for public repos.
      const url = token.value.trim() && link.apiContentsUrl ? link.apiContentsUrl : link.rawUrl!
      const text = await githubFetchText(url, !!token.value.trim())
      if (seq !== fetchSeq[side]) return
      contents[side] = text
      sourceInfo[side] = `${link.owner}/${link.repo}@${link.ref} · ${link.path}`
      diff.value = null
      lastFetchedLink[side] = raw
    } else {
      const response = await fetch(link.apiFilesUrl!, { headers: githubHeaders(token.value, false) })
      if (!response.ok) throw new Error(`${L.value.githubError} HTTP ${response.status}`)
      const files = extractChangedFiles(await response.json())
      if (seq !== fetchSeq[side]) return
      changedFiles[side] = files
      pickedFile[side] = files[0]?.rawUrl ?? ''
      sourceInfo[side] = `${link.owner}/${link.repo} · ${link.kind} ${link.id} · ${files.length} files`
      lastFetchedLink[side] = raw
      if (pickedFile[side]) await loadPickedFile(side, seq)
    }
  } catch (err) {
    if (seq !== fetchSeq[side]) return
    // Includes server SSRF rejections, shown verbatim/translated.
    errors[side] = classified.kind === 'public'
      ? translateApiError(err, locale.value)
      : err instanceof Error ? err.message : String(err)
  } finally {
    if (seq === fetchSeq[side]) busy[side] = false
  }
}

async function loadPickedFile(side: Side, seq = ++fetchSeq[side]!) {
  if (!pickedFile[side]) return
  errors[side] = ''
  busy[side] = true
  try {
    const text = await githubFetchText(pickedFile[side]!, false)
    if (seq !== fetchSeq[side]) return
    contents[side] = text
    const file = changedFiles[side]!.find(item => item.rawUrl === pickedFile[side])
    if (file) sourceInfo[side] = file.filename
    diff.value = null
  } catch (err) {
    if (seq === fetchSeq[side]) errors[side] = err instanceof Error ? err.message : String(err)
  } finally {
    if (seq === fetchSeq[side]) busy[side] = false
  }
}

function onTokenKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && showTokenModal.value) {
    event.preventDefault()
    showTokenModal.value = false
  }
}

onMounted(() => window.addEventListener('keydown', onTokenKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onTokenKeydown)
  for (const side of [0, 1, 2, 3]) {
    if (fetchTimers[side]) clearTimeout(fetchTimers[side])
  }
})

const SAMPLE_LINKS: string[] = [
  'https://github.com/thang1834/diffviet/blob/922ae50/README.md',
  'https://github.com/thang1834/diffviet/blob/2841234/README.md',
]
const SAMPLE_FALLBACK: string[] = [
  '# DiffViet\n\nSo sánh diff đa định dạng.\nGiá Pro: 79.000đ/tháng.\n',
  '# DiffViet\n\nSo sánh diff đa định dạng, 100% tại trình duyệt.\nGiá Pro: 89.000đ/tháng.\nThêm merge từng dòng.\n',
]

/** Sample: the same README.md at two real commits; falls back to local
 *  sample content when GitHub is unreachable so a diff still shows. */
async function loadSample() {
  links[0] = SAMPLE_LINKS[0]!
  links[1] = SAMPLE_LINKS[1]!
  await Promise.all([loadLink(0, true), loadLink(1, true)])
  let fellBack = false
  for (const side of [0, 1]) {
    if (!contents[side]) {
      contents[side] = SAMPLE_FALLBACK[side]!
      sourceInfo[side] = L.value.sampleFallback
      errors[side] = ''
      fellBack = true
    }
  }
  if (fellBack) diff.value = null
  compare()
}

function compare() {
  diff.value = computeDiff(contents[0]!, contents[1]!, { granularity: 'line' })
  extraDiffs.value = visibleSides.value.slice(2)
    .filter(side => contents[0] || contents[side])
    .map(side => ({
      version: side + 1,
      diff: computeDiff(contents[0]!, contents[side]!, { granularity: 'line' }),
    }))
  renderLimit.value = 1000
}

const visibleRows = computed(() => diff.value ? diff.value.rows.slice(0, renderLimit.value) : [])
</script>

<template>
  <section class="space-y-6">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold">{{ L.title }}</h1>
        <p class="mt-1 max-w-3xl text-sm text-neutral-600 dark:text-neutral-300">{{ L.intro }}</p>
      </div>
      <span class="flex shrink-0 flex-wrap items-center gap-2">
        <label class="text-sm">{{ locale === 'vi' ? 'Số bản so sánh' : 'Versions to compare' }}
          <select v-model.number="versionCount" class="ml-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
            <option v-for="n in [2, 3, 4]" :key="n" :value="n">{{ n }}</option>
          </select>
        </label>
        <IconBtn icon="sample" :label="L.sample" @click="loadSample" />
        <IconBtn icon="settings" :active="!!token || showTokenModal" :label="L.settings" @click="showTokenModal = true" />
      </span>
    </div>

    <Teleport to="body">
      <div
        v-if="showTokenModal"
        class="fixed inset-0 z-[60] flex items-start justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
        @click.self="showTokenModal = false"
      >
        <div
          role="dialog" aria-modal="true" :aria-label="L.token"
          class="mt-[8vh] w-full min-w-0 max-w-xl overflow-x-hidden rounded-xl bg-white shadow-2xl ring-1 ring-neutral-200 dark:bg-neutral-900 dark:ring-neutral-700"
        >
          <div class="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-700">
            <h2 class="font-semibold">{{ L.token }}</h2>
            <button
              type="button"
              class="shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              :title="locale === 'vi' ? 'Đóng (Esc)' : 'Close (Esc)'"
              :aria-label="locale === 'vi' ? 'Đóng' : 'Close'"
              @click="showTokenModal = false"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            </button>
          </div>
          <div class="space-y-3 px-4 py-4">
            <label class="block text-sm">{{ L.token }}
              <input
                v-model="token" type="password" autocomplete="off" spellcheck="false"
                :class="`${inputCls} font-mono text-xs`" @input="saveToken"
              >
            </label>
            <p class="text-xs text-neutral-500">{{ L.tokenNote }}</p>
            <div class="flex items-center gap-2">
              <IconBtn icon="trash" danger :disabled="!token" :label="L.clearToken" @click="clearToken" />
              <span v-if="tokenNotice" role="status" class="text-sm">{{ tokenNotice }}</span>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <div class="grid gap-4" :class="versionCount === 3 ? 'lg:grid-cols-3' : versionCount === 4 ? 'lg:grid-cols-2 xl:grid-cols-4' : 'lg:grid-cols-2'">
      <section v-for="side in visibleSides" :key="side" class="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
        <div class="flex items-center justify-between gap-2">
          <h2 class="font-semibold">{{ sideLabel(side) }}</h2>
          <button
            type="button"
            class="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-teal-700 dark:hover:bg-neutral-800 dark:hover:text-teal-300"
            :title="locale === 'vi' ? 'Phóng to để xem' : 'Expand to view'"
            :aria-label="locale === 'vi' ? 'Phóng to để xem' : 'Expand to view'"
            @click="expandedSide[side] = true"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" x2="14" y1="3" y2="10" /><line x1="3" x2="10" y1="21" y2="14" /></svg>
          </button>
        </div>
        <form @submit.prevent="loadLinkNow(side)">
          <label class="block text-sm">{{ L.link }}</label>
          <div class="relative mt-1">
            <input
              v-model="links[side]" type="text" inputmode="url" spellcheck="false" :aria-label="L.link"
              placeholder="https://github.com/owner/repo/blob/main/path/file.txt"
              class="w-full rounded-md border border-neutral-300 bg-transparent py-2 pr-11 pl-3 dark:border-neutral-700"
              @input="onLinkInput(side)"
            >
            <span class="absolute top-1/2 right-1 -translate-y-1/2">
              <IconBtn
                type="submit" icon="download" :loading="busy[side]"
                :disabled="!links[side]!.trim()" :label="L.fetchNow"
              />
            </span>
          </div>
        </form>
        <p v-if="busy[side]" role="status" class="text-sm text-neutral-500">{{ L.loading }}</p>
        <div v-if="changedFiles[side]!.length" class="space-y-2">
          <label class="block text-sm">{{ L.pickFile }}
            <select v-model="pickedFile[side]" :class="inputCls" @change="loadPickedFile(side)">
              <option v-for="file in changedFiles[side]" :key="file.rawUrl" :value="file.rawUrl">
                {{ file.filename }}{{ file.status ? ` (${file.status})` : '' }}
              </option>
            </select>
          </label>
        </div>
        <p v-if="sourceInfo[side]" role="status" class="break-all text-sm text-teal-800 dark:text-teal-200">
          {{ L.loaded }}: {{ sourceInfo[side] }}
        </p>
        <p v-if="errors[side]" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
          {{ errors[side] }}
        </p>
        <EditorPane v-model="contents[side]!" v-model:expanded="expandedSide[side]!" hide-header :label="sideLabel(side)" :vi="locale === 'vi'" />
      </section>
    </div>

    <IconBtn icon="compare" primary :disabled="!contents[0] && !contents[1]" :label="L.compare" :text="L.compare" @click="compare" />

    <ResultPanel v-if="diff" :title="locale === 'vi' ? 'Kết quả so sánh' : 'Comparison result'" :class="resultExpanded ? 'fixed inset-0 z-50 overflow-auto bg-white dark:bg-neutral-950' : ''">
      <template #actions>
        <button
          type="button"
          class="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-teal-700 dark:hover:bg-neutral-800 dark:hover:text-teal-300"
          :title="resultExpanded ? (locale === 'vi' ? 'Thu nhỏ' : 'Close') : (locale === 'vi' ? 'Phóng to kết quả' : 'Expand result')"
          :aria-label="resultExpanded ? (locale === 'vi' ? 'Thu nhỏ' : 'Close') : (locale === 'vi' ? 'Phóng to kết quả' : 'Expand result')"
          @click="resultExpanded = !resultExpanded"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" x2="14" y1="3" y2="10" /><line x1="3" x2="10" y1="21" y2="14" /></svg>
        </button>
      </template>
      <p role="status" class="text-sm font-medium">
          <span class="text-green-700 dark:text-green-300">+{{ diff.stats.added }} {{ L.added }}</span> ·
          <span class="text-red-700 dark:text-red-300">−{{ diff.stats.removed }} {{ L.removed }}</span> ·
          <span class="text-amber-700 dark:text-amber-300">~{{ diff.stats.changed }} {{ L.changed }}</span>
          <span v-if="copiedKey" role="status" class="ml-2 rounded bg-teal-600 px-1.5 py-0.5 text-xs font-normal text-white">{{ locale === 'vi' ? 'Đã copy dòng.' : 'Line copied.' }}</span>
        </p>
      <p v-if="diff.stats.added + diff.stats.removed + diff.stats.changed === 0" class="text-sm">{{ L.noDiff }}</p>
      <div class="overflow-x-auto rounded-lg border border-neutral-200 font-mono text-sm dark:border-neutral-800">
        <div
          v-for="(row, index) in visibleRows" :key="index"
          class="flex gap-3 px-3 py-0.5"
          :class="{
            'bg-red-50 dark:bg-red-950': row.type === 'remove',
            'bg-teal-50 dark:bg-teal-950': row.type === 'add',
            'bg-amber-50 dark:bg-amber-950': row.type === 'change',
          }"
        >
          <span class="w-10 shrink-0 text-right text-neutral-400">{{ row.leftLine ?? '' }}</span>
          <span class="w-10 shrink-0 text-right text-neutral-400">{{ row.rightLine ?? '' }}</span>
          <span class="w-4 shrink-0">{{ row.type === 'add' ? '+' : row.type === 'remove' ? '−' : row.type === 'change' ? '~' : ' ' }}</span>
          <span
            class="diff-line-copyable whitespace-pre-wrap break-all" :class="{ 'diff-line-copied': copiedKey === `row-${index}` }"
            :title="locale === 'vi' ? 'Click để copy dòng này' : 'Click to copy this line'"
            @pointerdown="onLinePointerDown"
            @click="onLineClick($event, `row-${index}`, row.type === 'add' || row.type === 'change' ? row.rightText : row.leftText)"
          >{{ row.type === 'add' ? row.rightText : row.type === 'change' ? `${row.leftText} → ${row.rightText}` : row.leftText }}</span>
        </div>
      </div>
      <UButton v-if="diff.rows.length > renderLimit" size="sm" variant="soft" @click="renderLimit += 1000">
        {{ L.showMore }} ({{ diff.rows.length - renderLimit }})
      </UButton>
    </ResultPanel>
    <ResultPanel
      v-for="extra in extraDiffs" :key="`extra-diff-${extra.version}`"
      :title="`${L.left} ↔ ${sideLabel(extra.version - 1)}`"
    >
      <p role="status" class="text-sm font-medium">
        <span class="text-green-700 dark:text-green-300">+{{ extra.diff.stats.added }} {{ L.added }}</span> ·
        <span class="text-red-700 dark:text-red-300">−{{ extra.diff.stats.removed }} {{ L.removed }}</span> ·
        <span class="text-amber-700 dark:text-amber-300">~{{ extra.diff.stats.changed }} {{ L.changed }}</span>
        <span v-if="copiedKey" role="status" class="ml-2 rounded bg-teal-600 px-1.5 py-0.5 text-xs font-normal text-white">{{ locale === 'vi' ? 'Đã copy dòng.' : 'Line copied.' }}</span>
      </p>
      <p v-if="extra.diff.stats.added + extra.diff.stats.removed + extra.diff.stats.changed === 0" class="text-sm">{{ L.noDiff }}</p>
      <div class="overflow-x-auto rounded-lg border border-neutral-200 font-mono text-sm dark:border-neutral-800">
        <div
          v-for="(row, index) in extra.diff.rows.slice(0, 1000)" :key="index"
          class="flex gap-3 px-3 py-0.5"
          :class="{
            'bg-red-50 dark:bg-red-950': row.type === 'remove',
            'bg-teal-50 dark:bg-teal-950': row.type === 'add',
            'bg-amber-50 dark:bg-amber-950': row.type === 'change',
          }"
        >
          <span class="w-10 shrink-0 text-right text-neutral-400">{{ row.leftLine ?? '' }}</span>
          <span class="w-10 shrink-0 text-right text-neutral-400">{{ row.rightLine ?? '' }}</span>
          <span class="w-4 shrink-0">{{ row.type === 'add' ? '+' : row.type === 'remove' ? '−' : row.type === 'change' ? '~' : ' ' }}</span>
          <span
            class="diff-line-copyable whitespace-pre-wrap break-all"
            :title="locale === 'vi' ? 'Click để copy dòng này' : 'Click to copy this line'"
            @pointerdown="onLinePointerDown"
            @click="onLineClick($event, `extra${extra.version}-row-${index}`, row.type === 'add' || row.type === 'change' ? row.rightText : row.leftText)"
          >{{ row.type === 'add' ? row.rightText : row.type === 'change' ? `${row.leftText} → ${row.rightText}` : row.leftText }}</span>
        </div>
      </div>
    </ResultPanel>
  </section>
</template>
