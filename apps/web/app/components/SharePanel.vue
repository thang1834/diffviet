<script setup lang="ts">
// Public share viewer (phase 3). The decryption key comes from the URL
// fragment (#k=...); the server only returns the encrypted blob. Comments
// are encrypted with the same key, so the server cannot read them either.
import { computeDiff } from '@diffviet/diff-core'
import type { DiffResult } from '@diffviet/diff-core'
import { decryptComment, decryptSharePayload, encryptComment, importShareKey } from '../utils/crypto-share'
import type { SharePayload } from '../utils/crypto-share'
import { ApiError, asArray, translateApiError } from '../composables/useApi'

const props = defineProps<{ shareId: string }>()
const { locale, prefix } = useLocale()
const api = useApi()

interface ShareResponse {
  id: string
  encryptedBlob: string
  blobFormatVersion?: number
  expiresAt?: string | null
  viewCount?: number
  maxViews?: number | null
  passwordProtected?: boolean
  title?: string | null
}

interface CommentItem {
  id: string
  encryptedBody: string
  lineSide: 'left' | 'right'
  lineNumber: number
  authorName?: string | null
  createdAt?: string
  body?: string
  decryptError?: boolean
}

const phase = ref<'loading' | 'need-password' | 'ready' | 'error'>('loading')
const error = ref('')
const sharePassword = ref('')
const meta = ref<ShareResponse | null>(null)
const payload = ref<SharePayload | null>(null)
const diff = ref<DiffResult | null>(null)
const renderLimit = ref(1500)
const comments = ref<CommentItem[]>([])
const commentError = ref('')
const commentSide = ref<'left' | 'right'>('right')
const commentLine = ref(1)
const commentAuthor = ref('')
const commentBody = ref('')
const busy = ref(false)
const resultExpanded = ref(false)
const { copiedKey, onLinePointerDown, onLineClick } = useLineCopy()
let shareKey: CryptoKey | null = null

const L = computed(() => locale.value === 'vi' ? {
  title: 'Diff được chia sẻ',
  loading: 'Đang tải và giải mã trên trình duyệt của bạn…',
  disabled: 'Máy chủ tài khoản chưa bật nên không mở được link dạng này. Diff miễn phí vẫn dùng bình thường.',
  missingKey: 'Link thiếu khoá giải mã (phần #k=... ở cuối link). Hãy xin người gửi link đầy đủ — máy chủ không có khoá nên không khôi phục giúp được.',
  badKey: 'Khoá trong link không giải mã được nội dung (link có thể đã bị cắt ngắn khi sao chép). Hãy xin link đầy đủ.',
  passwordPrompt: 'Link này được đặt mật khẩu. Nhập mật khẩu người gửi đã cho bạn:',
  open: 'Mở link',
  expires: 'Hết hạn',
  views: 'lượt xem',
  added: 'dòng thêm', removed: 'dòng xoá', changed: 'dòng sửa',
  left: 'Bản gốc', right: 'Bản mới',
  showMore: 'Hiện thêm dòng',
  comments: 'Bình luận theo dòng',
  commentsNote: 'Bình luận được mã hoá bằng cùng khoá của link; máy chủ không đọc được. Bấm vào số dòng để chọn dòng bình luận.',
  side: 'Phía', line: 'Dòng', author: 'Tên hiển thị (tuỳ chọn)', body: 'Nội dung bình luận',
  send: 'Gửi bình luận', delete: 'Xoá',
  undecryptable: '(không giải mã được bình luận này)',
  freeDiff: 'So sánh diff miễn phí của bạn',
} : {
  title: 'Shared diff',
  loading: 'Loading and decrypting in your browser…',
  disabled: 'The account server is not enabled, so this link type cannot be opened. The free diff still works.',
  missingKey: 'This link is missing its decryption key (the #k=... part at the end). Ask the sender for the full link — the server has no key and cannot recover it.',
  badKey: 'The key in this link cannot decrypt the content (the link may have been truncated while copying). Ask for the full link.',
  passwordPrompt: 'This link is password-protected. Enter the password the sender gave you:',
  open: 'Open link',
  expires: 'Expires',
  views: 'views',
  added: 'added', removed: 'removed', changed: 'changed',
  left: 'Original', right: 'Modified',
  showMore: 'Show more rows',
  comments: 'Line comments',
  commentsNote: 'Comments are encrypted with the same link key; the server cannot read them. Click a line number to pick the line to comment on.',
  side: 'Side', line: 'Line', author: 'Display name (optional)', body: 'Comment',
  send: 'Send comment', delete: 'Delete',
  undecryptable: '(could not decrypt this comment)',
  freeDiff: 'Compare your own diff for free',
})

