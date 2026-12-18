<script setup lang="ts">
// Link import modal (Walter 18/12): opened from the link icon on a
// DiffTool pane. One URL field — GitHub blob/raw/commit/PR links are
// fetched by the browser directly from GitHub, public URLs via the
// server /url-fetch when enabled. Pasting auto-loads (debounced);
// commit/PR links show a changed-file picker. The optional GitHub
// token lives only in sessionStorage and is sent only to GitHub.
import type { GitHubChangedFile } from '../utils/github-url'
import { fetchChangedFile, fetchDiffLink, GITHUB_TOKEN_KEY, LinkFetchError } from '../utils/link-fetch'
import { translateApiError } from '../composables/useApi'

const props = defineProps<{
  /** Pane label shown in the title, e.g. "Bản gốc". */
  label: string
  vi?: boolean
}>()

const emit = defineEmits<{
  close: []
  loaded: [payload: { text: string, name: string, sourceInfo: string }]
}>()

const { locale } = useLocale()
const api = useApi()
const vi = computed(() => props.vi ?? locale.value === 'vi')

const L = computed(() => vi.value ? {
  title: `Nhập từ link — ${props.label}`,
  link: 'Link GitHub (blob / raw / commit / PR) hoặc URL công khai',
  pickFile: 'Chọn file đã thay đổi trong commit/PR này',
  urlFetchDisabled: 'URL công khai cần máy chủ DiffViet tải hộ (/url-fetch) nhưng máy chủ chưa bật ở bản này. Hãy dán link GitHub blob/raw thay thế — trình duyệt tải thẳng từ GitHub.',
  loading: 'Đang tải…',
  fetchNow: 'Tải / tải lại nội dung từ link',
  token: 'Token GitHub (tuỳ chọn, cho repo riêng)',
  tokenNote: 'Token chỉ lưu trong sessionStorage của tab này (đóng tab là mất) và chỉ gửi thẳng tới api.github.com / raw.githubusercontent.com — không bao giờ gửi lên máy chủ DiffViet.',
  clearToken: 'Xoá token', tokenCleared: 'Đã xoá token khỏi sessionStorage.',
  badLink: 'Link chưa hợp lệ: dán link GitHub (blob/raw/commit/PR) hoặc URL công khai bắt đầu bằng https://.',
  githubError: 'GitHub trả lỗi',
  loaded: 'Đã nạp nội dung',
  close: 'Đóng',
} : {
  title: `Import from link — ${props.label}`,
  link: 'GitHub link (blob / raw / commit / PR) or public URL',
  pickFile: 'Pick a changed file from this commit/PR',
  urlFetchDisabled: 'Public URLs need the DiffViet server to fetch them (/url-fetch), which is not enabled in this build. Paste a GitHub blob/raw link instead — your browser fetches it directly from GitHub.',
  loading: 'Loading…',
  fetchNow: 'Fetch / reload content from link',
  token: 'GitHub token (optional, for private repos)',
  tokenNote: 'The token is kept only in this tab sessionStorage (gone when the tab closes) and sent only to api.github.com / raw.githubusercontent.com — never to the DiffViet server.',
  clearToken: 'Clear token', tokenCleared: 'Token removed from sessionStorage.',
  badLink: 'Not a usable link yet: paste a GitHub link (blob/raw/commit/PR) or a public https:// URL.',
  githubError: 'GitHub returned an error',
  loaded: 'Content loaded',
  close: 'Close',
})

const link = ref('')
const token = ref('')
const tokenNotice = ref('')
const busy = ref(false)
const error = ref('')
const loadedInfo = ref('')
const changedFiles = ref<GitHubChangedFile[]>([])
const pickedFile = ref('')

const inputCls = 'mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700'

let fetchTimer: ReturnType<typeof setTimeout> | null = null
let closeTimer: ReturnType<typeof setTimeout> | null = null
let fetchSeq = 0
let lastFetchedLink = ''

