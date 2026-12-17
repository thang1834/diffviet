<script setup lang="ts">
// Minimal admin console (phase 4). The link is public; the server decides
// who is an admin — a 403 is shown plainly and no data is faked.
import { ApiError, asArray, displayValue, objectEntries, translateApiError, unwrapObject } from '../composables/useApi'

const { locale, prefix } = useLocale()
const api = useApi()
const acct = useAccount()
const { state } = acct

useSeoMeta({ title: () => locale.value === 'vi' ? 'Quản trị — DiffViet' : 'Admin — DiffViet' })
useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] })

const L = computed(() => locale.value === 'vi' ? {
  title: 'Quản trị hệ thống',
  intro: 'Màn hình tối thiểu cho quản trị viên: sử dụng toàn hệ thống, tài khoản, giới hạn và nhật ký kiểm toán. Quyền do máy chủ kiểm tra.',
  disabled: 'Máy chủ tài khoản chưa được bật (chưa cấu hình NUXT_PUBLIC_API_BASE_URL) nên trang quản trị chưa dùng được.',
  guest: 'Bạn chưa đăng nhập. Đăng nhập bằng tài khoản quản trị để dùng trang này.',
  goAccount: 'Tới trang tài khoản',
  loading: 'Đang kiểm tra phiên đăng nhập…',
  forbidden: '403 — Tài khoản của bạn không có quyền quản trị. Máy chủ đã từ chối; không có dữ liệu nào được hiển thị.',
  refresh: 'Tải lại',
  usage: 'Sử dụng toàn hệ thống', noUsage: 'Chưa có dữ liệu sử dụng.',
  accounts: 'Tài khoản', noAccounts: 'Chưa tải được tài khoản nào.',
  status: 'Trạng thái', credits: 'Credits API/tháng', saveLimits: 'Lưu giới hạn',
  lock: 'Khoá', unlock: 'Mở khoá', limitsSaved: 'Đã lưu giới hạn tài khoản.',
  audit: 'Nhật ký kiểm toán', noAudit: 'Chưa có bản ghi kiểm toán nào.',
  plan: 'Gói',
} : {
  title: 'System admin',
  intro: 'Minimal admin console: system-wide usage, accounts, limits and the audit log. Permissions are enforced by the server.',
  disabled: 'The account server is not enabled yet (NUXT_PUBLIC_API_BASE_URL is not configured), so the admin page is unavailable.',
  guest: 'You are not signed in. Sign in with an admin account to use this page.',
  goAccount: 'Go to account page',
  loading: 'Checking your session…',
  forbidden: '403 — Your account does not have admin permission. The server refused; no data is shown.',
  refresh: 'Reload',
  usage: 'System-wide usage', noUsage: 'No usage data yet.',
  accounts: 'Accounts', noAccounts: 'No accounts loaded.',
  status: 'Status', credits: 'API credits/month', saveLimits: 'Save limits',
  lock: 'Lock', unlock: 'Unlock', limitsSaved: 'Account limits saved.',
  audit: 'Audit log', noAudit: 'No audit records yet.',
  plan: 'Plan',
})

const inputCls = 'mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700'
const sectionCls = 'space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800'

interface AdminAccount {
  id: string
  email?: string
  displayName?: string | null
  status?: string
  plan?: string | { name?: string, id?: string }
  apiMonthlyCredits?: number | null
  createdAt?: string
}
interface AuditLog {
  id?: string
  action?: string
  actorId?: string
  actorEmail?: string
  targetType?: string
  targetId?: string
  createdAt?: string
  [key: string]: unknown
}

const forbidden = ref(false)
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
    if (err instanceof ApiError && err.status === 403) forbidden.value = true
    errors[section] = translateApiError(err, locale.value)
  } finally {
    busyKey.value = ''
  }
}

const usage = ref<Record<string, unknown> | null>(null)
const accounts = ref<AdminAccount[]>([])
const auditLogs = ref<AuditLog[]>([])
const limitForms = reactive<Record<string, { status: string, credits: string }>>({})

async function loadUsage() {
  usage.value = unwrapObject<Record<string, unknown>>(await api.request('/admin/usage'), ['usage'])
}

async function loadAccounts() {
  accounts.value = asArray<AdminAccount>(await api.request('/admin/accounts'), ['accounts', 'items'])
  for (const account of accounts.value) {
    limitForms[account.id] = {
      status: account.status ?? 'active',
      credits: account.apiMonthlyCredits === null || account.apiMonthlyCredits === undefined
        ? ''
        : String(account.apiMonthlyCredits),
    }
  }
}

async function loadAudit() {
  auditLogs.value = asArray<AuditLog>(await api.request('/admin/audit-logs'), ['auditLogs', 'logs', 'items'])
}

async function loadAll() {
  forbidden.value = false
  await Promise.all([
    act('usage', loadUsage),
    act('accounts', loadAccounts),
    act('audit', loadAudit),
  ])
}

function planLabel(account: AdminAccount): string {
  if (!account.plan) return ''
  return typeof account.plan === 'string' ? account.plan : (account.plan.name ?? account.plan.id ?? '')
}

