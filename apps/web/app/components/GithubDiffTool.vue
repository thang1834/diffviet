<script setup lang="ts">
// GitHub + public-URL diff (phase 4). GitHub content is fetched by the
// browser directly from raw.githubusercontent.com / api.github.com; an
// optional token lives only in sessionStorage and is sent only to
// GitHub, never to the DiffViet server. Public URLs go through the
// server /url-fetch endpoint (SSRF-guarded server-side) when the
// backend is enabled.
import { computeDiff } from '@diffviet/diff-core'
import type { DiffResult } from '@diffviet/diff-core'
import { extractChangedFiles, githubHeaders, parseGitHubUrl } from '../utils/github-url'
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
  intro: 'Dán link file GitHub (blob/raw), link commit hoặc pull request cho mỗi phía; trình duyệt tải nội dung thẳng từ GitHub. Hoặc dán URL công khai để máy chủ DiffViet tải hộ qua /url-fetch (có chống SSRF).',
  left: 'Phía trái (bản gốc)', right: 'Phía phải (bản mới)',
  githubLink: 'Link GitHub (blob / raw / commit / PR)',
  fetchGithub: 'Tải từ GitHub', pickFile: 'Chọn file đã thay đổi trong commit/PR này',
  loadFile: 'Nạp file đã chọn',
  publicUrl: 'URL công khai (qua máy chủ /url-fetch)',
  fetchUrl: 'Tải URL qua máy chủ',
  urlFetchDisabled: 'Máy chủ chưa bật nên /url-fetch chưa dùng được; tải từ GitHub ở trên vẫn chạy vì trình duyệt gọi thẳng GitHub.',
  token: 'Token GitHub (tuỳ chọn, cho repo riêng)',
  tokenNote: 'Token chỉ lưu trong sessionStorage của tab này (đóng tab là mất) và chỉ gửi thẳng tới api.github.com / raw.githubusercontent.com — không bao giờ gửi lên máy chủ DiffViet.',
  clearToken: 'Xoá token', tokenCleared: 'Đã xoá token khỏi sessionStorage.',
  badLink: 'Link không phải dạng GitHub blob/raw/commit/PR hợp lệ.',
  githubError: 'GitHub trả lỗi',
  loaded: 'Đã nạp nội dung',
  content: 'Nội dung (sửa được trước khi so sánh)',
  compare: 'So sánh hai phía', added: 'dòng thêm', removed: 'dòng xoá', changed: 'dòng sửa',
  noDiff: 'Không có khác biệt.', showMore: 'Hiện thêm dòng',
  mergeLink: 'Merge 3 chiều base/ours/theirs',
} : {
  title: 'Diff from GitHub / public URL',
  intro: 'Paste a GitHub file link (blob/raw), commit or pull request link per side; your browser fetches content directly from GitHub. Or paste a public URL for the DiffViet server to fetch via /url-fetch (SSRF-guarded).',
  left: 'Left side (original)', right: 'Right side (modified)',
  githubLink: 'GitHub link (blob / raw / commit / PR)',
  fetchGithub: 'Fetch from GitHub', pickFile: 'Pick a changed file from this commit/PR',
  loadFile: 'Load selected file',
  publicUrl: 'Public URL (via server /url-fetch)',
  fetchUrl: 'Fetch URL via server',
  urlFetchDisabled: 'The server is not enabled, so /url-fetch is unavailable; GitHub fetching above still works because the browser calls GitHub directly.',
  token: 'GitHub token (optional, for private repos)',
  tokenNote: 'The token is kept only in this tab sessionStorage (gone when the tab closes) and sent only to api.github.com / raw.githubusercontent.com — never to the DiffViet server.',
  clearToken: 'Clear token', tokenCleared: 'Token removed from sessionStorage.',
  badLink: 'This is not a valid GitHub blob/raw/commit/PR link.',
  githubError: 'GitHub returned an error',
  loaded: 'Content loaded',
  content: 'Content (editable before comparing)',
  compare: 'Compare both sides', added: 'added', removed: 'removed', changed: 'changed',
  noDiff: 'No differences.', showMore: 'Show more rows',
  mergeLink: '3-way merge base/ours/theirs',
})

type Side = 'left' | 'right'
const githubLinks = reactive<Record<Side, string>>({ left: '', right: '' })
const publicUrls = reactive<Record<Side, string>>({ left: '', right: '' })
const contents = reactive<Record<Side, string>>({ left: '', right: '' })
const sourceInfo = reactive<Record<Side, string>>({ left: '', right: '' })
const changedFiles = reactive<Record<Side, GitHubChangedFile[]>>({ left: [], right: [] })
const pickedFile = reactive<Record<Side, string>>({ left: '', right: '' })
const errors = reactive<Record<Side, string>>({ left: '', right: '' })
const busy = ref('')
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

async function fetchGithub(side: Side) {
  errors[side] = ''
  changedFiles[side] = []
  const link = parseGitHubUrl(githubLinks[side])
  if (!link) {
    errors[side] = L.value.badLink
    return
  }
  busy.value = `github-${side}`
  try {
    if (link.kind === 'file') {
      // With a token, go through api.github.com contents (private repos);
      // without, raw.githubusercontent.com is enough for public repos.
      const url = token.value.trim() && link.apiContentsUrl ? link.apiContentsUrl : link.rawUrl!
      contents[side] = await githubFetchText(url, !!token.value.trim())
      sourceInfo[side] = `${link.owner}/${link.repo}@${link.ref} · ${link.path}`
      diff.value = null
    } else {
      const response = await fetch(link.apiFilesUrl!, { headers: githubHeaders(token.value, false) })
      if (!response.ok) throw new Error(`${L.value.githubError} HTTP ${response.status}`)
      changedFiles[side] = extractChangedFiles(await response.json())
      pickedFile[side] = changedFiles[side][0]?.rawUrl ?? ''
      sourceInfo[side] = `${link.owner}/${link.repo} · ${link.kind} ${link.id} · ${changedFiles[side].length} files`
    }
  } catch (err) {
    errors[side] = err instanceof Error ? err.message : String(err)
  } finally {
    busy.value = ''
  }
}

