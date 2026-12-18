<script setup lang="ts">
// Account page (phase 3): auth, synced profile/settings, my shares,
// encrypted synced history and a mock billing frame. Everything here is
// optional — the free diff never requires an account or a backend.
import {
  decryptHistoryPayload,
  encryptHistoryPayload,
  getOrCreateHistoryKey,
  importHistoryKey,
  readHistoryKeyB64url,
} from '../utils/crypto-share'
import { listHistory } from '../utils/idb'
import { asArray, translateApiError } from '../composables/useApi'
import type { AccountSettings, DiffDefaults } from '../composables/useAccount'

const { locale, prefix } = useLocale()
useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] })
const api = useApi()
const acct = useAccount()
const { state, account, planLabel } = acct

const busyKey = ref('')
const errors = reactive<Record<string, string>>({})
const notices = reactive<Record<string, string>>({})

async function act(section: string, fn: () => Promise<string | void>) {
  busyKey.value = section
  errors[section] = ''
  notices[section] = ''
  try {
    const message = await fn()
    if (message) notices[section] = message
  } catch (err) {
    errors[section] = translateApiError(err, locale.value)
  } finally {
    busyKey.value = ''
  }
}

const L = computed(() => locale.value === 'vi' ? {
  title: 'Tài khoản',
  intro: 'Tài khoản là tuỳ chọn: diff miễn phí chạy 100% trên trình duyệt, không cần đăng nhập và không bị chặn khi máy chủ tắt.',
  disabled: 'Máy chủ tài khoản chưa được bật (chưa cấu hình NUXT_PUBLIC_API_BASE_URL). Các tính năng tài khoản/chia sẻ lưu máy chủ/đồng bộ lịch sử tạm chưa dùng được; diff miễn phí vẫn dùng bình thường.',
  loading: 'Đang kiểm tra phiên đăng nhập…',
  login: 'Đăng nhập', register: 'Đăng ký', logout: 'Đăng xuất',
  email: 'Email', password: 'Mật khẩu', newPassword: 'Mật khẩu mới', displayName: 'Tên hiển thị',
  verify: 'Xác thực email', verifyToken: 'Token xác thực email',
  reset: 'Đặt lại mật khẩu', resetRequest: 'Gửi yêu cầu đặt lại', resetToken: 'Token đặt lại mật khẩu',
  devToken: 'Token dev (chỉ hiện khi máy chủ chạy chế độ dev):',
  registered: 'Đã đăng ký. Hãy xác thực email bằng token nhận được rồi đăng nhập.',
  verified: 'Đã xác thực email. Giờ bạn đăng nhập được.',
  resetSent: 'Nếu email có tài khoản, hướng dẫn đặt lại mật khẩu đã được gửi (ở chế độ dev token hiện ngay bên dưới).',
  resetDone: 'Đã đổi mật khẩu. Hãy đăng nhập lại.',
  oauthNote: 'Chỉ hiện nút đăng nhập của nhà cung cấp đã cấu hình trên máy chủ.',
  orEmail: 'hoặc bằng email',
  profile: 'Hồ sơ & cài đặt đồng bộ',
  emailVerified: 'Email đã xác thực', emailUnverified: 'Email chưa xác thực',
  plan: 'Gói hiện tại', saveProfile: 'Lưu hồ sơ', profileSaved: 'Đã lưu hồ sơ.',
  accountLocale: 'Ngôn ngữ tài khoản',
  diffDefaults: 'Tuỳ chọn diff mặc định (đồng bộ qua tài khoản, áp dụng trên thiết bị này)',
  viewMode: 'Kiểu xem', side: 'Hai cột', unified: 'Một cột',
  granularity: 'Độ chính xác', line: 'Dòng', word: 'Từ', char: 'Ký tự',
  ignoreWhitespace: 'Bỏ qua khoảng trắng', wsNone: 'Không', wsTrim: 'Đầu/cuối dòng', wsAll: 'Toàn bộ',
  ignoreCase: 'Bỏ qua hoa/thường', ignoreDiacritics: 'Bỏ qua dấu tiếng Việt', wrap: 'Ngắt dòng dài',
  saveSettings: 'Lưu cài đặt đồng bộ', settingsSaved: 'Đã lưu và áp dụng trên thiết bị này.',
  reloadProfile: 'Tải lại hồ sơ/cài đặt mới nhất',
  myShares: 'Link chia sẻ của tôi',
  sharesNote: 'Khoá giải mã chỉ nằm trong link lúc tạo nên danh sách này không hiện lại link đầy đủ được. Thu hồi sẽ làm link ngừng hoạt động ngay.',
  noShares: 'Chưa có link chia sẻ nào.',
  expires: 'Hết hạn', views: 'lượt xem', passwordProtected: 'có mật khẩu',
  extend: 'Gia hạn +7 ngày', revoke: 'Thu hồi', revoked: 'Đã thu hồi link.', extended: 'Đã gia hạn link.',
  history: 'Lịch sử đồng bộ (mã hoá đầu-cuối)',
  historyNote: 'Nội dung được mã hoá bằng khoá sinh trên thiết bị này và lưu trong trình duyệt; máy chủ chỉ giữ bản mã, khoá không bao giờ lên máy chủ. Mất khoá (xoá dữ liệu trình duyệt, đổi máy mà không nhập khoá) là không đọc lại được lịch sử đã đồng bộ. Đây là giới hạn thật của thiết kế đa thiết bị hiện tại.',
  historyTitle: 'Tiêu đề', folder: 'Thư mục', noFolder: '(không thư mục)',
  newFolder: 'Tên thư mục mới', addFolder: 'Thêm thư mục', folderAdded: 'Đã thêm thư mục.',
  left: 'Bản gốc', right: 'Bản mới',
  loadLatestLocal: 'Lấy diff gần nhất trên thiết bị này',
  noLocal: 'Chưa có diff cục bộ nào trên thiết bị này để lấy.',
  saveHistory: 'Lưu vào lịch sử đồng bộ', historySaved: 'Đã mã hoá và lưu.',
  noHistory: 'Chưa có mục lịch sử đồng bộ nào.',
  open: 'Mở (giải mã)', delete: 'Xoá', deleted: 'Đã xoá.',
  keyExport: 'Khoá lịch sử của thiết bị này (giữ bí mật, dùng để nhập sang máy khác):',
  showKey: 'Hiện khoá', hideKey: 'Ẩn khoá', copyKey: 'Copy khoá',
  keyImport: 'Nhập khoá từ thiết bị khác', importKey: 'Nhập khoá',
  keyImported: 'Đã nhập khoá. Lịch sử đồng bộ sẽ giải mã bằng khoá này.',
  keyWarning: 'Ai có khoá này đều đọc được lịch sử đồng bộ của bạn. Đừng gửi qua kênh không tin cậy.',
  billing: 'Gói Pro / Team',
  billingNote: 'Giá hiển thị là giá giả định cấu hình trên máy chủ (chưa phải giá chốt). Chỉ hiện phương thức thanh toán đã cấu hình; mock chỉ dùng cho dev.',
  plans: 'Các gói', priceTbd: 'Giá: chưa chốt', currentPlan: 'Gói hiện tại', perMonth: '/tháng (giả định, chưa chốt)', payWith: 'Thanh toán qua', noProvider: 'Chưa cấu hình phương thức thanh toán nào trên máy chủ.', vietqrTitle: 'Chuyển khoản VietQR', vietqrNote: 'Quét QR bằng app ngân hàng hoặc chuyển khoản đúng số tiền + nội dung dưới đây; gói kích hoạt sau khi đối soát.', vietqrContent: 'Nội dung chuyển khoản', vietqrPayload: 'Chuỗi QR (EMVCo)', copy: 'Copy', copied: 'Đã copy.', checkoutPending: 'Đang chờ thanh toán/xác nhận; tải lại để kiểm tra.',
  checkout: 'Nâng cấp', confirmCheckout: 'Xác nhận thanh toán mock (dev)',
  changePlan: 'Chuyển gói', cancelPlan: 'Huỷ gia hạn', receipts: 'Biên nhận',
  noReceipts: 'Chưa có biên nhận nào.', subscription: 'Đăng ký hiện tại',
  billingDone: 'Đã ghi nhận thao tác thanh toán.',
  refresh: 'Tải lại',
  teamLink: 'Team & API key', mergeLink: 'Merge 3 chiều', adminLink: 'Quản trị', githubLink: 'Diff từ GitHub/URL',
  oidcLogin: 'Đăng nhập SSO (OIDC)', oidcIssuer: 'Nhà cung cấp SSO',
} : {
  title: 'Account',
  intro: 'An account is optional: the free diff runs 100% in your browser, needs no sign-in, and is never blocked when the server is off.',
  disabled: 'The account server is not enabled yet (NUXT_PUBLIC_API_BASE_URL is not configured). Account, server-stored shares and history sync are unavailable for now; the free diff works as usual.',
  loading: 'Checking your session…',
  login: 'Sign in', register: 'Register', logout: 'Sign out',
  email: 'Email', password: 'Password', newPassword: 'New password', displayName: 'Display name',
  verify: 'Verify email', verifyToken: 'Email verification token',
  reset: 'Reset password', resetRequest: 'Request reset', resetToken: 'Password reset token',
  devToken: 'Dev token (only shown when the server runs in dev mode):',
  registered: 'Registered. Verify your email with the token you received, then sign in.',
  verified: 'Email verified. You can sign in now.',
  resetSent: 'If the email has an account, reset instructions were sent (in dev mode the token appears below).',
  resetDone: 'Password changed. Please sign in again.',
  oauthNote: 'Only sign-in providers configured on the server are shown.',
  orEmail: 'or with email',
  profile: 'Profile & synced settings',
  emailVerified: 'Email verified', emailUnverified: 'Email not verified',
  plan: 'Current plan', saveProfile: 'Save profile', profileSaved: 'Profile saved.',
  accountLocale: 'Account language',
  diffDefaults: 'Default diff options (synced via your account, applied on this device)',
  viewMode: 'View', side: 'Side by side', unified: 'Unified',
  granularity: 'Granularity', line: 'Line', word: 'Word', char: 'Character',
  ignoreWhitespace: 'Ignore whitespace', wsNone: 'None', wsTrim: 'Leading/trailing', wsAll: 'All',
  ignoreCase: 'Ignore case', ignoreDiacritics: 'Ignore Vietnamese diacritics', wrap: 'Wrap long lines',
  saveSettings: 'Save synced settings', settingsSaved: 'Saved and applied on this device.',
  reloadProfile: 'Reload latest profile/settings',
  myShares: 'My share links',
  sharesNote: 'The decryption key exists only in the link shown at creation, so this list cannot show the full link again. Revoking stops the link immediately.',
  noShares: 'No share links yet.',
  expires: 'Expires', views: 'views', passwordProtected: 'password-protected',
  extend: 'Extend +7 days', revoke: 'Revoke', revoked: 'Link revoked.', extended: 'Link extended.',
  history: 'Synced history (end-to-end encrypted)',
  historyNote: 'Content is encrypted with a key generated on this device and stored in this browser; the server only holds ciphertext and the key never reaches it. Losing the key (clearing browser data, or a new device without importing the key) means synced history cannot be read. That is a real limit of the current multi-device design.',
  historyTitle: 'Title', folder: 'Folder', noFolder: '(no folder)',
  newFolder: 'New folder name', addFolder: 'Add folder', folderAdded: 'Folder added.',
  left: 'Original', right: 'Modified',
  loadLatestLocal: 'Load latest diff from this device',
  noLocal: 'No local diff on this device to load.',
  saveHistory: 'Save to synced history', historySaved: 'Encrypted and saved.',
  noHistory: 'No synced history entries yet.',
  open: 'Open (decrypt)', delete: 'Delete', deleted: 'Deleted.',
  keyExport: 'This device history key (keep it secret; use it to import on another device):',
  showKey: 'Show key', hideKey: 'Hide key', copyKey: 'Copy key',
  keyImport: 'Import key from another device', importKey: 'Import key',
  keyImported: 'Key imported. Synced history will decrypt with this key.',
  keyWarning: 'Anyone with this key can read your synced history. Do not send it over untrusted channels.',
  billing: 'Pro / Team plans',
  billingNote: 'Prices shown are assumed server-configured prices (not final). Only configured payment methods appear; mock is for dev only.',
  plans: 'Plans', priceTbd: 'Price: to be decided', currentPlan: 'Current plan', perMonth: '/month (assumed, not final)', payWith: 'Pay with', noProvider: 'No payment method is configured on the server yet.', vietqrTitle: 'VietQR bank transfer', vietqrNote: 'Scan with your banking app or transfer the exact amount with the content below; the plan activates after reconciliation.', vietqrContent: 'Transfer content', vietqrPayload: 'QR payload (EMVCo)', copy: 'Copy', copied: 'Copied.', checkoutPending: 'Waiting for payment/confirmation; reload to check.',
  checkout: 'Upgrade', confirmCheckout: 'Confirm mock payment (dev)',
  changePlan: 'Switch plan', cancelPlan: 'Cancel renewal', receipts: 'Receipts',
  noReceipts: 'No receipts yet.', subscription: 'Current subscription',
  billingDone: 'Billing action recorded.',
  refresh: 'Reload',
  teamLink: 'Team & API keys', mergeLink: '3-way merge', adminLink: 'Admin', githubLink: 'GitHub/URL diff',
  oidcLogin: 'SSO sign-in (OIDC)', oidcIssuer: 'SSO provider',
})

