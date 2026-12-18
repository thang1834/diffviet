// Account/session state (phase 3). The session itself lives in HttpOnly
// cookies; this only mirrors the profile the API returns. Nothing here is
// persisted to localStorage, and the free diff never depends on it.
import { ApiError, useApi } from './useApi'
import type { DiffAppearance } from '../utils/text-tools'

export interface Account {
  id: string
  email: string
  displayName?: string | null
  locale?: string | null
  emailVerified?: boolean
}

export interface DiffDefaults {
  viewMode?: 'side' | 'unified'
  granularity?: 'line' | 'word' | 'char'
  ignoreWhitespace?: 'none' | 'trim' | 'all'
  ignoreCase?: boolean
  ignoreBlank?: boolean
  ignoreDiacritics?: boolean
  foldEnabled?: boolean
  wrapLines?: boolean
  customPatternsText?: string
  language?: string
  contextLines?: number
  engine?: 'auto' | 'wasm' | 'jsdiff'
  algorithm?: 'myers' | 'patience' | 'histogram'
  /** How many versions DiffTool compares (2-5, default 2). */
  versionCount?: number
  structuralCompare?: boolean
  /** Auto-run diff while typing (default true). */
  realTimeCompare?: boolean
  ignoreQuoteStyles?: boolean
  ignoreDashStyles?: boolean
  ignorePhrasesText?: string
  /** Custom diff colors/styles; null/absent = theme defaults. */
  appearance?: DiffAppearance | null
}

export interface AccountSettings {
  locale?: string
  diffDefaults?: DiffDefaults
  [key: string]: unknown
}

export interface ProfileResponse {
  account: Account
  plan?: string | { id?: string, name?: string, [key: string]: unknown } | null
  settings?: AccountSettings
  settingsVersion?: number
}

export type AccountStatus = 'unknown' | 'disabled' | 'guest' | 'authed' | 'error'

interface AccountState {
  status: AccountStatus
  profile: ProfileResponse | null
}

export function useAccount() {
  const api = useApi()
  const state = useState<AccountState>('dv-account', () => ({ status: 'unknown', profile: null }))

  const account = computed(() => state.value.profile?.account ?? null)
  const planLabel = computed(() => {
    const plan = state.value.profile?.plan
    if (!plan) return null
    return typeof plan === 'string' ? plan : (plan.name ?? plan.id ?? null)
  })

  async function refreshProfile(): Promise<ProfileResponse | null> {
    if (!api.enabled.value) {
      state.value = { status: 'disabled', profile: null }
      return null
    }
    try {
      const profile = await api.request<ProfileResponse>('/profile')
      state.value = { status: 'authed', profile }
      return profile
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        state.value = { status: 'guest', profile: null }
        return null
      }
      state.value = { status: 'error', profile: null }
      throw error
    }
  }

  /** Load once per app session (client-side only; pages are prerendered). */
  async function ensureLoaded(): Promise<void> {
    if (state.value.status !== 'unknown') return
    await refreshProfile().catch(() => {})
  }

  async function register(email: string, password: string, displayName?: string) {
    return api.request<{ account?: Account, verificationRequired?: boolean, devVerificationToken?: string }>(
      '/auth/register',
      { method: 'POST', body: { email, password, ...(displayName ? { displayName } : {}) } },
    )
  }

  async function verifyEmail(token: string) {
    return api.request('/auth/verify-email', { method: 'POST', body: { token } })
  }

  async function login(email: string, password: string) {
    // Response may include csrfToken; we deliberately do not store it in JS
    // — the readable dv_csrf cookie is the source for the CSRF header.
    const result = await api.request<{ account?: Account, csrfToken?: string }>(
      '/auth/login',
      { method: 'POST', body: { email, password } },
    )
    await refreshProfile().catch(() => {})
    return result
  }

  async function logout() {
    try {
      await api.request('/auth/logout', { method: 'POST', body: {} })
    } finally {
      state.value = { status: api.enabled.value ? 'guest' : 'disabled', profile: null }
    }
  }

  async function requestPasswordReset(email: string) {
    return api.request<{ devResetToken?: string }>('/auth/password-reset', {
      method: 'POST',
      body: { email },
    })
  }

  async function confirmPasswordReset(token: string, newPassword: string) {
    return api.request('/auth/password-reset', {
      method: 'POST',
      body: { token, newPassword },
    })
  }

  async function updateProfile(patch: { displayName?: string, locale?: string }) {
    const result = await api.request<ProfileResponse>('/profile', { method: 'PATCH', body: patch })
    if (result?.account) state.value = { status: 'authed', profile: { ...state.value.profile, ...result } }
    else await refreshProfile().catch(() => {})
    return result
  }

  async function updateSettings(settings: AccountSettings, version: number) {
    const result = await api.request<{ settings?: AccountSettings, settingsVersion?: number, version?: number }>(
      '/profile/settings',
      { method: 'PATCH', body: { settings, version } },
    )
    if (state.value.profile) {
      state.value = {
        status: 'authed',
        profile: {
          ...state.value.profile,
          settings: result?.settings ?? settings,
          settingsVersion: result?.settingsVersion ?? result?.version ?? version + 1,
        },
      }
    }
    return result
  }

  return {
    state,
    account,
    planLabel,
    apiEnabled: api.enabled,
    oauthStartUrl: api.oauthStartUrl,
    refreshProfile,
    ensureLoaded,
    register,
    verifyEmail,
    login,
    logout,
    requestPasswordReset,
    confirmPasswordReset,
    updateProfile,
    updateSettings,
  }
}