function saveLimits(account: AdminAccount, statusOverride?: string) {
  return act('accounts', async () => {
    const form = limitForms[account.id] ?? { status: 'active', credits: '' }
    const credits = form.credits.trim() === '' ? undefined : Number(form.credits)
    if (credits !== undefined && (!Number.isFinite(credits) || credits < 0)) {
      throw new Error(L.value.credits)
    }
    await api.request(`/admin/accounts/${encodeURIComponent(account.id)}/limits`, {
      method: 'PATCH',
      body: {
        status: statusOverride ?? form.status,
        ...(credits !== undefined ? { apiMonthlyCredits: credits } : {}),
      },
    })
    await loadAccounts()
    return L.value.limitsSaved
  })
}

function auditSummary(log: AuditLog): string {
  const parts = [
    log.action,
    log.actorEmail ?? log.actorId,
    [log.targetType, log.targetId].filter(Boolean).join(':') || undefined,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : displayValue(log)
}

onMounted(async () => {
  await acct.ensureLoaded()
  if (state.value.status === 'authed') await loadAll()
})
</script>

<template>
  <section class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold">{{ L.title }}</h1>
      <p class="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{{ L.intro }}</p>
      <p class="mt-2 flex flex-wrap gap-3 text-sm">
        <NuxtLink :to="`${prefix}/team`" class="underline">Team</NuxtLink>
        <NuxtLink :to="`${prefix}/account`" class="underline">{{ locale === 'vi' ? 'Tài khoản' : 'Account' }}</NuxtLink>
      </p>
    </div>

    <p v-if="!api.enabled.value" role="status" class="rounded-md bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
      {{ L.disabled }}
    </p>
    <p v-else-if="state.status === 'unknown'" role="status">{{ L.loading }}</p>
    <div v-else-if="state.status !== 'authed'" class="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
      <p role="status">{{ L.guest }}</p>
      <UButton :to="`${prefix}/account`">{{ L.goAccount }}</UButton>
    </div>

    <template v-else>
      <p v-if="forbidden" role="alert" class="rounded-md bg-red-50 p-3 font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
        {{ L.forbidden }}
      </p>
      <UButton size="sm" variant="soft" :loading="busyKey !== ''" @click="loadAll">{{ L.refresh }}</UButton>

      <section :class="sectionCls">
        <h2 class="font-semibold">{{ L.usage }}</h2>
        <p v-if="!usage || !objectEntries(usage).length" class="text-sm">{{ L.noUsage }}</p>
        <dl v-else class="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          <div v-for="[key, value] in objectEntries(usage)" :key="key" class="flex justify-between gap-3">
            <dt class="text-neutral-500">{{ key }}</dt>
            <dd class="break-all text-right font-medium">{{ value }}</dd>
          </div>
        </dl>
        <p v-if="errors.usage && !forbidden" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.usage }}</p>
      </section>

      <section :class="sectionCls">
        <h2 class="font-semibold">{{ L.accounts }} ({{ accounts.length }})</h2>
        <p v-if="!accounts.length" class="text-sm">{{ L.noAccounts }}</p>
        <div v-for="account in accounts" :key="account.id" class="space-y-2 border-b border-neutral-100 pb-3 text-sm dark:border-neutral-800">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-medium">{{ account.displayName || account.email || account.id }}</span>
            <span v-if="account.email && account.displayName" class="text-neutral-500">{{ account.email }}</span>
            <span v-if="planLabel(account)" class="rounded bg-neutral-100 px-1.5 py-0.5 text-xs dark:bg-neutral-800">
              {{ L.plan }}: {{ planLabel(account) }}
            </span>
            <span class="font-mono text-xs text-neutral-500">{{ account.id }}</span>
          </div>
          <div class="grid gap-3 sm:grid-cols-[auto_1fr_auto_auto_auto] sm:items-end">
            <label class="text-sm">{{ L.status }}
              <select v-if="limitForms[account.id]" v-model="limitForms[account.id]!.status" :class="inputCls">
                <option v-for="status in [...new Set(['active', 'disabled', account.status ?? 'active'])]" :key="status" :value="status">
                  {{ status }}
                </option>
              </select>
            </label>
            <label class="text-sm">{{ L.credits }}
              <input v-if="limitForms[account.id]" v-model="limitForms[account.id]!.credits" type="number" min="0" :class="inputCls">
            </label>
            <UButton size="sm" :loading="busyKey === 'accounts'" @click="saveLimits(account)">{{ L.saveLimits }}</UButton>
            <UButton size="sm" color="error" variant="soft" @click="saveLimits(account, 'disabled')">{{ L.lock }}</UButton>
            <UButton size="sm" variant="soft" @click="saveLimits(account, 'active')">{{ L.unlock }}</UButton>
          </div>
        </div>
        <p v-if="errors.accounts && !forbidden" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.accounts }}</p>
        <p v-if="notices.accounts" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.accounts }}</p>
      </section>

      <section :class="sectionCls">
        <h2 class="font-semibold">{{ L.audit }} ({{ auditLogs.length }})</h2>
        <p v-if="!auditLogs.length" class="text-sm">{{ L.noAudit }}</p>
        <div v-for="(log, index) in auditLogs" :key="String(log.id ?? index)" class="flex flex-wrap gap-2 border-b border-neutral-100 pb-2 text-sm dark:border-neutral-800">
          <span class="break-all">{{ auditSummary(log) }}</span>
          <span v-if="log.createdAt" class="ml-auto text-neutral-500">
            {{ new Date(String(log.createdAt)).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US') }}
          </span>
        </div>
        <p v-if="errors.audit && !forbidden" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.audit }}</p>
      </section>
    </template>
  </section>
</template>
