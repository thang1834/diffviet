<script setup lang="ts">
// Create an encrypted share link (phase 3). Content is encrypted in the
// browser with a fresh AES-GCM key; the server stores only the blob and
// the key travels in the URL fragment (#k=...), never to the server.
import { encryptSharePayload, generateShareKey } from '../utils/crypto-share'
import { translateApiError } from '../composables/useApi'

const props = withDefaults(defineProps<{
  initialLeft?: string
  initialRight?: string
  initialLeftName?: string
  initialRightName?: string
  formatKind?: string
}>(), { initialLeft: '', initialRight: '', initialLeftName: '', initialRightName: '', formatKind: 'text' })

const { locale, prefix } = useLocale()
useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] })
const base = useRuntimeConfig().app.baseURL.replace(/\/$/, '')
const api = useApi()
const { ensureLoaded, state } = useAccount()

const left = ref(props.initialLeft)
const right = ref(props.initialRight)
const title = ref('')
const expiresInDays = ref(7)
const password = ref('')
const maxViews = ref<number | null>(null)
const busy = ref(false)
const error = ref('')
const createdUrl = ref('')
const copied = ref(false)

const L = computed(() => locale.value === 'vi' ? {
  heading: 'Tạo link chia sẻ mã hoá',
  note: 'Nội dung được mã hoá ngay trong trình duyệt; máy chủ chỉ giữ bản mã, khoá nằm trong phần #k= của link và không gửi lên máy chủ. Ai có link (và mật khẩu nếu đặt) đều đọc được — hãy gửi qua kênh bạn tin cậy.',
  disabled: 'Máy chủ tài khoản chưa bật nên chưa tạo được link dạng này. Bạn vẫn dùng được nút “Chia sẻ qua link” fragment cũ, hoặc diff miễn phí như thường.',
  needLogin: 'Cần đăng nhập để tạo link chia sẻ lưu trên máy chủ.',
  goAccount: 'Tới trang Tài khoản',
  title: 'Tiêu đề (tuỳ chọn, máy chủ nhìn thấy tiêu đề này)',
  expires: 'Hết hạn sau (ngày)',
  expiresNote: 'Mặc định 7 ngày là giả định tạm thời, chưa chốt chính sách.',
  password: 'Mật khẩu link (tuỳ chọn)',
  maxViews: 'Số lượt xem tối đa (tuỳ chọn)',
  create: 'Tạo link',
  creating: 'Đang mã hoá & tạo…',
  copy: 'Copy link',
  copied: 'Đã copy. Lưu ý: khoá chỉ nằm trong link này — mất link là không khôi phục được nội dung.',
  empty: 'Hãy nhập nội dung ít nhất một phía.',
  left: 'Bản gốc',
  right: 'Bản mới',
} : {
  heading: 'Create an encrypted share link',
  note: 'Content is encrypted in your browser; the server stores only ciphertext and the key lives in the #k= fragment, never sent to the server. Anyone with the link (and password, if set) can read it — send it over a channel you trust.',
  disabled: 'The account server is not enabled, so this link type is unavailable. The existing fragment share link and the free diff still work.',
  needLogin: 'Sign in to create a server-stored share link.',
  goAccount: 'Go to Account',
  title: 'Title (optional, visible to the server)',
  expires: 'Expires in (days)',
  expiresNote: 'The 7-day default is a temporary assumption; policy is not finalised.',
  password: 'Link password (optional)',
  maxViews: 'Max views (optional)',
  create: 'Create link',
  creating: 'Encrypting & creating…',
  copy: 'Copy link',
  copied: 'Copied. Note: the key exists only in this link — losing it means the content cannot be recovered.',
  empty: 'Enter content on at least one side.',
  left: 'Original',
  right: 'Modified',
})

onMounted(() => { ensureLoaded() })

async function create() {
  error.value = ''
  createdUrl.value = ''
  copied.value = false
  if (!left.value && !right.value) {
    error.value = L.value.empty
    return
  }
  busy.value = true
  try {
    const { key, keyB64url } = await generateShareKey()
    const encryptedBlob = await encryptSharePayload(key, {
      left: left.value,
      right: right.value,
      leftName: props.initialLeftName || undefined,
      rightName: props.initialRightName || undefined,
      formatKind: props.formatKind,
      createdAt: new Date().toISOString(),
    })
    const result = await api.request<{ id: string }>('/shares', {
      method: 'POST',
      body: {
        encryptedBlob,
        blobFormatVersion: 1,
        ...(title.value.trim() ? { title: title.value.trim() } : {}),
        ...(expiresInDays.value > 0 ? { expiresInDays: expiresInDays.value } : {}),
        ...(password.value ? { password: password.value } : {}),
        ...(maxViews.value && maxViews.value > 0 ? { maxViews: maxViews.value } : {}),
      },
    })
    createdUrl.value = `${location.origin}${base}${prefix.value}/s/${result.id}#k=${keyB64url}`
  } catch (err) {
    error.value = translateApiError(err, locale.value)
  } finally {
    busy.value = false
  }
}

async function copyUrl() {
  await navigator.clipboard.writeText(createdUrl.value)
  copied.value = true
}
</script>

<template>
  <section class="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800" :aria-label="L.heading">
    <h3 class="font-semibold">{{ L.heading }}</h3>
    <p class="text-sm text-neutral-600 dark:text-neutral-300">{{ L.note }}</p>
    <p v-if="!api.enabled.value" role="status" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
      {{ L.disabled }}
    </p>
    <p v-else-if="state.status === 'guest'" role="status" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
      {{ L.needLogin }}
      <NuxtLink :to="`${prefix}/account`" class="font-medium underline">{{ L.goAccount }}</NuxtLink>
    </p>
    <template v-else>
      <div class="grid gap-3 lg:grid-cols-2">
        <label class="text-sm">{{ L.left }}
          <textarea v-model="left" rows="8" spellcheck="false" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent p-2 font-mono text-sm dark:border-neutral-700" />
        </label>
        <label class="text-sm">{{ L.right }}
          <textarea v-model="right" rows="8" spellcheck="false" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent p-2 font-mono text-sm dark:border-neutral-700" />
        </label>
      </div>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label class="text-sm sm:col-span-2">{{ L.title }}
          <input v-model="title" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 dark:border-neutral-700">
        </label>
        <label class="text-sm">{{ L.expires }}
          <input v-model.number="expiresInDays" type="number" min="1" max="365" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 dark:border-neutral-700">
        </label>
        <label class="text-sm">{{ L.maxViews }}
          <input v-model.number="maxViews" type="number" min="1" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 dark:border-neutral-700">
        </label>
        <label class="text-sm sm:col-span-2">{{ L.password }}
          <input v-model="password" type="password" autocomplete="new-password" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 dark:border-neutral-700">
        </label>
      </div>
      <p class="text-xs text-neutral-500">{{ L.expiresNote }}</p>
      <UButton size="sm" :loading="busy" @click="create">{{ busy ? L.creating : L.create }}</UButton>
      <div v-if="createdUrl" class="flex flex-wrap items-center gap-2">
        <input :value="createdUrl" readonly class="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 font-mono text-xs dark:border-neutral-700" @focus="($event.target as HTMLInputElement).select()">
        <UButton size="sm" variant="soft" @click="copyUrl">{{ L.copy }}</UButton>
      </div>
      <p v-if="copied" role="status" class="text-sm text-teal-800 dark:text-teal-200">{{ L.copied }}</p>
    </template>
    <p v-if="error" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ error }}</p>
  </section>
</template>