async function loadPickedFile(side: Side) {
  if (!pickedFile[side]) return
  errors[side] = ''
  busy.value = `github-${side}`
  try {
    contents[side] = await githubFetchText(pickedFile[side], false)
    const file = changedFiles[side].find(item => item.rawUrl === pickedFile[side])
    if (file) sourceInfo[side] = file.filename
    diff.value = null
  } catch (err) {
    errors[side] = err instanceof Error ? err.message : String(err)
  } finally {
    busy.value = ''
  }
}

async function fetchPublicUrl(side: Side) {
  errors[side] = ''
  busy.value = `url-${side}`
  try {
    const data = await api.request<{ content: string, contentType?: string, size?: number, finalUrl?: string }>(
      '/url-fetch',
      { method: 'POST', body: { url: publicUrls[side].trim() } },
    )
    contents[side] = data.content ?? ''
    sourceInfo[side] = [data.finalUrl, data.contentType, data.size !== undefined ? `${data.size} B` : '']
      .filter(Boolean).join(' · ')
    diff.value = null
  } catch (err) {
    // Includes server SSRF rejections, shown verbatim/translated.
    errors[side] = translateApiError(err, locale.value)
  } finally {
    busy.value = ''
  }
}

function compare() {
  diff.value = computeDiff(contents.left, contents.right, { granularity: 'line' })
  renderLimit.value = 1000
}

const visibleRows = computed(() => diff.value ? diff.value.rows.slice(0, renderLimit.value) : [])
</script>

<template>
  <section class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold">{{ L.title }}</h1>
      <p class="mt-1 max-w-3xl text-sm text-neutral-600 dark:text-neutral-300">{{ L.intro }}</p>
      <p class="mt-2 text-sm">
        <NuxtLink :to="`${prefix}/merge`" class="underline">{{ L.mergeLink }}</NuxtLink>
      </p>
    </div>

    <section class="space-y-2 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
      <label class="block max-w-xl text-sm">{{ L.token }}
        <input
          v-model="token" type="password" autocomplete="off" spellcheck="false"
          :class="`${inputCls} font-mono text-xs`" @input="saveToken"
        >
      </label>
      <p class="max-w-3xl text-xs text-neutral-500">{{ L.tokenNote }}</p>
      <div class="flex items-center gap-2">
        <IconBtn icon="trash" danger :disabled="!token" :label="L.clearToken" @click="clearToken" />
        <span v-if="tokenNotice" role="status" class="text-sm">{{ tokenNotice }}</span>
      </div>
    </section>

    <p v-if="!api.enabled.value" role="status" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
      {{ L.urlFetchDisabled }}
    </p>

    <div class="grid gap-4 lg:grid-cols-2">
      <section v-for="side in (['left', 'right'] as const)" :key="side" class="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 class="font-semibold">{{ side === 'left' ? L.left : L.right }}</h2>
        <form class="space-y-2" @submit.prevent="fetchGithub(side)">
          <label class="block text-sm">{{ L.githubLink }}
            <input
              v-model="githubLinks[side]" type="url" spellcheck="false"
              placeholder="https://github.com/owner/repo/blob/main/path/file.txt" :class="inputCls"
            >
          </label>
          <IconBtn type="submit" icon="cloud-download" primary :loading="busy === `github-${side}`" :disabled="!githubLinks[side].trim()" :label="L.fetchGithub" :text="L.fetchGithub" />
        </form>
        <div v-if="changedFiles[side].length" class="space-y-2">
          <label class="block text-sm">{{ L.pickFile }}
            <select v-model="pickedFile[side]" :class="inputCls">
              <option v-for="file in changedFiles[side]" :key="file.rawUrl" :value="file.rawUrl">
                {{ file.filename }}{{ file.status ? ` (${file.status})` : '' }}
              </option>
            </select>
          </label>
          <IconBtn icon="download" :loading="busy === `github-${side}`" :label="L.loadFile" @click="loadPickedFile(side)" />
        </div>
        <form class="space-y-2" @submit.prevent="fetchPublicUrl(side)">
          <label class="block text-sm">{{ L.publicUrl }}
            <input v-model="publicUrls[side]" type="url" spellcheck="false" placeholder="https://example.com/file.txt" :class="inputCls">
          </label>
          <IconBtn
            type="submit" icon="cloud-download" :loading="busy === `url-${side}`"
            :disabled="!api.enabled.value || !publicUrls[side].trim()" :label="L.fetchUrl" :text="L.fetchUrl"
          />
        </form>
        <p v-if="sourceInfo[side]" role="status" class="break-all text-sm text-teal-800 dark:text-teal-200">
          {{ L.loaded }}: {{ sourceInfo[side] }}
        </p>
        <p v-if="errors[side]" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
          {{ errors[side] }}
        </p>
        <EditorPane v-model="contents[side]" :label="L.content" :vi="locale === 'vi'" />
      </section>
    </div>

    <IconBtn icon="compare" primary :disabled="!contents.left && !contents.right" :label="L.compare" :text="L.compare" @click="compare" />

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
  </section>
</template>
