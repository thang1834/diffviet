// AI diff summary — opt-in frame (feature #69).
//
// Gates, in order, all enforced here (not just in the UI):
//   1. Off by default: nothing is offered or sent unless runtime config
//      explicitly enables it (NUXT_PUBLIC_AI_ENABLED=1). No provider,
//      price or domain is chosen in code — the operator configures a
//      provider label + endpoint, or the built-in local mock.
//   2. Per-request consent: `summarizeDiff` refuses to call any provider
//      unless the caller passes `consent: true` for THIS request. There
//      is deliberately no "remember my choice" path in this frame.
//   3. The mock provider is deterministic, runs 100% locally from diff
//      statistics, and is always labelled as a mock — it is a frame for
//      the UX/consent flow, not an AI model.
//
// What would be sent to a real provider is exactly `AiSummaryPayload`
// (stats + a capped sample of changed lines); the consent UI shows the
// provider label, line count and character count from that payload.

export interface AiConfig {
  enabled: boolean
  /** Human label shown in the consent dialog, e.g. the operator's provider name. */
  providerLabel: string
  /** 'mock' = local deterministic summary; 'remote' = POST to endpoint. */
  providerKind: 'mock' | 'remote'
  /** Operator-configured endpoint for the remote adapter; '' when unset. */
  endpoint: string
}

export const AI_DISABLED: AiConfig = {
  enabled: false,
  providerLabel: '',
  providerKind: 'mock',
  endpoint: '',
}

/** Resolve config from Nuxt public runtime config values (strings). */
export function resolveAiConfig(raw: {
  aiEnabled?: string
  aiProviderLabel?: string
  aiProviderKind?: string
  aiEndpoint?: string
} | undefined | null): AiConfig {
  if (!raw || raw.aiEnabled !== '1') return { ...AI_DISABLED }
  const kind = raw.aiProviderKind === 'remote' ? 'remote' : 'mock'
  const endpoint = (raw.aiEndpoint ?? '').trim()
  return {
    enabled: true,
    providerLabel: (raw.aiProviderLabel ?? '').trim()
      || (kind === 'mock' ? 'Mock (cục bộ)' : 'Nhà cung cấp chưa đặt tên'),
    providerKind: kind,
    endpoint,
  }
}

export interface AiSummaryPayload {
  leftName: string
  rightName: string
  stats: { added: number, removed: number, changed: number, unchanged: number, hunks: number }
  /** Capped sample of changed lines, prefixed - / + / ~ . */
  sampleLines: string[]
  /** Total characters that would leave the device (payload JSON length). */
  payloadChars: number
}

export const MAX_SAMPLE_LINES = 80
export const MAX_SAMPLE_LINE_CHARS = 240

interface RowLike {
  type: 'equal' | 'add' | 'remove' | 'change'
  leftText: string | null
  rightText: string | null
}

export function buildAiPayload(input: {
  leftName: string
  rightName: string
  stats: AiSummaryPayload['stats']
  rows: RowLike[]
}): AiSummaryPayload {
  const sampleLines: string[] = []
  for (const row of input.rows) {
    if (sampleLines.length >= MAX_SAMPLE_LINES) break
    const clip = (text: string) => text.length > MAX_SAMPLE_LINE_CHARS
      ? `${text.slice(0, MAX_SAMPLE_LINE_CHARS)}…`
      : text
    if (row.type === 'remove' && row.leftText !== null) sampleLines.push(`- ${clip(row.leftText)}`)
    else if (row.type === 'add' && row.rightText !== null) sampleLines.push(`+ ${clip(row.rightText)}`)
    else if (row.type === 'change') {
      if (row.leftText !== null && sampleLines.length < MAX_SAMPLE_LINES) sampleLines.push(`- ${clip(row.leftText)}`)
      if (row.rightText !== null && sampleLines.length < MAX_SAMPLE_LINES) sampleLines.push(`+ ${clip(row.rightText)}`)
    }
  }
  const payload: AiSummaryPayload = {
    leftName: input.leftName,
    rightName: input.rightName,
    stats: input.stats,
    sampleLines,
    payloadChars: 0,
  }
  payload.payloadChars = JSON.stringify({ ...payload, payloadChars: 0 }).length
  return payload
}

