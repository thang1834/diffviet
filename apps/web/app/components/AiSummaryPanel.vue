<script setup lang="ts">
// AI summary (#69). Two paths, both off by default and both requiring
// fresh per-request consent (no "remember" checkbox):
//  - server AI: GET /ai/status says the operator configured an
//    OpenAI-compatible/Gemini provider; consent is enforced again
//    server-side (403 without it) and the caller must be signed in.
//  - local mock/remote frame from runtime config (labelled mock).
import type { DiffResult } from '@diffviet/diff-core'
import {
  buildAiPayload,
  resolveAiConfig,
  summarizeDiff,
} from '../utils/ai-summary'
import type { AiSummaryPayload } from '../utils/ai-summary'

const props = defineProps<{
  result: DiffResult
  leftName: string
  rightName: string
}>()

const { t, locale } = useLocale()
const runtimeConfig = useRuntimeConfig()
const api = useApi()
const acct = useAccount()

// Server AI status (#69); null until loaded / when backend is off.
const serverAi = ref<{ enabled: boolean, provider?: string, model?: string } | null>(null)
onMounted(async () => {
  if (!api.enabled.value) return
  serverAi.value = await api.request<{ enabled: boolean, provider?: string, model?: string }>('/ai/status').catch(() => null)
})
const serverAiEnabled = computed(() => !!serverAi.value?.enabled)
const signedIn = computed(() => acct.state.value.status === 'authed')
const config = computed(() => resolveAiConfig({
  aiEnabled: runtimeConfig.public.aiEnabled as string | undefined,
  aiProviderLabel: runtimeConfig.public.aiProviderLabel as string | undefined,
  aiProviderKind: runtimeConfig.public.aiProviderKind as string | undefined,
  aiEndpoint: runtimeConfig.public.aiEndpoint as string | undefined,
}))

const showConsent = ref(false)
const busy = ref(false)
const summary = ref('')
const summaryLabel = ref('')
const errorMessage = ref('')
const pendingPayload = ref<AiSummaryPayload | null>(null)

const pick = (vi: string, en: string, zh: string) =>
  locale.value === 'vi' ? vi : locale.value === 'zh' ? zh : en

function askConsent() {
  errorMessage.value = ''
  summary.value = ''
  pendingPayload.value = buildAiPayload({
    leftName: props.leftName,
    rightName: props.rightName,
    stats: props.result.stats,
    rows: props.result.rows,
  })
  showConsent.value = true
}

function cancelConsent() {
  // Nothing was sent; dropping the payload is the whole cancel path.
  showConsent.value = false
  pendingPayload.value = null
}