function fragmentKey(): string | null {
  const match = location.hash.match(/[#&]k=([^&]+)/)
  return match ? decodeURIComponent(match[1]!) : null
}

async function load(password?: string) {
  phase.value = 'loading'
  error.value = ''
  if (!api.enabled.value) {
    phase.value = 'error'
    error.value = L.value.disabled
    return
  }
  const keyB64 = fragmentKey()
  if (!keyB64) {
    phase.value = 'error'
    error.value = L.value.missingKey
    return
  }
  try {
    shareKey = await importShareKey(keyB64)
  } catch {
    phase.value = 'error'
    error.value = L.value.badKey
    return
  }
  try {
    const data = await api.request<ShareResponse>(`/shares/${encodeURIComponent(props.shareId)}`, {
      headers: password ? { 'X-Share-Password': password } : {},
    })
    meta.value = data
    try {
      payload.value = await decryptSharePayload(shareKey, data.encryptedBlob)
    } catch {
      phase.value = 'error'
      error.value = L.value.badKey
      return
    }
    diff.value = computeDiff(payload.value.left, payload.value.right, { granularity: 'word' })
    phase.value = 'ready'
    await loadComments()
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      phase.value = 'need-password'
      if (password) error.value = translateApiError(err, locale.value)
      return
    }
    phase.value = 'error'
    error.value = translateApiError(err, locale.value)
  }
}

async function loadComments() {
  if (!shareKey) return
  commentError.value = ''
  try {
    const data = await api.request(`/shares/${encodeURIComponent(props.shareId)}/comments`, {
      headers: sharePassword.value ? { 'X-Share-Password': sharePassword.value } : {},
    })
    const items = asArray<CommentItem>(data, ['comments', 'items'])
    comments.value = await Promise.all(items.map(async (item) => {
      try {
        const decrypted = await decryptComment(shareKey!, item.encryptedBody)
        return { ...item, body: decrypted.body }
      } catch {
        return { ...item, decryptError: true }
      }
    }))
  } catch (err) {
    commentError.value = translateApiError(err, locale.value)
  }
}

async function sendComment() {
  if (!shareKey || !commentBody.value.trim()) return
  busy.value = true
  commentError.value = ''
  try {
    await api.request(`/shares/${encodeURIComponent(props.shareId)}/comments`, {
      method: 'POST',
      headers: sharePassword.value ? { 'X-Share-Password': sharePassword.value } : {},
      body: {
        encryptedBody: await encryptComment(shareKey, commentBody.value.trim()),
        lineSide: commentSide.value,
        lineNumber: commentLine.value,
        ...(commentAuthor.value.trim() ? { authorName: commentAuthor.value.trim() } : {}),
      },
    })
    commentBody.value = ''
    await loadComments()
  } catch (err) {
    commentError.value = translateApiError(err, locale.value)
  } finally {
    busy.value = false
  }
}

async function deleteComment(id: string) {
  commentError.value = ''
  try {
    await api.request(`/shares/${encodeURIComponent(props.shareId)}/comments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: sharePassword.value ? { 'X-Share-Password': sharePassword.value } : {},
    })
    await loadComments()
  } catch (err) {
    commentError.value = translateApiError(err, locale.value)
  }
}

function pickLine(side: 'left' | 'right', line: number | null) {
  if (line === null) return
  commentSide.value = side
  commentLine.value = line
}

onMounted(() => { load() })
</script>

<template>
  <section class="space-y-4">
    <h1 class="text-2xl font-bold">{{ meta?.title || L.title }}</h1>
    <p v-if="phase === 'loading'" role="status">{{ L.loading }}</p>

    <form v-else-if="phase === 'need-password'" class="max-w-md space-y-3" @submit.prevent="load(sharePassword)">
      <p>{{ L.passwordPrompt }}</p>
      <input v-model="sharePassword" type="password" autocomplete="off" class="w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
      <IconBtn type="submit" icon="unlock" primary :label="L.open" :text="L.open" />
      <p v-if="error" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ error }}</p>
    </form>

    <div v-else-if="phase === 'error'" class="space-y-3">
      <p role="alert" class="rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950 dark:text-red-200">{{ error }}</p>
      <NuxtLink :to="prefix || '/'" class="underline">{{ L.freeDiff }}</NuxtLink>
    </div>

    <template v-else-if="payload && diff">
      <ResultPanel :title="locale === 'vi' ? 'Kết quả so sánh' : 'Comparison result'">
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
      <p class="flex flex-wrap gap-3 text-sm text-neutral-600 dark:text-neutral-300">
        <span><strong class="text-green-700 dark:text-green-300">+{{ diff.stats.added }}</strong> {{ L.added }}</span>
        <span><strong class="text-red-700 dark:text-red-300">−{{ diff.stats.removed }}</strong> {{ L.removed }}</span>
        <span class="text-amber-700 dark:text-amber-300"><strong>~{{ diff.stats.changed }}</strong> {{ L.changed }}</span>
        <span v-if="meta?.expiresAt">{{ L.expires }}: {{ new Date(meta.expiresAt).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US') }}</span>
        <span v-if="meta?.viewCount !== undefined">{{ meta.viewCount }}{{ meta.maxViews ? `/${meta.maxViews}` : '' }} {{ L.views }}</span>
      </p>

      <div class="flex items-center justify-between gap-2">
        <span v-if="copiedKey" role="status" class="rounded bg-teal-600 px-1.5 py-0.5 text-xs text-white">{{ locale === 'vi' ? 'Đã copy dòng.' : 'Line copied.' }}</span>
        <span v-else class="text-xs text-neutral-500">{{ locale === 'vi' ? 'Click vào dòng để copy · bấm số dòng để bình luận' : 'Click a line to copy · click a line number to comment' }}</span>
      </div>
      <div
        class="overflow-auto rounded-lg border border-neutral-200 font-mono text-[13px] leading-6 dark:border-neutral-800"
        :class="resultExpanded ? 'fixed inset-0 z-50 bg-white p-4 dark:bg-neutral-950' : ''"
        :style="resultExpanded ? '' : 'max-height: 70vh'"
      >
        <div class="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem_minmax(0,1fr)] border-b border-neutral-200 bg-neutral-50 font-sans text-xs font-medium dark:border-neutral-800 dark:bg-neutral-900">
          <span /><span class="px-2 py-1">{{ payload.leftName || L.left }}</span>
          <span /><span class="px-2 py-1">{{ payload.rightName || L.right }}</span>
        </div>
        <div v-for="(row, index) in diff.rows.slice(0, renderLimit)" :key="index" class="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem_minmax(0,1fr)]">
          <button class="select-none px-1 text-right text-neutral-500 hover:underline" :disabled="row.leftLine === null" @click="pickLine('left', row.leftLine)">{{ row.leftLine ?? '' }}</button>
          <span
            class="diff-line-copyable whitespace-pre-wrap break-all px-2"
            :class="[row.type === 'remove' ? 'diff-row-remove' : row.type === 'change' ? 'diff-row-change-left' : '', copiedKey === `${index}-left` ? 'diff-line-copied' : '']"
            :title="row.leftText !== null ? (locale === 'vi' ? 'Click để copy dòng này' : 'Click to copy this line') : undefined"
            @pointerdown="onLinePointerDown" @click="onLineClick($event, `${index}-left`, row.leftText)"
          >{{ row.leftText ?? '' }}</span>
          <button class="select-none px-1 text-right text-neutral-500 hover:underline" :disabled="row.rightLine === null" @click="pickLine('right', row.rightLine)">{{ row.rightLine ?? '' }}</button>
          <span
            class="diff-line-copyable whitespace-pre-wrap break-all px-2"
            :class="[row.type === 'add' ? 'diff-row-add' : row.type === 'change' ? 'diff-row-change-right' : '', copiedKey === `${index}-right` ? 'diff-line-copied' : '']"
            :title="row.rightText !== null ? (locale === 'vi' ? 'Click để copy dòng này' : 'Click to copy this line') : undefined"
            @pointerdown="onLinePointerDown" @click="onLineClick($event, `${index}-right`, row.rightText)"
          >{{ row.rightText ?? '' }}</span>
        </div>
      </div>
      <UButton v-if="diff.rows.length > renderLimit" size="sm" variant="soft" @click="renderLimit += 1500">
        {{ L.showMore }} ({{ diff.rows.length - renderLimit }})
      </UButton>
      </ResultPanel>

      <section class="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800" :aria-label="L.comments">
        <h2 class="font-semibold">{{ L.comments }} ({{ comments.length }})</h2>
        <p class="text-sm text-neutral-600 dark:text-neutral-300">{{ L.commentsNote }}</p>
        <div v-for="comment in comments" :key="comment.id" class="flex flex-wrap items-start gap-2 border-b border-neutral-100 pb-2 text-sm dark:border-neutral-800">
          <span class="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs dark:bg-neutral-800">
            {{ comment.lineSide === 'left' ? L.left : L.right }} · {{ L.line }} {{ comment.lineNumber }}
          </span>
          <span v-if="comment.authorName" class="font-medium">{{ comment.authorName }}</span>
          <span class="min-w-0 flex-1 whitespace-pre-wrap">{{ comment.decryptError ? L.undecryptable : comment.body }}</span>
          <IconBtn icon="trash" danger :label="L.delete" @click="deleteComment(comment.id)" />
        </div>
        <div class="grid gap-3 sm:grid-cols-[auto_auto_1fr]">
          <label class="text-sm">{{ L.side }}
            <select v-model="commentSide" class="ml-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 dark:border-neutral-700">
              <option value="left">{{ L.left }}</option>
              <option value="right">{{ L.right }}</option>
            </select>
          </label>
          <label class="text-sm">{{ L.line }}
            <input v-model.number="commentLine" type="number" min="1" class="ml-1 w-20 rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 dark:border-neutral-700">
          </label>
          <label class="text-sm">{{ L.author }}
            <input v-model="commentAuthor" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 dark:border-neutral-700">
          </label>
        </div>
        <label class="block text-sm">{{ L.body }}
          <textarea v-model="commentBody" rows="3" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent p-2 dark:border-neutral-700" />
        </label>
        <IconBtn icon="send" primary :loading="busy" :disabled="!commentBody.trim()" :label="L.send" @click="sendComment" />
        <p v-if="commentError" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ commentError }}</p>
      </section>
    </template>
  </section>
</template>