export interface AiProvider {
  label: string
  kind: 'mock' | 'remote'
  summarize: (payload: AiSummaryPayload) => Promise<string>
}

/**
 * Deterministic local "summary" from statistics only. No network, no
 * model — labelled mock wherever it is shown. Same payload in, same
 * text out (asserted in tests).
 */
export function mockSummarize(payload: AiSummaryPayload, locale: 'vi' | 'en' | 'zh' = 'vi'): string {
  const { added, removed, changed, unchanged, hunks } = payload.stats
  const total = added + removed + changed + unchanged
  const touched = added + removed + changed
  const pct = total === 0 ? 0 : Math.round((touched / total) * 100)
  if (locale === 'en') {
    if (hunks === 0) return `[Mock] No differences between ${payload.leftName} and ${payload.rightName}.`
    return `[Mock] ${hunks} change block(s): +${added} added, −${removed} removed, ${changed} changed lines (${pct}% of ${total} lines touched). Generated locally from statistics — no AI model was called.`
  }
  if (locale === 'zh') {
    if (hunks === 0) return `[Mock] ${payload.leftName} 与 ${payload.rightName} 无差异。`
    return `[Mock] ${hunks} 个变更块:+${added} 行新增,−${removed} 行删除,${changed} 行修改(涉及 ${total} 行中的 ${pct}%)。由本地统计生成,未调用任何 AI 模型。`
  }
  if (hunks === 0) return `[Mock] Không có khác biệt giữa ${payload.leftName} và ${payload.rightName}.`
  return `[Mock] ${hunks} khối thay đổi: +${added} dòng thêm, −${removed} dòng xoá, ${changed} dòng sửa (${pct}% trong ${total} dòng). Tạo cục bộ từ thống kê — không gọi mô hình AI nào.`
}

export function createMockProvider(label: string, locale: 'vi' | 'en' | 'zh' = 'vi'): AiProvider {
  return {
    label,
    kind: 'mock',
    summarize: async payload => mockSummarize(payload, locale),
  }
}

/**
 * Generic remote adapter frame: POSTs the payload JSON to the operator's
 * endpoint and expects `{ summary: string }`. Which provider sits behind
 * that endpoint (and its pricing/retention) is an operator decision this
 * code deliberately does not make. Never constructed unless enabled.
 */
export function createRemoteProvider(
  config: AiConfig,
  fetchFn: typeof fetch = fetch,
): AiProvider {
  return {
    label: config.providerLabel,
    kind: 'remote',
    summarize: async (payload) => {
      if (!config.endpoint) throw new Error('AI endpoint is not configured')
      const response = await fetchFn(config.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!response.ok) throw new Error(`AI provider responded ${response.status}`)
      const data = await response.json() as { summary?: unknown }
      if (typeof data.summary !== 'string' || !data.summary) {
        throw new Error('AI provider returned no summary')
      }
      return data.summary
    },
  }
}

export type AiSummaryOutcome =
  | { status: 'disabled' }
  | { status: 'consent-required', providerLabel: string, payloadChars: number, sampleLines: number }
  | { status: 'ok', summary: string, providerLabel: string, providerKind: 'mock' | 'remote' }

/**
 * The single entry point the UI calls. Without `consent: true` for this
 * exact request the provider is never invoked — the consent dialog's
 * cancel path simply never reaches here with consent.
 */
export async function summarizeDiff(input: {
  config: AiConfig
  payload: AiSummaryPayload
  consent: boolean
  /** Injectable for tests; defaults to the provider implied by config. */
  provider?: AiProvider
  locale?: 'vi' | 'en' | 'zh'
}): Promise<AiSummaryOutcome> {
  const { config, payload } = input
  if (!config.enabled) return { status: 'disabled' }
  if (!input.consent) {
    return {
      status: 'consent-required',
      providerLabel: config.providerLabel,
      payloadChars: payload.payloadChars,
      sampleLines: payload.sampleLines.length,
    }
  }
  const provider = input.provider
    ?? (config.providerKind === 'remote'
      ? createRemoteProvider(config)
      : createMockProvider(config.providerLabel, input.locale ?? 'vi'))
  const summary = await provider.summarize(payload)
  return { status: 'ok', summary, providerLabel: provider.label, providerKind: provider.kind }
}