async function confirmConsent() {
  if (!pendingPayload.value) return
  busy.value = true
  try {
    if (serverAiEnabled.value) {
      // Consent for THIS request only; the server re-checks it and the
      // payload caps before calling the configured provider.
      const result = await api.request<{ summary: string, provider?: string, model?: string }>(
        '/ai/summarize',
        {
          method: 'POST',
          body: {
            consent: true,
            locale: locale.value,
            leftName: pendingPayload.value.leftName,
            rightName: pendingPayload.value.rightName,
            stats: pendingPayload.value.stats,
            sampleLines: pendingPayload.value.sampleLines,
          },
        },
      )
      summary.value = result.summary
      summaryLabel.value = `${result.provider ?? 'AI'}${result.model ? ` · ${result.model}` : ''}`
      return
    }
    const outcome = await summarizeDiff({
      config: config.value,
      payload: pendingPayload.value,
      consent: true,
      locale: locale.value,
    })
    if (outcome.status === 'ok') {
      summary.value = outcome.summary
      summaryLabel.value = outcome.providerKind === 'mock'
        ? pick(`Mock cục bộ (${outcome.providerLabel}) — không gửi dữ liệu đi đâu`,
            `Local mock (${outcome.providerLabel}) — nothing was sent anywhere`,
            `本地 Mock(${outcome.providerLabel})— 未发送任何数据`)
        : outcome.providerLabel
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    busy.value = false
    showConsent.value = false
    pendingPayload.value = null
  }
}
</script>

<template>
  <div v-if="config.enabled || serverAiEnabled" class="space-y-2">
    <UButton size="sm" variant="soft" :disabled="busy" @click="askConsent">
      {{ t('aiSummary') }}{{ !serverAiEnabled && config.providerKind === 'mock' ? ' (mock)' : '' }}
    </UButton>
    <p v-if="serverAiEnabled && !signedIn" class="text-xs text-neutral-500">
      {{ pick('Tóm tắt AI trên máy chủ cần đăng nhập tài khoản.', 'Server AI summary requires signing in.', '服务器 AI 摘要需要登录。') }}
    </p>

    <div
      v-if="showConsent && pendingPayload"
      role="alertdialog"
      aria-modal="false"
      class="max-w-2xl space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
    >
      <p class="font-semibold">
        {{ pick('Đồng ý gửi nội dung để tóm tắt?', 'Consent to send content for summarization?', '同意发送内容以生成摘要?') }}
      </p>
      <p>
        {{ pick(
          `Nội dung sẽ được gửi tới: ${serverAiEnabled ? `${serverAi?.provider ?? 'AI'} (${serverAi?.model ?? ''}) qua máy chủ DiffViet` : config.providerLabel}${!serverAiEnabled && config.providerKind === 'mock' ? ' (mock chạy hoàn toàn trên máy này, không có dữ liệu nào rời khỏi trình duyệt)' : ''}.`,
          `Content will be sent to: ${serverAiEnabled ? `${serverAi?.provider ?? 'AI'} (${serverAi?.model ?? ''}) via the DiffViet server` : config.providerLabel}${!serverAiEnabled && config.providerKind === 'mock' ? ' (mock runs entirely on this device; nothing leaves the browser)' : ''}.`,
          `内容将发送至:${serverAiEnabled ? `${serverAi?.provider ?? 'AI'}(${serverAi?.model ?? ''},经 DiffViet 服务器)` : config.providerLabel}${!serverAiEnabled && config.providerKind === 'mock' ? '(Mock 完全在本机运行,数据不会离开浏览器)' : ''}。`,
        ) }}
      </p>
      <p>
        {{ pick(
          `Gói gửi gồm thống kê diff và tối đa ${pendingPayload.sampleLines.length} dòng thay đổi mẫu (${pendingPayload.payloadChars} ký tự). Đừng gửi nếu nội dung chứa bí mật; nhà cung cấp có thể lưu trữ theo điều khoản của họ. Đồng ý chỉ áp dụng cho lần này.`,
          `The payload is diff statistics plus up to ${pendingPayload.sampleLines.length} sample changed lines (${pendingPayload.payloadChars} characters). Do not send secrets; the provider may retain data under its own terms. Consent applies to this request only.`,
          `发送内容包括差异统计和最多 ${pendingPayload.sampleLines.length} 行变更示例(${pendingPayload.payloadChars} 个字符)。请勿发送机密内容;服务商可能按其条款保留数据。同意仅适用于本次请求。`,
        ) }}
      </p>
      <div class="flex flex-wrap gap-2">
        <UButton size="xs" :loading="busy" @click="confirmConsent">
          {{ pick('Đồng ý gửi lần này', 'Consent and send once', '同意并发送一次') }}
        </UButton>
        <UButton size="xs" variant="soft" :disabled="busy" @click="cancelConsent">
          {{ t('cancel') }}
        </UButton>
      </div>
    </div>

    <p v-if="errorMessage" role="alert" class="text-sm text-red-700 dark:text-red-300">{{ errorMessage }}</p>
    <div v-if="summary" class="max-w-2xl rounded-lg border border-neutral-200 p-3 text-sm dark:border-neutral-800">
      <p class="mb-1 text-xs font-medium text-neutral-500">{{ summaryLabel }}</p>
      <p>{{ summary }}</p>
    </div>
  </div>
</template>