// --- auth forms -----------------------------------------------------------
const authMode = ref<'login' | 'register' | 'verify' | 'reset'>('login')
const email = ref('')
const password = ref('')
const displayName = ref('')
const verifyToken = ref('')
const resetToken = ref('')
const newPassword = ref('')
const devToken = ref('')

function submitAuth() {
  return act('auth', async () => {
    devToken.value = ''
    if (authMode.value === 'login') {
      await acct.login(email.value, password.value)
      password.value = ''
      await loadAll()
    } else if (authMode.value === 'register') {
      const result = await acct.register(email.value, password.value, displayName.value || undefined)
      password.value = ''
      if (result.devVerificationToken) {
        devToken.value = result.devVerificationToken
        verifyToken.value = result.devVerificationToken
      }
      authMode.value = 'verify'
      return L.value.registered
    } else if (authMode.value === 'verify') {
      await acct.verifyEmail(verifyToken.value.trim())
      authMode.value = 'login'
      return L.value.verified
    }
  })
}

function submitResetRequest() {
  return act('auth', async () => {
    devToken.value = ''
    const result = await acct.requestPasswordReset(email.value)
    if (result.devResetToken) {
      devToken.value = result.devResetToken
      resetToken.value = result.devResetToken
    }
    return L.value.resetSent
  })
}

