// Backend API client (phase 3). Auth is an HttpOnly cookie set by the
// server; JS never stores tokens. Mutating requests echo the readable
// `dv_csrf` cookie in the X-CSRF-Token header. When
// NUXT_PUBLIC_API_BASE_URL is empty the backend is off: every call fails
// fast with code `backend_disabled` and the free client-side diff keeps
// working untouched.
import type { Locale } from '../utils/i18n'

export class ApiError extends Error {
  code: string
  status: number
  requestId?: string

  constructor(code: string, status: number, message?: string, requestId?: string) {
    super(message || code)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.requestId = requestId
  }
}

const ERROR_MESSAGES: Record<string, { vi: string, en: string }> = {
  backend_disabled: {
    vi: 'Máy chủ tài khoản chưa được bật (chưa cấu hình API). Diff miễn phí vẫn dùng bình thường ngay trên trình duyệt.',
    en: 'The account server is not enabled yet (no API configured). The free diff still works entirely in your browser.',
  },
  network_error: {
    vi: 'Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.',
    en: 'Could not reach the server. Check your connection and try again.',
  },
  invalid_credentials: { vi: 'Email hoặc mật khẩu không đúng.', en: 'Email or password is incorrect.' },
  email_not_verified: {
    vi: 'Email chưa được xác thực. Hãy nhập mã/token xác thực đã nhận.',
    en: 'Your email is not verified yet. Enter the verification token you received.',
  },
  email_already_registered: { vi: 'Email này đã có tài khoản. Hãy đăng nhập.', en: 'This email already has an account. Please sign in.' },
  account_exists: { vi: 'Email này đã có tài khoản. Hãy đăng nhập.', en: 'This email already has an account. Please sign in.' },
  validation_error: { vi: 'Dữ liệu gửi lên chưa hợp lệ. Kiểm tra lại các trường.', en: 'Some fields are invalid. Please review them.' },
  weak_password: { vi: 'Mật khẩu chưa đủ mạnh theo yêu cầu của máy chủ.', en: 'Password does not meet the server requirements.' },
  invalid_token: { vi: 'Token không hợp lệ hoặc đã hết hạn.', en: 'The token is invalid or has expired.' },
  token_expired: { vi: 'Token đã hết hạn. Hãy yêu cầu token mới.', en: 'The token has expired. Request a new one.' },
  unauthorized: { vi: 'Bạn cần đăng nhập để làm việc này.', en: 'You need to sign in to do this.' },
  forbidden: { vi: 'Bạn không có quyền thực hiện thao tác này.', en: 'You do not have permission to do this.' },
  csrf_failed: { vi: 'Phiên làm việc đã thay đổi (CSRF). Tải lại trang rồi thử lại.', en: 'Your session changed (CSRF check). Reload the page and try again.' },
  not_found: { vi: 'Không tìm thấy dữ liệu yêu cầu.', en: 'The requested data was not found.' },
  share_not_found: { vi: 'Link chia sẻ không tồn tại hoặc đã bị thu hồi.', en: 'This share link does not exist or was revoked.' },
  share_expired: { vi: 'Link chia sẻ đã hết hạn.', en: 'This share link has expired.' },
  share_password_required: { vi: 'Link này cần mật khẩu để mở.', en: 'This link needs a password to open.' },
  invalid_share_password: { vi: 'Mật khẩu link chưa đúng.', en: 'The link password is incorrect.' },
  share_max_views_exceeded: { vi: 'Link đã đạt số lượt xem tối đa.', en: 'This link has reached its maximum view count.' },
  max_views_exceeded: { vi: 'Link đã đạt số lượt xem tối đa.', en: 'This link has reached its maximum view count.' },
  version_conflict: {
    vi: 'Dữ liệu đã bị sửa ở nơi khác (xung đột phiên bản). Tải lại để xem bản mới nhất rồi sửa tiếp.',
    en: 'This data changed elsewhere (version conflict). Reload to see the latest version, then edit again.',
  },
  oauth_not_configured: {
    vi: 'Đăng nhập qua nhà cung cấp này chưa được cấu hình trên máy chủ.',
    en: 'Sign-in with this provider is not configured on the server yet.',
  },
  rate_limited: { vi: 'Thao tác quá nhanh. Chờ một lát rồi thử lại.', en: 'Too many attempts. Wait a moment and try again.' },
  payload_too_large: { vi: 'Nội dung quá lớn so với giới hạn của máy chủ.', en: 'Content exceeds the server size limit.' },
  plan_not_available: { vi: 'Gói này chưa mở bán.', en: 'This plan is not available yet.' },
  quota_exceeded: {
    vi: 'Đã vượt hạn mức (quota) của gói/team. Xem mục sử dụng để biết chi tiết.',
    en: 'Quota exceeded for this plan/team. See the usage section for details.',
  },
  invalid_api_key: { vi: 'API key không hợp lệ hoặc đã bị thu hồi.', en: 'The API key is invalid or was revoked.' },
  team_not_found: { vi: 'Không tìm thấy team (hoặc bạn không thuộc team này).', en: 'Team not found (or you are not a member).' },
  member_exists: { vi: 'Người này đã là thành viên của team.', en: 'This person is already a team member.' },
  invitation_invalid: { vi: 'Lời mời không hợp lệ, đã dùng hoặc đã hết hạn.', en: 'The invitation is invalid, already used, or expired.' },
  invitation_expired: { vi: 'Lời mời đã hết hạn. Hãy xin lời mời mới.', en: 'The invitation has expired. Ask for a new one.' },
  ssrf_blocked: {
    vi: 'URL bị máy chủ chặn vì lý do an toàn (SSRF): chỉ URL công khai http/https mới được tải.',
    en: 'The server blocked this URL for safety (SSRF): only public http/https URLs can be fetched.',
  },
  url_not_allowed: {
    vi: 'URL không được phép tải (địa chỉ nội bộ/riêng tư hoặc scheme không hỗ trợ).',
    en: 'This URL may not be fetched (private/internal address or unsupported scheme).',
  },
  url_fetch_failed: { vi: 'Máy chủ không tải được URL này. Kiểm tra link rồi thử lại.', en: 'The server could not fetch this URL. Check the link and retry.' },
  url_host_blocked: {
    vi: 'URL bị chặn vì host trỏ tới địa chỉ riêng tư/nội bộ (chống SSRF). Chỉ URL công khai mới tải được.',
    en: 'URL blocked: the host resolves to a private/internal address (SSRF protection). Only public URLs can be fetched.',
  },
  url_content_type_blocked: {
    vi: 'URL trả về loại nội dung không phải text nên không tải để diff được.',
    en: 'The URL returned non-text content, so it cannot be fetched for diffing.',
  },
  api_key_scope_missing: { vi: 'API key thiếu scope cần thiết cho thao tác này.', en: 'The API key lacks the scope required for this operation.' },
  oidc_not_configured: {
    vi: 'Đăng nhập SSO (OIDC) chưa được cấu hình trên máy chủ.',
    en: 'SSO (OIDC) sign-in is not configured on the server yet.',
  },
  billing_not_configured: {
    vi: 'Thanh toán chưa được cấu hình trên máy chủ (thiếu khoá nhà cung cấp).',
    en: 'Billing is not configured on the server (missing provider credentials).',
  },
  checkout_required: {
    vi: 'Nâng cấp gói cần qua thanh toán (checkout).',
    en: 'Plan upgrades go through checkout.',
  },
  oauth_email_not_verified: {
    vi: 'Email tại nhà cung cấp chưa được xác thực; hãy xác thực rồi đăng nhập lại.',
    en: 'Your provider email is not verified; verify it and sign in again.',
  },
  ai_not_configured: {
    vi: 'Tóm tắt AI chưa được cấu hình trên máy chủ.',
    en: 'AI summary is not configured on the server.',
  },
  ai_consent_required: {
    vi: 'Cần đồng ý gửi nội dung cho lần tóm tắt này.',
    en: 'Consent is required for this summary request.',
  },
}