onMounted(() => {
  try {
    token.value = sessionStorage.getItem(GITHUB_TOKEN_KEY) ?? ''
  } catch { /* sessionStorage may be unavailable */ }
  window.addEventListener('keydown', onKeydown, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  if (fetchTimer) clearTimeout(fetchTimer)
  if (closeTimer) clearTimeout(closeTimer)
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('close')
  }
}

function saveToken() {
  tokenNotice.value = ''
  try {
    if (token.value.trim()) sessionStorage.setItem(GITHUB_TOKEN_KEY, token.value.trim())
    else sessionStorage.removeItem(GITHUB_TOKEN_KEY)
  } catch { /* best effort */ }
}

function clearToken() {
  token.value = ''
  try {
    sessionStorage.removeItem(GITHUB_TOKEN_KEY)
  } catch { /* best effort */ }
  tokenNotice.value = L.value.tokenCleared
}

function showError(err: unknown) {
  if (err instanceof LinkFetchError) {
    if (err.code === 'bad-link') error.value = L.value.badLink
    else if (err.code === 'url-fetch-disabled') error.value = L.value.urlFetchDisabled
    else if (err.code === 'github-http') error.value = `${L.value.githubError} HTTP ${err.status}`
    else error.value = translateApiError(err.cause ?? err, locale.value)
  } else {
    error.value = err instanceof Error ? err.message : String(err)
  }
}

/** Typing/pasting a link loads it automatically (debounced); Enter or
 *  the download icon loads immediately. */
function onLinkInput() {
  error.value = ''
  loadedInfo.value = ''
  if (fetchTimer) clearTimeout(fetchTimer)
  if (!link.value.trim()) {
    changedFiles.value = []
    lastFetchedLink = ''
    fetchSeq++
    busy.value = false
    return
  }
  fetchTimer = setTimeout(() => loadLink(), 700)
}

function loadLinkNow() {
  if (fetchTimer) clearTimeout(fetchTimer)
  loadLink(true)
}

async function loadLink(force = false) {
  const raw = link.value.trim()
  if (!raw) return
  if (!force && raw === lastFetchedLink) return
  error.value = ''
  loadedInfo.value = ''
  changedFiles.value = []
  const seq = ++fetchSeq
  busy.value = true
  try {
    const result = await fetchDiffLink(raw, token.value, {
      fetchPublic: api.enabled.value
        ? url => api.request('/url-fetch', { method: 'POST', body: { url } })
        : null,
    })
    if (seq !== fetchSeq) return
    lastFetchedLink = raw
    if (result.type === 'content') {
      emit('loaded', result)
      loadedInfo.value = result.sourceInfo
      // Direct file/public link: brief "loaded" confirmation, then close.
      closeTimer = setTimeout(() => emit('close'), 800)
    } else {
      changedFiles.value = result.files
      pickedFile.value = result.files[0]?.rawUrl ?? ''
      loadedInfo.value = result.sourceInfo
      if (pickedFile.value) await loadPickedFile(seq)
    }
  } catch (err) {
    if (seq === fetchSeq) showError(err)
  } finally {
    if (seq === fetchSeq) busy.value = false
  }
}

async function loadPickedFile(seq = ++fetchSeq) {
  const file = changedFiles.value.find(item => item.rawUrl === pickedFile.value)
  if (!file) return
  error.value = ''
  busy.value = true
  try {
    const result = await fetchChangedFile(file, token.value)
    if (seq !== fetchSeq) return
    emit('loaded', result)
    loadedInfo.value = result.sourceInfo
    // Stay open so another changed file can be picked.
  } catch (err) {
    if (seq === fetchSeq) showError(err)
  } finally {
    if (seq === fetchSeq) busy.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-[60] flex items-start justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
      @click.self="emit('close')"
    >
      <div
        role="dialog" aria-modal="true" :aria-label="L.title"
        class="mt-[8vh] w-full min-w-0 max-w-xl overflow-x-hidden rounded-xl bg-white shadow-2xl ring-1 ring-neutral-200 dark:bg-neutral-900 dark:ring-neutral-700"
      >
        <div class="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-700">
          <h2 class="font-semibold">{{ L.title }}</h2>
          <button
            type="button"
            class="shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            :title="`${L.close} (Esc)`" :aria-label="L.close"
            @click="emit('close')"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>
        </div>
        <div class="space-y-3 px-4 py-4">
          <form @submit.prevent="loadLinkNow">
            <label class="block text-sm">{{ L.link }}</label>
            <div class="relative mt-1">
              <input
                v-model="link" type="text" inputmode="url" spellcheck="false" autofocus :aria-label="L.link"
                placeholder="https://github.com/owner/repo/blob/main/path/file.txt"
                class="w-full rounded-md border border-neutral-300 bg-transparent py-2 pr-11 pl-3 dark:border-neutral-700"
                @input="onLinkInput"
              >
              <span class="absolute top-1/2 right-1 -translate-y-1/2">
                <IconBtn
                  type="submit" icon="download" :loading="busy"
                  :disabled="!link.trim()" :label="L.fetchNow"
                />
              </span>
            </div>
          </form>
          <p v-if="busy" role="status" class="text-sm text-neutral-500">{{ L.loading }}</p>
          <div v-if="changedFiles.length" class="space-y-2">
            <label class="block text-sm">{{ L.pickFile }}
              <select v-model="pickedFile" :class="inputCls" @change="loadPickedFile()">
                <option v-for="file in changedFiles" :key="file.rawUrl" :value="file.rawUrl">
                  {{ file.filename }}{{ file.status ? ` (${file.status})` : '' }}
                </option>
              </select>
            </label>
          </div>
          <p v-if="loadedInfo && !busy" role="status" class="break-all text-sm text-teal-800 dark:text-teal-200">
            {{ L.loaded }}: {{ loadedInfo }}
          </p>
          <p v-if="error" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
            {{ error }}
          </p>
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
</template>