function submitResetConfirm() {
  return act('auth', async () => {
    await acct.confirmPasswordReset(resetToken.value.trim(), newPassword.value)
    newPassword.value = ''
    authMode.value = 'login'
    return L.value.resetDone
  })
}

function doLogout() {
  return act('auth', async () => {
    await acct.logout()
    shares.value = []
    historyItems.value = []
  })
}

// --- profile & settings ---------------------------------------------------
const profileName = ref('')
const profileLocale = ref('vi')
const defaults = reactive<Required<DiffDefaults>>({
  viewMode: 'side',
  granularity: 'word',
  ignoreWhitespace: 'none',
  ignoreCase: false,
  ignoreBlank: false,
  ignoreDiacritics: false,
  wrapLines: true,
})

function syncProfileForm() {
  const profile = state.value.profile
  if (!profile) return
  profileName.value = profile.account.displayName ?? ''
  profileLocale.value = profile.account.locale ?? profile.settings?.locale ?? locale.value
  Object.assign(defaults, profile.settings?.diffDefaults ?? {})
}

function saveProfile() {
  return act('profile', async () => {
    await acct.updateProfile({ displayName: profileName.value, locale: profileLocale.value })
    syncProfileForm()
    return L.value.profileSaved
  })
}

function saveSettings() {
  return act('profile', async () => {
    const profile = state.value.profile
    const settings: AccountSettings = {
      ...(profile?.settings ?? {}),
      locale: profileLocale.value,
      diffDefaults: { ...defaults },
    }
    await acct.updateSettings(settings, profile?.settingsVersion ?? 0)
    // Apply on this device through the existing local profile DiffTool reads.
    try {
      const raw = localStorage.getItem('diffviet-profile')
      const local = raw ? JSON.parse(raw) : {}
      localStorage.setItem('diffviet-profile', JSON.stringify({ ...local, ...defaults }))
    } catch { /* local apply is best-effort */ }
    return L.value.settingsSaved
  })
}