export function translateApiError(error: unknown, locale: Locale): string {
  if (error instanceof ApiError) {
    const known = ERROR_MESSAGES[error.code]
    if (known) return known[locale === 'zh' ? 'en' : locale] // zh fallback (#73)
    if (error.message && error.message !== error.code) return error.message
    return locale === 'vi'
      ? `Máy chủ trả lỗi (${error.code}). Thử lại sau.`
      : `The server returned an error (${error.code}). Try again later.`
  }
  return error instanceof Error ? error.message : String(error)
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null
  for (const part of document.cookie.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === 'dv_csrf') return decodeURIComponent(rest.join('='))
  }
  return null
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT'
  body?: unknown
  headers?: Record<string, string>
  /** Internal: prevents refresh loops. */
  retried?: boolean
}

export function useApi() {
  const config = useRuntimeConfig()
  const baseUrl = String(config.public.apiBaseUrl ?? '').replace(/\/+$/, '')
  const enabled = computed(() => baseUrl.length > 0)

  function oauthStartUrl(provider: 'google' | 'github'): string {
    return `${baseUrl}/api/v1/auth/oauth/${provider}/start`
  }

  async function rawRequest<T>(path: string, options: ApiRequestOptions): Promise<T> {
    if (!baseUrl) throw new ApiError('backend_disabled', 0)
    const method = options.method ?? 'GET'
    const headers: Record<string, string> = { Accept: 'application/json', ...options.headers }
    if (options.body !== undefined) headers['Content-Type'] = 'application/json'
    if (method !== 'GET') {
      const csrf = readCsrfCookie()
      if (csrf) headers['X-CSRF-Token'] = csrf
    }
    let response: Response
    try {
      response = await fetch(`${baseUrl}/api/v1${path}`, {
        method,
        headers,
        credentials: 'include',
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      })
    } catch {
      throw new ApiError('network_error', 0)
    }
    const text = await response.text()
    let data: unknown = null
    if (text) {
      try { data = JSON.parse(text) } catch { data = null }
    }
    if (!response.ok) {
      const err = (data as { error?: { code?: string, message?: string, request_id?: string } } | null)?.error
      throw new ApiError(
        err?.code ?? `http_${response.status}`,
        response.status,
        err?.message,
        err?.request_id,
      )
    }
    return data as T
  }

  async function request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    try {
      return await rawRequest<T>(path, options)
    } catch (error) {
      // One silent refresh attempt on 401 (expired access cookie), then a
      // single retry. Auth endpoints themselves never trigger this.
      const isAuthPath = path.startsWith('/auth/')
      if (error instanceof ApiError && error.status === 401 && !options.retried && !isAuthPath) {
        try {
          await rawRequest('/auth/refresh', { method: 'POST', body: {} })
        } catch {
          throw error
        }
        return rawRequest<T>(path, { ...options, retried: true })
      }
      throw error
    }
  }

  return { baseUrl, enabled, request, oauthStartUrl }
}

/** Tolerant list extraction: backend may return an array or a wrapper. */
export function asArray<T>(data: unknown, keys: string[]): T[] {
  if (Array.isArray(data)) return data as T[]
  if (data && typeof data === 'object') {
    for (const key of keys) {
      const value = (data as Record<string, unknown>)[key]
      if (Array.isArray(value)) return value as T[]
    }
  }
  return []
}

/** Tolerant object extraction: `{team: {...}}` or the object itself. */
export function unwrapObject<T extends Record<string, unknown>>(data: unknown, keys: string[]): T | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const record = data as Record<string, unknown>
  for (const key of keys) {
    const value = record[key]
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as T
  }
  return record as T
}

/** Render unknown usage/quota payloads as label/value rows without faking data. */
export function objectEntries(value: unknown): [string, string][] {
  if (!value || typeof value !== 'object') return []
  if (Array.isArray(value)) {
    return value.map((item, index) => [String(index + 1), displayValue(item)] as [string, string])
  }
  return Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== null && item !== undefined)
    .map(([key, item]) => [key, displayValue(item)] as [string, string])
}

export function displayValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}