function reloadProfile() {
  return act('profile', async () => {
    await acct.refreshProfile()
    syncProfileForm()
  })
}

// --- my shares ------------------------------------------------------------
interface ShareItem {
  id: string
  title?: string | null
  expiresAt?: string | null
  viewCount?: number
  maxViews?: number | null
  passwordProtected?: boolean
  createdAt?: string
}
const shares = ref<ShareItem[]>([])

async function loadShares() {
  shares.value = asArray<ShareItem>(await api.request('/shares'), ['shares', 'items'])
}

function revokeShare(id: string) {
  return act('shares', async () => {
    await api.request(`/shares/${encodeURIComponent(id)}`, { method: 'DELETE' })
    await loadShares()
    return L.value.revoked
  })
}

function extendShare(id: string) {
  return act('shares', async () => {
    await api.request(`/shares/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { expiresInDays: 7 },
    })
    await loadShares()
    return L.value.extended
  })
}

// --- synced history -------------------------------------------------------
interface HistoryItem {
  id: string
  title?: string | null
  formatKind?: string
  folder?: string | null
  version?: number
  createdAt?: string
  encryptedBlob?: string
}
const historyItems = ref<HistoryItem[]>([])
const folders = ref<string[]>([])
const histTitle = ref('')
const histFolder = ref('')
const histLeft = ref('')
const histRight = ref('')
const newFolderName = ref('')
const openedHistory = ref<{ title: string, left: string, right: string } | null>(null)
const shownKey = ref('')
const importKeyValue = ref('')

async function loadHistory() {
  const [items, folderData] = await Promise.all([
    api.request('/history'),
    api.request('/history/folders').catch(() => []),
  ])
  historyItems.value = asArray<HistoryItem>(items, ['history', 'items'])
  folders.value = asArray<{ name?: string } | string>(folderData, ['folders', 'items'])
    .map(f => (typeof f === 'string' ? f : f.name ?? ''))
    .filter(Boolean)
}

function loadLatestLocal() {
  return act('history', async () => {
    const local = await listHistory().catch(() => [])
    const latest = local[0]
    if (!latest) throw new Error(L.value.noLocal)
    histLeft.value = latest.left
    histRight.value = latest.right
    histTitle.value = latest.title
  })
}

function saveHistory() {
  return act('history', async () => {
    const { key } = await getOrCreateHistoryKey()
    const encryptedBlob = await encryptHistoryPayload(key, {
      left: histLeft.value,
      right: histRight.value,
      createdAt: new Date().toISOString(),
    })
    await api.request('/history', {
      method: 'POST',
      body: {
        encryptedBlob,
        title: histTitle.value || undefined,
        formatKind: 'text',
        folder: histFolder.value || undefined,
      },
    })
    await loadHistory()
    return L.value.historySaved
  })
}

function openHistory(item: HistoryItem) {
  return act('history', async () => {
    const full = item.encryptedBlob
      ? item
      : await api.request<HistoryItem>(`/history/${encodeURIComponent(item.id)}`)
    if (!full.encryptedBlob) throw new Error('Missing encrypted blob.')
    const { key } = await getOrCreateHistoryKey()
    const payload = await decryptHistoryPayload(key, full.encryptedBlob)
    openedHistory.value = { title: item.title ?? item.id, left: payload.left, right: payload.right }
  })
}

function deleteHistoryItem(id: string) {
  return act('history', async () => {
    await api.request(`/history/${encodeURIComponent(id)}`, { method: 'DELETE' })
    await loadHistory()
    return L.value.deleted
  })
}

function addFolder() {
  return act('history', async () => {
    await api.request('/history/folders', { method: 'POST', body: { name: newFolderName.value.trim() } })
    newFolderName.value = ''
    await loadHistory()
    return L.value.folderAdded
  })
}

function toggleShowKey() {
  return act('history', async () => {
    if (shownKey.value) {
      shownKey.value = ''
      return
    }
    const { keyB64url } = await getOrCreateHistoryKey()
    shownKey.value = keyB64url
  })
}

async function copyShownKey() {
  if (shownKey.value) await navigator.clipboard.writeText(shownKey.value)
}

function submitImportKey() {
  return act('history', async () => {
    await importHistoryKey(importKeyValue.value)
    importKeyValue.value = ''
    shownKey.value = readHistoryKeyB64url() ?? ''
    return L.value.keyImported
  })
}

// --- billing (#49/#50: Stripe/Paddle/VietQR/mock, server-configured) ------
interface PlanItem {
  id?: string, code?: string, name?: string, plan?: string
  price?: number | null, currency?: string, interval?: string
  priceVnd?: number, priceUsdCents?: number
}
interface VietQrInfo {
  bankBin?: string, accountNo?: string, accountName?: string
  amount?: number, content?: string, qrPayload?: string
}
interface CheckoutResult {
  id?: string, checkoutId?: string, provider?: string, status?: string
  checkoutUrl?: string | null, vietqr?: VietQrInfo
}
const plans = ref<PlanItem[]>([])
const billingProviders = ref<string[]>([])
const subscription = ref<Record<string, unknown> | null>(null)
const receipts = ref<Record<string, unknown>[]>([])
const pendingCheckoutId = ref('')
const pendingProvider = ref('')
const vietqr = ref<VietQrInfo | null>(null)

async function loadBilling() {
  const [planData, subData, receiptData] = await Promise.all([
    api.request<{ plans?: PlanItem[], providers?: string[] }>('/billing/plans').catch(() => null),
    api.request('/billing/subscription').catch(() => null),
    api.request('/billing/receipts').catch(() => []),
  ])
  plans.value = asArray<PlanItem>(planData, ['plans', 'items'])
  billingProviders.value = planData?.providers ?? []
  subscription.value = (subData as { subscription?: Record<string, unknown> } | null)?.subscription
    ?? (subData as Record<string, unknown> | null)
  receipts.value = asArray<Record<string, unknown>>(receiptData, ['receipts', 'items'])
}

function planId(plan: PlanItem): string {
  return plan.plan ?? plan.id ?? plan.code ?? plan.name ?? 'pro'
}

function planPriceLabel(plan: PlanItem): string {
  if (planId(plan) === 'free') return '0'
  const vnd = plan.priceVnd ? `${plan.priceVnd.toLocaleString('vi-VN')} VND` : ''
  const usd = plan.priceUsdCents ? `$${(plan.priceUsdCents / 100).toFixed(2)}` : ''
  return [vnd, usd].filter(Boolean).join(' · ') + L.value.perMonth
}

function checkout(plan: PlanItem, provider: string) {
  return act('billing', async () => {
    vietqr.value = null
    const result = await api.request<CheckoutResult>('/billing/checkout', {
      method: 'POST',
      body: { plan: planId(plan), provider },
    })
    pendingCheckoutId.value = result.checkoutId ?? result.id ?? ''
    pendingProvider.value = result.provider ?? provider
    if (result.checkoutUrl) {
      // Hosted checkout (Stripe/Paddle): payment happens there, the
      // signed webhook activates the plan — never the client.
      window.location.assign(result.checkoutUrl)
      return L.value.checkoutPending
    }
    if (result.vietqr) vietqr.value = result.vietqr
    return provider === 'mock' ? L.value.billingDone : L.value.checkoutPending
  })
}

async function copyText(text: string) {
  await navigator.clipboard.writeText(text)
  notices.billing = L.value.copied
}

function confirmCheckout() {
  return act('billing', async () => {
    await api.request(`/billing/checkout/${encodeURIComponent(pendingCheckoutId.value)}/confirm`, {
      method: 'POST',
      body: {},
    })
    pendingCheckoutId.value = ''
    pendingProvider.value = ''
    vietqr.value = null
    await loadBilling()
    return L.value.billingDone
  })
}

function changePlan(plan: PlanItem) {
  return act('billing', async () => {
    await api.request('/billing/subscription', { method: 'PATCH', body: { plan: planId(plan) } })
    await loadBilling()
    return L.value.billingDone
  })
}

function cancelPlan() {
  return act('billing', async () => {
    await api.request('/billing/subscription/cancel', { method: 'POST', body: {} })
    await loadBilling()
    return L.value.billingDone
  })
}

async function loadAll() {
  syncProfileForm()
  const sections: [string, () => Promise<void>][] = [
    ['shares', loadShares],
    ['history', loadHistory],
    ['billing', loadBilling],
  ]
  await Promise.all(sections.map(async ([section, load]) => {
    try {
      await load()
    } catch (err) {
      errors[section] = translateApiError(err, locale.value)
    }
  }))
}

// OIDC SSO (phase 4): status is public; start is a plain server link.
const oidc = ref<{ enabled: boolean, issuer?: string } | null>(null)
const oidcStartUrl = computed(() => `${api.baseUrl}/api/v1/auth/oidc/start`)

async function loadOidcStatus() {
  if (!api.enabled.value) return
  const status = await api.request<{ enabled?: boolean, oidcEnabled?: boolean, issuer?: string }>('/auth/oidc/status').catch(() => null)
  oidc.value = status ? { enabled: !!(status.enabled ?? status.oidcEnabled), issuer: status.issuer } : null
}

// OAuth (#43): only render buttons for providers the server configured.
const oauthProviders = ref<string[]>([])
async function loadOauthProviders() {
  if (!api.enabled.value) return
  const data = await api.request<{ providers?: { provider: string, configured: boolean }[] }>(
    '/auth/oauth/providers',
  ).catch(() => null)
  oauthProviders.value = (data?.providers ?? [])
    .filter(entry => entry.configured)
    .map(entry => entry.provider)
}

onMounted(async () => {
  await acct.ensureLoaded()
  void loadOidcStatus()
  void loadOauthProviders()
  if (state.value.status === 'authed') await loadAll()
})
</script>

<template>
  <section class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold">{{ L.title }}</h1>
      <p class="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{{ L.intro }}</p>
      <p class="mt-2 flex flex-wrap gap-3 text-sm">
        <NuxtLink :to="`${prefix}/team`" class="underline">{{ L.teamLink }}</NuxtLink>
        <NuxtLink :to="`${prefix}/merge`" class="underline">{{ L.mergeLink }}</NuxtLink>
        <NuxtLink :to="`${prefix}/tools/github-diff`" class="underline">{{ L.githubLink }}</NuxtLink>
        <NuxtLink :to="`${prefix}/admin`" class="underline">{{ L.adminLink }}</NuxtLink>
      </p>
    </div>

    <p v-if="!api.enabled.value" role="status" class="rounded-md bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
      {{ L.disabled }}
    </p>
    <p v-else-if="state.status === 'unknown'" role="status">{{ L.loading }}</p>

    <!-- Auth -->
    <section v-else-if="state.status !== 'authed'" class="max-w-md space-y-4 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
      <div class="flex flex-wrap gap-2">
        <UButton v-for="mode in (['login', 'register', 'verify', 'reset'] as const)" :key="mode" size="sm" :variant="authMode === mode ? 'solid' : 'soft'" @click="authMode = mode">
          {{ mode === 'login' ? L.login : mode === 'register' ? L.register : mode === 'verify' ? L.verify : L.reset }}
        </UButton>
      </div>
      <div class="space-y-2">
        <div class="flex gap-2">
          <UButton v-if="oauthProviders.includes('google')" size="sm" variant="soft" :to="acct.oauthStartUrl('google')" external>Google</UButton>
          <UButton v-if="oauthProviders.includes('github')" size="sm" variant="soft" :to="acct.oauthStartUrl('github')" external>GitHub</UButton>
          <UButton v-if="oidc?.enabled" size="sm" variant="soft" :to="oidcStartUrl" external>{{ L.oidcLogin }}</UButton>
        </div>
        <p v-if="oidc?.enabled && oidc.issuer" class="break-all text-xs text-neutral-500">{{ L.oidcIssuer }}: {{ oidc.issuer }}</p>
        <p class="text-xs text-neutral-500">{{ L.oauthNote }}</p>
        <p class="text-sm text-neutral-500">{{ L.orEmail }}</p>
      </div>
      <form v-if="authMode !== 'reset'" class="space-y-3" @submit.prevent="submitAuth">
        <label v-if="authMode !== 'verify'" class="block text-sm">{{ L.email }}
          <input v-model="email" type="email" required autocomplete="email" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
        </label>
        <label v-if="authMode === 'register'" class="block text-sm">{{ L.displayName }}
          <input v-model="displayName" autocomplete="name" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
        </label>
        <label v-if="authMode !== 'verify'" class="block text-sm">{{ L.password }}
          <input v-model="password" type="password" required :autocomplete="authMode === 'register' ? 'new-password' : 'current-password'" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
        </label>
        <label v-if="authMode === 'verify'" class="block text-sm">{{ L.verifyToken }}
          <input v-model="verifyToken" required class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 font-mono text-xs dark:border-neutral-700">
        </label>
        <UButton type="submit" :loading="busyKey === 'auth'">
          {{ authMode === 'login' ? L.login : authMode === 'register' ? L.register : L.verify }}
        </UButton>
      </form>
      <div v-else class="space-y-3">
        <form class="space-y-3" @submit.prevent="submitResetRequest">
          <label class="block text-sm">{{ L.email }}
            <input v-model="email" type="email" required autocomplete="email" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
          </label>
          <UButton type="submit" variant="soft" :loading="busyKey === 'auth'">{{ L.resetRequest }}</UButton>
        </form>
        <form class="space-y-3" @submit.prevent="submitResetConfirm">
          <label class="block text-sm">{{ L.resetToken }}
            <input v-model="resetToken" required class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 font-mono text-xs dark:border-neutral-700">
          </label>
          <label class="block text-sm">{{ L.newPassword }}
            <input v-model="newPassword" type="password" required autocomplete="new-password" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
          </label>
          <UButton type="submit" :loading="busyKey === 'auth'">{{ L.reset }}</UButton>
        </form>
      </div>
      <p v-if="devToken" class="break-all rounded-md bg-neutral-100 p-3 font-mono text-xs dark:bg-neutral-900">{{ L.devToken }} {{ devToken }}</p>
      <p v-if="errors.auth" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.auth }}</p>
      <p v-if="notices.auth" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.auth }}</p>
    </section>

    <template v-else>
      <!-- Profile & settings -->
      <section class="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
        <div class="flex flex-wrap items-center gap-3">
          <h2 class="font-semibold">{{ L.profile }}</h2>
          <span class="text-sm">{{ account?.email }}</span>
          <span class="rounded bg-neutral-100 px-2 py-0.5 text-xs dark:bg-neutral-800">
            {{ account?.emailVerified ? L.emailVerified : L.emailUnverified }}
          </span>
          <span v-if="planLabel" class="text-sm">{{ L.plan }}: <strong>{{ planLabel }}</strong></span>
          <UButton size="xs" variant="soft" class="ml-auto" @click="doLogout">{{ L.logout }}</UButton>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="text-sm">{{ L.displayName }}
            <input v-model="profileName" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
          </label>
          <label class="text-sm">{{ L.accountLocale }}
            <select v-model="profileLocale" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
              <option value="vi">Tiếng Việt</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>
        <UButton size="sm" variant="soft" :loading="busyKey === 'profile'" @click="saveProfile">{{ L.saveProfile }}</UButton>
        <fieldset class="space-y-2">
          <legend class="text-sm font-medium">{{ L.diffDefaults }}</legend>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label class="text-sm">{{ L.viewMode }}
              <select v-model="defaults.viewMode" class="ml-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                <option value="side">{{ L.side }}</option>
                <option value="unified">{{ L.unified }}</option>
              </select>
            </label>
            <label class="text-sm">{{ L.granularity }}
              <select v-model="defaults.granularity" class="ml-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                <option value="line">{{ L.line }}</option>
                <option value="word">{{ L.word }}</option>
                <option value="char">{{ L.char }}</option>
              </select>
            </label>
            <label class="text-sm">{{ L.ignoreWhitespace }}
              <select v-model="defaults.ignoreWhitespace" class="ml-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                <option value="none">{{ L.wsNone }}</option>
                <option value="trim">{{ L.wsTrim }}</option>
                <option value="all">{{ L.wsAll }}</option>
              </select>
            </label>
            <label class="flex items-center gap-2 text-sm"><input v-model="defaults.ignoreCase" type="checkbox"> {{ L.ignoreCase }}</label>
            <label class="flex items-center gap-2 text-sm"><input v-model="defaults.ignoreDiacritics" type="checkbox"> {{ L.ignoreDiacritics }}</label>
            <label class="flex items-center gap-2 text-sm"><input v-model="defaults.wrapLines" type="checkbox"> {{ L.wrap }}</label>
          </div>
        </fieldset>
        <div class="flex flex-wrap gap-2">
          <UButton size="sm" :loading="busyKey === 'profile'" @click="saveSettings">{{ L.saveSettings }}</UButton>
          <UButton size="sm" variant="soft" @click="reloadProfile">{{ L.reloadProfile }}</UButton>
        </div>
        <p v-if="errors.profile" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.profile }}</p>
        <p v-if="notices.profile" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.profile }}</p>
      </section>

      <ShareCreateForm />

      <!-- My shares -->
      <section class="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
        <div class="flex items-center gap-3">
          <h2 class="font-semibold">{{ L.myShares }} ({{ shares.length }})</h2>
          <UButton size="xs" variant="soft" @click="act('shares', loadShares)">{{ L.refresh }}</UButton>
          <NuxtLink :to="`${prefix}/share/new`" class="text-sm underline">{{ locale === 'vi' ? 'Trang tạo link riêng' : 'Dedicated create page' }}</NuxtLink>
        </div>
        <p class="text-sm text-neutral-600 dark:text-neutral-300">{{ L.sharesNote }}</p>
        <p v-if="!shares.length" class="text-sm">{{ L.noShares }}</p>
        <div v-for="share in shares" :key="share.id" class="flex flex-wrap items-center gap-2 border-b border-neutral-100 pb-2 text-sm dark:border-neutral-800">
          <span class="font-medium">{{ share.title || share.id }}</span>
          <span v-if="share.expiresAt" class="text-neutral-500">{{ L.expires }}: {{ new Date(share.expiresAt).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US') }}</span>
          <span class="text-neutral-500">{{ share.viewCount ?? 0 }}{{ share.maxViews ? `/${share.maxViews}` : '' }} {{ L.views }}</span>
          <span v-if="share.passwordProtected" class="rounded bg-neutral-100 px-1.5 py-0.5 text-xs dark:bg-neutral-800">{{ L.passwordProtected }}</span>
          <span class="ml-auto flex gap-2">
            <UButton size="xs" variant="soft" @click="extendShare(share.id)">{{ L.extend }}</UButton>
            <UButton size="xs" color="error" variant="soft" @click="revokeShare(share.id)">{{ L.revoke }}</UButton>
          </span>
        </div>
        <p v-if="errors.shares" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.shares }}</p>
        <p v-if="notices.shares" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.shares }}</p>
      </section>

      <!-- Synced history -->
      <section class="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
        <div class="flex items-center gap-3">
          <h2 class="font-semibold">{{ L.history }} ({{ historyItems.length }})</h2>
          <UButton size="xs" variant="soft" @click="act('history', loadHistory)">{{ L.refresh }}</UButton>
        </div>
        <p class="text-sm text-neutral-600 dark:text-neutral-300">{{ L.historyNote }}</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="text-sm">{{ L.historyTitle }}
            <input v-model="histTitle" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
          </label>
          <label class="text-sm">{{ L.folder }}
            <select v-model="histFolder" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
              <option value="">{{ L.noFolder }}</option>
              <option v-for="folder in folders" :key="folder" :value="folder">{{ folder }}</option>
            </select>
          </label>
        </div>
        <div class="flex flex-wrap items-end gap-2">
          <label class="text-sm">{{ L.newFolder }}
            <input v-model="newFolderName" class="mt-1 block rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700">
          </label>
          <UButton size="sm" variant="soft" :disabled="!newFolderName.trim()" @click="addFolder">{{ L.addFolder }}</UButton>
          <UButton size="sm" variant="soft" @click="loadLatestLocal">{{ L.loadLatestLocal }}</UButton>
        </div>
        <div class="grid gap-3 lg:grid-cols-2">
          <label class="text-sm">{{ L.left }}
            <textarea v-model="histLeft" rows="6" spellcheck="false" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent p-2 font-mono text-sm dark:border-neutral-700" />
          </label>
          <label class="text-sm">{{ L.right }}
            <textarea v-model="histRight" rows="6" spellcheck="false" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent p-2 font-mono text-sm dark:border-neutral-700" />
          </label>
        </div>
        <UButton size="sm" :loading="busyKey === 'history'" :disabled="!histLeft && !histRight" @click="saveHistory">{{ L.saveHistory }}</UButton>
        <p v-if="!historyItems.length" class="text-sm">{{ L.noHistory }}</p>
        <div v-for="item in historyItems" :key="item.id" class="flex flex-wrap items-center gap-2 border-b border-neutral-100 pb-2 text-sm dark:border-neutral-800">
          <span class="font-medium">{{ item.title || item.id }}</span>
          <span v-if="item.folder" class="rounded bg-neutral-100 px-1.5 py-0.5 text-xs dark:bg-neutral-800">{{ item.folder }}</span>
          <span v-if="item.createdAt" class="text-neutral-500">{{ new Date(item.createdAt).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US') }}</span>
          <span class="ml-auto flex gap-2">
            <UButton size="xs" variant="soft" @click="openHistory(item)">{{ L.open }}</UButton>
            <UButton size="xs" color="error" variant="soft" @click="deleteHistoryItem(item.id)">{{ L.delete }}</UButton>
          </span>
        </div>
        <div v-if="openedHistory" class="space-y-2">
          <h3 class="text-sm font-semibold">{{ openedHistory.title }}</h3>
          <div class="grid gap-3 lg:grid-cols-2">
            <textarea :value="openedHistory.left" readonly rows="8" class="w-full rounded-md border border-neutral-300 bg-transparent p-2 font-mono text-sm dark:border-neutral-700" :aria-label="L.left" />
            <textarea :value="openedHistory.right" readonly rows="8" class="w-full rounded-md border border-neutral-300 bg-transparent p-2 font-mono text-sm dark:border-neutral-700" :aria-label="L.right" />
          </div>
        </div>
        <div class="space-y-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
          <p class="text-sm">{{ L.keyExport }}</p>
          <p class="text-xs text-amber-700 dark:text-amber-300">{{ L.keyWarning }}</p>
          <div class="flex flex-wrap items-center gap-2">
            <UButton size="xs" variant="soft" @click="toggleShowKey">{{ shownKey ? L.hideKey : L.showKey }}</UButton>
            <input v-if="shownKey" :value="shownKey" readonly class="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 font-mono text-xs dark:border-neutral-700" @focus="($event.target as HTMLInputElement).select()">
            <UButton v-if="shownKey" size="xs" variant="soft" @click="copyShownKey">{{ L.copyKey }}</UButton>
          </div>
          <div class="flex flex-wrap items-end gap-2">
            <label class="min-w-0 flex-1 text-sm">{{ L.keyImport }}
              <input v-model="importKeyValue" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 font-mono text-xs dark:border-neutral-700">
            </label>
            <UButton size="sm" variant="soft" :disabled="!importKeyValue.trim()" @click="submitImportKey">{{ L.importKey }}</UButton>
          </div>
        </div>
        <p v-if="errors.history" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.history }}</p>
        <p v-if="notices.history" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.history }}</p>
      </section>

      <!-- Billing (#49/#50) -->
      <section class="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
        <div class="flex items-center gap-3">
          <h2 class="font-semibold">{{ L.billing }}</h2>
          <UButton size="xs" variant="soft" @click="act('billing', loadBilling)">{{ L.refresh }}</UButton>
        </div>
        <p class="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">{{ L.billingNote }}</p>
        <p v-if="subscription" class="text-sm">
          {{ L.subscription }}: <strong>{{ String(subscription.plan ?? subscription.planId ?? 'free') }}</strong>
          <span v-if="subscription.status"> · {{ String(subscription.status) }}</span>
        </p>
        <p v-if="!billingProviders.length" class="text-sm text-neutral-500">{{ L.noProvider }}</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <div v-for="plan in plans" :key="planId(plan)" class="space-y-2 rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
            <p class="font-medium">{{ plan.name ?? planId(plan) }}</p>
            <p class="text-sm text-neutral-500">{{ planPriceLabel(plan) }}</p>
            <div v-if="planId(plan) !== 'free'" class="flex flex-wrap items-center gap-2">
              <span class="text-xs text-neutral-500">{{ L.payWith }}:</span>
              <UButton
                v-for="provider in billingProviders"
                :key="provider"
                size="xs"
                variant="soft"
                @click="checkout(plan, provider)"
              >
                {{ provider === 'vietqr' ? 'VietQR' : provider === 'mock' ? 'Mock (dev)' : provider }}
              </UButton>
            </div>
            <UButton v-else size="xs" variant="soft" @click="changePlan(plan)">{{ L.changePlan }}</UButton>
          </div>
        </div>
        <div v-if="vietqr" class="space-y-2 rounded-lg border border-neutral-200 p-3 text-sm dark:border-neutral-800">
          <p class="font-semibold">{{ L.vietqrTitle }}</p>
          <p class="text-neutral-500">{{ L.vietqrNote }}</p>
          <p>{{ vietqr.accountName }} · {{ vietqr.accountNo }} (BIN {{ vietqr.bankBin }})</p>
          <p><strong>{{ vietqr.amount?.toLocaleString('vi-VN') }} VND</strong></p>
          <p class="flex flex-wrap items-center gap-2">
            <span>{{ L.vietqrContent }}: <code class="font-mono font-semibold">{{ vietqr.content }}</code></span>
            <UButton size="xs" variant="soft" @click="copyText(vietqr.content ?? '')">{{ L.copy }}</UButton>
          </p>
          <p class="flex flex-wrap items-center gap-2">
            <span class="text-xs text-neutral-500">{{ L.vietqrPayload }}:</span>
            <code class="max-w-full break-all font-mono text-xs">{{ vietqr.qrPayload }}</code>
            <UButton size="xs" variant="soft" @click="copyText(vietqr.qrPayload ?? '')">{{ L.copy }}</UButton>
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <UButton v-if="pendingCheckoutId && pendingProvider === 'mock'" size="sm" @click="confirmCheckout">{{ L.confirmCheckout }}</UButton>
          <UButton size="sm" color="error" variant="soft" @click="cancelPlan">{{ L.cancelPlan }}</UButton>
        </div>
        <h3 class="text-sm font-semibold">{{ L.receipts }} ({{ receipts.length }})</h3>
        <p v-if="!receipts.length" class="text-sm">{{ L.noReceipts }}</p>
        <div v-for="(receipt, index) in receipts" :key="String(receipt.id ?? index)" class="flex flex-wrap gap-2 text-sm">
          <span class="font-mono text-xs">{{ String(receipt.id ?? '') }}</span>
          <span v-if="receipt.amount !== undefined">{{ String(receipt.amount) }} {{ String(receipt.currency ?? '') }}</span>
          <span v-if="receipt.status">{{ String(receipt.status) }}</span>
          <span v-if="receipt.createdAt" class="text-neutral-500">{{ new Date(String(receipt.createdAt)).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US') }}</span>
        </div>
        <p v-if="errors.billing" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.billing }}</p>
        <p v-if="notices.billing" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.billing }}</p>
      </section>
    </template>
  </section>
</template>
