<script setup lang="ts">
// Team workspace (phase 4): teams, members/invitations, share grants,
// shared profiles, usage/quota, API keys and webhooks. Cookie + CSRF via
// useApi exactly like phase 3. Nothing is faked: empty lists and server
// errors (401/403/quota/409) are shown as-is.
import { ApiError, asArray, displayValue, objectEntries, translateApiError, unwrapObject } from '../composables/useApi'

const { locale, prefix } = useLocale()
const api = useApi()
const acct = useAccount()
const { state } = acct

useSeoMeta({ title: () => locale.value === 'vi' ? 'Team — DiffViet' : 'Team — DiffViet' })
useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] })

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
    errors[section] = err instanceof ApiError && err.status === 409
      ? L.value.conflict409
      : translateApiError(err, locale.value)
  } finally {
    busyKey.value = ''
  }
}

const L = computed(() => locale.value === 'vi' ? {
  title: 'Team',
  intro: 'Quản lý team, thành viên, quyền chia sẻ, profile dùng chung, hạn mức, API key và webhook. Diff miễn phí không cần team.',
  disabled: 'Máy chủ tài khoản chưa được bật (chưa cấu hình NUXT_PUBLIC_API_BASE_URL) nên tính năng team chưa dùng được.',
  guest: 'Bạn chưa đăng nhập. Đăng nhập để tạo/quản lý team.',
  goAccount: 'Tới trang tài khoản',
  loading: 'Đang kiểm tra phiên đăng nhập…',
  refresh: 'Tải lại', create: 'Tạo', save: 'Lưu', delete: 'Xoá', remove: 'Gỡ',
  teams: 'Team của tôi', noTeams: 'Chưa có team nào. Tạo team đầu tiên bên dưới.',
  teamName: 'Tên team', createTeam: 'Tạo team', rename: 'Đổi tên team', renamed: 'Đã đổi tên team.',
  selectTeam: 'Chọn một team để quản lý thành viên, quyền, profile và hạn mức.',
  members: 'Thành viên', noMembers: 'Chưa tải được thành viên nào.',
  role: 'Vai trò', changeRole: 'Đổi vai', roleChanged: 'Đã đổi vai trò.', memberRemoved: 'Đã gỡ thành viên.',
  invite: 'Mời thành viên', inviteEmail: 'Email người được mời', sendInvite: 'Gửi lời mời',
  inviteSent: 'Đã tạo lời mời. Người được mời dùng token trong email để tham gia.',
  inviteTokenDev: 'Token mời (chỉ máy chủ dev mới trả về, gửi cho người được mời):',
  acceptInvite: 'Tham gia bằng token mời', inviteToken: 'Token mời', accept: 'Tham gia team',
  accepted: 'Đã tham gia team.',
  grants: 'Quyền chia sẻ cho team (share grants)',
  grantsNote: 'Cấp quyền xem/bình luận/sửa một link chia sẻ cho cả team, một vai trò, hoặc một tài khoản cụ thể.',
  shareId: 'ID link chia sẻ', permission: 'Quyền', grantee: 'ID tài khoản được cấp (tuỳ chọn)',
  grantRole: 'Hoặc cấp theo vai trò (tuỳ chọn)', allRoles: '(mọi vai trò)',
  addGrant: 'Cấp quyền', grantAdded: 'Đã cấp quyền.', grantRemoved: 'Đã thu hồi quyền.',
  noGrants: 'Chưa có quyền chia sẻ nào cho team này.',
  teamShares: 'Link chia sẻ của team', noTeamShares: 'Team chưa có link chia sẻ nào.',
  profiles: 'Profile cài đặt dùng chung',
  profilesNote: 'Settings là JSON (vd {"ignoreDiacritics":true}). Sửa profile kèm số version; nếu người khác đã sửa trước, máy chủ trả 409 và bạn cần tải lại.',
  profileName: 'Tên profile', profileSettings: 'Settings (JSON)', profileVersion: 'Version',
  createProfile: 'Tạo profile', saveProfile: 'Lưu profile', profileSaved: 'Đã lưu profile.',
  profileDeleted: 'Đã xoá profile.', edit: 'Sửa', cancelEdit: 'Huỷ sửa', noProfiles: 'Chưa có profile nào.',
  badJson: 'Settings không phải JSON hợp lệ.',
  conflict409: 'Xung đột phiên bản (409): dữ liệu đã bị sửa ở nơi khác. Hãy tải lại để xem bản mới nhất rồi sửa tiếp.',
  usage: 'Sử dụng & hạn mức', totals: 'Tổng', quota: 'Hạn mức', warnings: 'Cảnh báo hạn mức',
  byMember: 'Theo thành viên', byApiKey: 'Theo API key', noUsage: 'Chưa có dữ liệu sử dụng.',
  apiKeys: 'API key',
  apiKeysNote: 'API key gọi POST /api/v1/diff bằng header X-Api-Key. Secret chỉ hiện một lần lúc tạo — hãy lưu ngay. Trang này không gọi API thay bạn.',
  keyName: 'Tên key', scopes: 'Scopes (cách nhau bằng dấu phẩy: diff:text, diff:json, diff:file, url:fetch)',
  keyForTeam: 'Gắn với team đang chọn', createKey: 'Tạo API key', keyCreated: 'Đã tạo API key.',
  secretOnce: 'Secret (chỉ hiện lần này):', copy: 'Copy', copied: 'Đã copy.',
  dismissSecret: 'Đã lưu, ẩn secret', keyDeleted: 'Đã thu hồi API key.', noKeys: 'Chưa có API key nào.',
  curlExample: 'Ví dụ gọi API diff bằng curl:',
  webhooks: 'Webhook',
  webhooksNote: 'Máy chủ gửi POST tới URL của bạn khi sự kiện xảy ra, ký bằng secret (chỉ hiện một lần lúc tạo).',
  webhookUrl: 'URL nhận webhook (https)', events: 'Sự kiện (cách nhau bằng dấu phẩy: team.created, share.grant_created, share.expired, api.diff_completed, quota.warning, webhook.test)',
  webhookForTeam: 'Gắn với team đang chọn', createWebhook: 'Tạo webhook', webhookCreated: 'Đã tạo webhook.',
  webhookDeleted: 'Đã xoá webhook.', noWebhooks: 'Chưa có webhook nào.',
  deliveries: 'Lượt gửi gần đây', noDeliveries: 'Chưa có lượt gửi nào.', test: 'Gửi thử',
  testSent: 'Đã yêu cầu gửi thử; xem kết quả ở lượt gửi gần đây.',
  confirmDelete: 'Chắc chắn xoá/gỡ mục này?',
} : {
  title: 'Team',
  intro: 'Manage teams, members, share permissions, shared profiles, quota, API keys and webhooks. The free diff needs no team.',
  disabled: 'The account server is not enabled yet (NUXT_PUBLIC_API_BASE_URL is not configured), so team features are unavailable.',
  guest: 'You are not signed in. Sign in to create and manage teams.',
  goAccount: 'Go to account page',
  loading: 'Checking your session…',
  refresh: 'Reload', create: 'Create', save: 'Save', delete: 'Delete', remove: 'Remove',
  teams: 'My teams', noTeams: 'No teams yet. Create your first team below.',
  teamName: 'Team name', createTeam: 'Create team', rename: 'Rename team', renamed: 'Team renamed.',
  selectTeam: 'Select a team to manage members, grants, profiles and quota.',
  members: 'Members', noMembers: 'No members loaded.',
  role: 'Role', changeRole: 'Change role', roleChanged: 'Role updated.', memberRemoved: 'Member removed.',
  invite: 'Invite member', inviteEmail: 'Invitee email', sendInvite: 'Send invitation',
  inviteSent: 'Invitation created. The invitee joins with the token from their email.',
  inviteTokenDev: 'Invite token (only returned by dev servers; send it to the invitee):',
  acceptInvite: 'Join with an invite token', inviteToken: 'Invite token', accept: 'Join team',
  accepted: 'Joined the team.',
  grants: 'Team share grants',
  grantsNote: 'Grant view/comment/edit on a share link to the whole team, a role, or one account.',
  shareId: 'Share link ID', permission: 'Permission', grantee: 'Grantee account ID (optional)',
  grantRole: 'Or grant by role (optional)', allRoles: '(all roles)',
  addGrant: 'Add grant', grantAdded: 'Grant added.', grantRemoved: 'Grant revoked.',
  noGrants: 'No share grants for this team yet.',
  teamShares: 'Team share links', noTeamShares: 'This team has no share links yet.',
  profiles: 'Shared settings profiles',
  profilesNote: 'Settings is JSON (e.g. {"ignoreDiacritics":true}). Edits carry the version; if someone else saved first the server returns 409 and you must reload.',
  profileName: 'Profile name', profileSettings: 'Settings (JSON)', profileVersion: 'Version',
  createProfile: 'Create profile', saveProfile: 'Save profile', profileSaved: 'Profile saved.',
  profileDeleted: 'Profile deleted.', edit: 'Edit', cancelEdit: 'Cancel edit', noProfiles: 'No profiles yet.',
  badJson: 'Settings is not valid JSON.',
  conflict409: 'Version conflict (409): this changed elsewhere. Reload to see the latest version, then edit again.',
  usage: 'Usage & quota', totals: 'Totals', quota: 'Quota', warnings: 'Quota warnings',
  byMember: 'By member', byApiKey: 'By API key', noUsage: 'No usage data yet.',
  apiKeys: 'API keys',
  apiKeysNote: 'API keys call POST /api/v1/diff with the X-Api-Key header. The secret is shown once at creation — save it now. This page never calls the API for you.',
  keyName: 'Key name', scopes: 'Scopes (comma-separated: diff:text, diff:json, diff:file, url:fetch)',
  keyForTeam: 'Attach to selected team', createKey: 'Create API key', keyCreated: 'API key created.',
  secretOnce: 'Secret (shown only this once):', copy: 'Copy', copied: 'Copied.',
  dismissSecret: 'Saved, hide secret', keyDeleted: 'API key revoked.', noKeys: 'No API keys yet.',
  curlExample: 'Example curl call to the diff API:',
  webhooks: 'Webhooks',
  webhooksNote: 'The server POSTs to your URL when events happen, signed with the secret (shown once at creation).',
  webhookUrl: 'Webhook URL (https)', events: 'Events (comma-separated: team.created, share.grant_created, share.expired, api.diff_completed, quota.warning, webhook.test)',
  webhookForTeam: 'Attach to selected team', createWebhook: 'Create webhook', webhookCreated: 'Webhook created.',
  webhookDeleted: 'Webhook deleted.', noWebhooks: 'No webhooks yet.',
  deliveries: 'Recent deliveries', noDeliveries: 'No deliveries yet.', test: 'Send test',
  testSent: 'Test requested; see the result under recent deliveries.',
  confirmDelete: 'Really delete/remove this?',
})

const inputCls = 'mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700'
const sectionCls = 'space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800'
const ROLES = ['owner', 'admin', 'member', 'viewer']

interface Team { id: string, name?: string, role?: string, myRole?: string, createdAt?: string }
interface Member { id?: string, accountId?: string, email?: string, displayName?: string | null, role?: string }
interface Grant { id: string, shareId?: string, permission?: string, granteeAccountId?: string | null, granteeRole?: string | null, role?: string | null, createdAt?: string }
interface TeamShare { id: string, title?: string | null, permission?: string, createdAt?: string, expiresAt?: string | null }
interface TeamProfile { id: string, name?: string, settings?: unknown, version?: number, updatedAt?: string }
interface ApiKeyItem { id: string, name?: string, scopes?: string[], teamId?: string | null, prefix?: string, createdAt?: string, lastUsedAt?: string | null }
interface WebhookItem { id: string, url?: string, events?: string[], teamId?: string | null, active?: boolean, createdAt?: string }
interface Delivery { id?: string, event?: string, status?: string, statusCode?: number, responseStatus?: number, success?: boolean, error?: string | null, createdAt?: string, [key: string]: unknown }

// --- teams ----------------------------------------------------------------
const teams = ref<Team[]>([])
const selectedTeamId = ref('')
const newTeamName = ref('')
const renameTeamName = ref('')
const selectedTeam = computed(() => teams.value.find(team => team.id === selectedTeamId.value) ?? null)

async function loadTeams() {
  teams.value = asArray<Team>(await api.request('/teams'), ['teams', 'items'])
  if (selectedTeamId.value && !teams.value.some(team => team.id === selectedTeamId.value)) {
    selectedTeamId.value = ''
  }
  if (!selectedTeamId.value && teams.value[0]) await selectTeam(teams.value[0].id)
}

function createTeam() {
  return act('teams', async () => {
    const data = await api.request('/teams', { method: 'POST', body: { name: newTeamName.value.trim() } })
    newTeamName.value = ''
    await loadTeams()
    const created = unwrapObject<Record<string, unknown>>(data, ['team'])
    if (created?.id) await selectTeam(String(created.id))
  })
}

function renameTeam() {
  return act('teams', async () => {
    await api.request(`/teams/${encodeURIComponent(selectedTeamId.value)}`, {
      method: 'PATCH',
      body: { name: renameTeamName.value.trim() },
    })
    await loadTeams()
    return L.value.renamed
  })
}

async function selectTeam(id: string) {
  selectedTeamId.value = id
  renameTeamName.value = teams.value.find(team => team.id === id)?.name ?? ''
  await Promise.all([
    act('members', loadMembers),
    act('grants', loadGrants),
    act('profiles', loadProfiles),
    act('usage', loadUsage),
  ])
}

// --- members & invitations --------------------------------------------------
const members = ref<Member[]>([])
const memberRoles = reactive<Record<string, string>>({})
const inviteEmail = ref('')
const inviteRole = ref('member')
const shownInviteToken = ref('')
const acceptToken = ref('')

function memberId(member: Member): string {
  return member.accountId ?? member.id ?? ''
}

async function loadMembers() {
  if (!selectedTeamId.value) return
  members.value = asArray<Member>(
    await api.request(`/teams/${encodeURIComponent(selectedTeamId.value)}/members`),
    ['members', 'items'],
  )
  for (const member of members.value) memberRoles[memberId(member)] = member.role ?? 'member'
}

function changeRole(member: Member) {
  return act('members', async () => {
    await api.request(
      `/teams/${encodeURIComponent(selectedTeamId.value)}/members/${encodeURIComponent(memberId(member))}`,
      { method: 'PATCH', body: { role: memberRoles[memberId(member)] } },
    )
    await loadMembers()
    return L.value.roleChanged
  })
}

function removeMember(member: Member) {
  if (!confirm(L.value.confirmDelete)) return
  return act('members', async () => {
    await api.request(
      `/teams/${encodeURIComponent(selectedTeamId.value)}/members/${encodeURIComponent(memberId(member))}`,
      { method: 'DELETE' },
    )
    await loadMembers()
    return L.value.memberRemoved
  })
}

function sendInvite() {
  return act('members', async () => {
    shownInviteToken.value = ''
    const data = await api.request<{ inviteToken?: string }>(
      `/teams/${encodeURIComponent(selectedTeamId.value)}/invitations`,
      { method: 'POST', body: { email: inviteEmail.value.trim(), role: inviteRole.value } },
    )
    inviteEmail.value = ''
    if (data?.inviteToken) shownInviteToken.value = data.inviteToken
    return L.value.inviteSent
  })
}

function acceptInvite() {
  return act('teams', async () => {
    await api.request('/teams/invitations/accept', {
      method: 'POST',
      body: { token: acceptToken.value.trim() },
    })
    acceptToken.value = ''
    await loadTeams()
    return L.value.accepted
  })
}

// --- share grants & team shares ---------------------------------------------
const grants = ref<Grant[]>([])
const teamShares = ref<TeamShare[]>([])
const grantShareId = ref('')
const grantPermission = ref<'view' | 'comment' | 'edit'>('view')
const grantAccountId = ref('')
const grantRole = ref('')

async function loadGrants() {
  if (!selectedTeamId.value) return
  const id = encodeURIComponent(selectedTeamId.value)
  const [grantData, shareData] = await Promise.all([
    api.request(`/teams/${id}/share-grants`),
    api.request(`/teams/${id}/shares`).catch(() => []),
  ])
  grants.value = asArray<Grant>(grantData, ['shareGrants', 'grants', 'items'])
  teamShares.value = asArray<TeamShare>(shareData, ['shares', 'items'])
}

function addGrant() {
  return act('grants', async () => {
    await api.request(`/teams/${encodeURIComponent(selectedTeamId.value)}/share-grants`, {
      method: 'POST',
      body: {
        shareId: grantShareId.value.trim(),
        permission: grantPermission.value,
        ...(grantAccountId.value.trim() ? { granteeAccountId: grantAccountId.value.trim() } : {}),
        ...(!grantAccountId.value.trim() && grantRole.value ? { role: grantRole.value, granteeRole: grantRole.value } : {}),
      },
    })
    grantShareId.value = ''
    grantAccountId.value = ''
    await loadGrants()
    return L.value.grantAdded
  })
}

function removeGrant(grant: Grant) {
  if (!confirm(L.value.confirmDelete)) return
  return act('grants', async () => {
    await api.request(
      `/teams/${encodeURIComponent(selectedTeamId.value)}/share-grants/${encodeURIComponent(grant.id)}`,
      { method: 'DELETE' },
    )
    await loadGrants()
    return L.value.grantRemoved
  })
}

// --- shared profiles ----------------------------------------------------------
const profiles = ref<TeamProfile[]>([])
const editingProfileId = ref('')
const profileName = ref('')
const profileSettingsText = ref('{\n  "ignoreDiacritics": true\n}')
const profileVersion = ref<number | undefined>(undefined)

async function loadProfiles() {
  if (!selectedTeamId.value) return
  profiles.value = asArray<TeamProfile>(
    await api.request(`/teams/${encodeURIComponent(selectedTeamId.value)}/profiles`),
    ['profiles', 'items'],
  )
}

function parseSettings(): unknown {
  try {
    return JSON.parse(profileSettingsText.value || '{}')
  } catch {
    throw new Error(L.value.badJson)
  }
}

function startEditProfile(profile: TeamProfile) {
  editingProfileId.value = profile.id
  profileName.value = profile.name ?? ''
  profileSettingsText.value = JSON.stringify(profile.settings ?? {}, null, 2)
  profileVersion.value = profile.version
}

function cancelEditProfile() {
  editingProfileId.value = ''
  profileName.value = ''
  profileVersion.value = undefined
}

function saveProfile() {
  return act('profiles', async () => {
    const settings = parseSettings()
    const teamId = encodeURIComponent(selectedTeamId.value)
    if (editingProfileId.value) {
      await api.request(`/teams/${teamId}/profiles/${encodeURIComponent(editingProfileId.value)}`, {
        method: 'PATCH',
        body: { name: profileName.value.trim(), settings, version: profileVersion.value },
      })
    } else {
      await api.request(`/teams/${teamId}/profiles`, {
        method: 'POST',
        body: { name: profileName.value.trim(), settings },
      })
    }
    cancelEditProfile()
    await loadProfiles()
    return L.value.profileSaved
  })
}

function deleteProfile(profile: TeamProfile) {
  if (!confirm(L.value.confirmDelete)) return
  return act('profiles', async () => {
    await api.request(
      `/teams/${encodeURIComponent(selectedTeamId.value)}/profiles/${encodeURIComponent(profile.id)}`,
      { method: 'DELETE' },
    )
    if (editingProfileId.value === profile.id) cancelEditProfile()
    await loadProfiles()
    return L.value.profileDeleted
  })
}

// --- usage / quota --------------------------------------------------------------
const usage = ref<Record<string, unknown> | null>(null)
const usageWarnings = computed<string[]>(() => {
  const warnings = usage.value?.warnings
  if (!Array.isArray(warnings)) return []
  return warnings.map((warning) => {
    if (warning && typeof warning === 'object') {
      const record = warning as Record<string, unknown>
      return String(record.message ?? record.code ?? displayValue(warning))
    }
    return String(warning)
  })
})

function breakdownRows(value: unknown): [string, string][] {
  if (Array.isArray(value)) {
    return value.map((item, index) => {
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>
        const label = String(record.email ?? record.name ?? record.accountId ?? record.apiKeyId ?? record.id ?? index + 1)
        const amount = record.credits ?? record.count ?? record.total ?? record.requests ?? record.used
        return [label, amount !== undefined ? displayValue(amount) : displayValue(item)] as [string, string]
      }
      return [String(index + 1), displayValue(item)] as [string, string]
    })
  }
  return objectEntries(value)
}

async function loadUsage() {
  if (!selectedTeamId.value) return
  usage.value = unwrapObject<Record<string, unknown>>(
    await api.request(`/teams/${encodeURIComponent(selectedTeamId.value)}/usage`),
    ['usage'],
  )
}

// --- API keys ---------------------------------------------------------------------
const apiKeys = ref<ApiKeyItem[]>([])
const keyName = ref('')
const keyScopes = ref('diff:text')
const keyForTeam = ref(true)
const shownKeySecret = ref('')

async function loadApiKeys() {
  apiKeys.value = asArray<ApiKeyItem>(await api.request('/api-keys'), ['apiKeys', 'keys', 'items'])
}

function createApiKey() {
  return act('apikeys', async () => {
    shownKeySecret.value = ''
    const data = await api.request<{ secret?: string }>('/api-keys', {
      method: 'POST',
      body: {
        name: keyName.value.trim(),
        scopes: keyScopes.value.split(',').map(scope => scope.trim()).filter(Boolean),
        ...(keyForTeam.value && selectedTeamId.value ? { teamId: selectedTeamId.value } : {}),
      },
    })
    keyName.value = ''
    if (data?.secret) shownKeySecret.value = data.secret
    await loadApiKeys()
    return L.value.keyCreated
  })
}

function deleteApiKey(key: ApiKeyItem) {
  if (!confirm(L.value.confirmDelete)) return
  return act('apikeys', async () => {
    await api.request(`/api-keys/${encodeURIComponent(key.id)}`, { method: 'DELETE' })
    await loadApiKeys()
    return L.value.keyDeleted
  })
}

const curlExample = computed(() => {
  const base = api.baseUrl || 'https://diffviet.example'
  const secret = shownKeySecret.value || 'YOUR_API_KEY_SECRET'
  return [
    `curl -X POST ${base}/api/v1/diff \\`,
    `  -H "X-Api-Key: ${secret}" \\`,
    '  -H "Content-Type: application/json" \\',
    '  -d \'{"left":"dòng cũ","right":"dòng mới","format":"text"}\'',
  ].join('\n')
})

async function copyText(text: string, section: string) {
  await navigator.clipboard.writeText(text).catch(() => {})
  notices[section] = L.value.copied
}

// --- webhooks ------------------------------------------------------------------------
const webhooks = ref<WebhookItem[]>([])
const webhookUrl = ref('')
const webhookEvents = ref('')
const webhookForTeam = ref(true)
const shownWebhookSecret = ref('')
const deliveries = reactive<Record<string, Delivery[]>>({})

async function loadWebhooks() {
  webhooks.value = asArray<WebhookItem>(await api.request('/webhooks'), ['webhooks', 'items'])
}

function createWebhook() {
  return act('webhooks', async () => {
    shownWebhookSecret.value = ''
    const data = await api.request<{ secret?: string }>('/webhooks', {
      method: 'POST',
      body: {
        url: webhookUrl.value.trim(),
        events: webhookEvents.value.split(',').map(event => event.trim()).filter(Boolean),
        ...(webhookForTeam.value && selectedTeamId.value ? { teamId: selectedTeamId.value } : {}),
      },
    })
    webhookUrl.value = ''
    if (data?.secret) shownWebhookSecret.value = data.secret
    await loadWebhooks()
    return L.value.webhookCreated
  })
}

function deleteWebhook(webhook: WebhookItem) {
  if (!confirm(L.value.confirmDelete)) return
  return act('webhooks', async () => {
    await api.request(`/webhooks/${encodeURIComponent(webhook.id)}`, { method: 'DELETE' })
    await loadWebhooks()
    return L.value.webhookDeleted
  })
}

function loadDeliveries(webhook: WebhookItem) {
  return act('webhooks', async () => {
    deliveries[webhook.id] = asArray<Delivery>(
      await api.request(`/webhooks/${encodeURIComponent(webhook.id)}/deliveries`),
      ['deliveries', 'items'],
    )
  })
}

function testWebhook(webhook: WebhookItem) {
  return act('webhooks', async () => {
    await api.request(`/webhooks/${encodeURIComponent(webhook.id)}/test`, { method: 'POST', body: {} })
    deliveries[webhook.id] = asArray<Delivery>(
      await api.request(`/webhooks/${encodeURIComponent(webhook.id)}/deliveries`).catch(() => []),
      ['deliveries', 'items'],
    )
    return L.value.testSent
  })
}

onMounted(async () => {
  await acct.ensureLoaded()
  if (state.value.status !== 'authed') return
  await Promise.all([
    act('teams', loadTeams),
    act('apikeys', loadApiKeys),
    act('webhooks', loadWebhooks),
  ])
})
</script>

<template>
  <section class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold">{{ L.title }}</h1>
      <p class="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{{ L.intro }}</p>
      <p class="mt-2 flex flex-wrap gap-3 text-sm">
        <NuxtLink :to="`${prefix}/merge`" class="underline">{{ locale === 'vi' ? 'Merge 3 chiều' : '3-way merge' }}</NuxtLink>
        <NuxtLink :to="`${prefix}/tools/github-diff`" class="underline">GitHub/URL diff</NuxtLink>
        <NuxtLink :to="`${prefix}/admin`" class="underline">{{ locale === 'vi' ? 'Quản trị' : 'Admin' }}</NuxtLink>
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
      <!-- Teams -->
      <section :class="sectionCls">
        <div class="flex flex-wrap items-center gap-3">
          <h2 class="font-semibold">{{ L.teams }} ({{ teams.length }})</h2>
          <UButton size="xs" variant="soft" @click="act('teams', loadTeams)">{{ L.refresh }}</UButton>
        </div>
        <p v-if="!teams.length" class="text-sm">{{ L.noTeams }}</p>
        <div v-for="team in teams" :key="team.id" class="flex flex-wrap items-center gap-2 border-b border-neutral-100 pb-2 text-sm dark:border-neutral-800">
          <button type="button" class="font-medium hover:underline" :aria-pressed="team.id === selectedTeamId" @click="selectTeam(team.id)">
            {{ team.name || team.id }}
          </button>
          <span v-if="team.myRole || team.role" class="rounded bg-neutral-100 px-1.5 py-0.5 text-xs dark:bg-neutral-800">{{ team.myRole || team.role }}</span>
          <span v-if="team.id === selectedTeamId" class="text-teal-700 dark:text-teal-300">●</span>
          <span class="font-mono text-xs text-neutral-500">{{ team.id }}</span>
        </div>
        <form class="flex flex-wrap items-end gap-2" @submit.prevent="createTeam">
          <label class="min-w-0 flex-1 text-sm">{{ L.teamName }}
            <input v-model="newTeamName" required :class="inputCls">
          </label>
          <UButton type="submit" size="sm" :loading="busyKey === 'teams'">{{ L.createTeam }}</UButton>
        </form>
        <form v-if="selectedTeam" class="flex flex-wrap items-end gap-2" @submit.prevent="renameTeam">
          <label class="min-w-0 flex-1 text-sm">{{ L.rename }}
            <input v-model="renameTeamName" required :class="inputCls">
          </label>
          <UButton type="submit" size="sm" variant="soft" :loading="busyKey === 'teams'">{{ L.save }}</UButton>
        </form>
        <form class="flex flex-wrap items-end gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800" @submit.prevent="acceptInvite">
          <label class="min-w-0 flex-1 text-sm">{{ L.acceptInvite }} — {{ L.inviteToken }}
            <input v-model="acceptToken" required :class="`${inputCls} font-mono text-xs`">
          </label>
          <UButton type="submit" size="sm" variant="soft" :loading="busyKey === 'teams'">{{ L.accept }}</UButton>
        </form>
        <p v-if="errors.teams" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.teams }}</p>
        <p v-if="notices.teams" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.teams }}</p>
      </section>

      <p v-if="!selectedTeam" class="text-sm text-neutral-600 dark:text-neutral-300">{{ L.selectTeam }}</p>

      <template v-if="selectedTeam">
        <!-- Members -->
        <section :class="sectionCls">
          <div class="flex items-center gap-3">
            <h2 class="font-semibold">{{ L.members }} — {{ selectedTeam.name || selectedTeam.id }} ({{ members.length }})</h2>
            <UButton size="xs" variant="soft" @click="act('members', loadMembers)">{{ L.refresh }}</UButton>
          </div>
          <p v-if="!members.length" class="text-sm">{{ L.noMembers }}</p>
          <div v-for="member in members" :key="memberId(member)" class="flex flex-wrap items-center gap-2 border-b border-neutral-100 pb-2 text-sm dark:border-neutral-800">
            <span class="font-medium">{{ member.displayName || member.email || memberId(member) }}</span>
            <span v-if="member.email && member.displayName" class="text-neutral-500">{{ member.email }}</span>
            <span class="ml-auto flex flex-wrap items-center gap-2">
              <label class="text-xs">{{ L.role }}
                <select v-model="memberRoles[memberId(member)]" class="ml-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                  <option v-for="role in [...new Set([...ROLES, member.role ?? 'member'])]" :key="role" :value="role">{{ role }}</option>
                </select>
              </label>
              <UButton size="xs" variant="soft" @click="changeRole(member)">{{ L.changeRole }}</UButton>
              <UButton size="xs" color="error" variant="soft" @click="removeMember(member)">{{ L.remove }}</UButton>
            </span>
          </div>
          <form class="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end" @submit.prevent="sendInvite">
            <label class="text-sm">{{ L.invite }} — {{ L.inviteEmail }}
              <input v-model="inviteEmail" type="email" required :class="inputCls">
            </label>
            <label class="text-sm">{{ L.role }}
              <select v-model="inviteRole" :class="inputCls">
                <option v-for="role in ROLES" :key="role" :value="role">{{ role }}</option>
              </select>
            </label>
            <UButton type="submit" size="sm" :loading="busyKey === 'members'">{{ L.sendInvite }}</UButton>
          </form>
          <p v-if="shownInviteToken" class="break-all rounded-md bg-amber-50 p-3 font-mono text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            {{ L.inviteTokenDev }} {{ shownInviteToken }}
          </p>
          <p v-if="errors.members" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.members }}</p>
          <p v-if="notices.members" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.members }}</p>
        </section>

        <!-- Share grants -->
        <section :class="sectionCls">
          <div class="flex items-center gap-3">
            <h2 class="font-semibold">{{ L.grants }} ({{ grants.length }})</h2>
            <UButton size="xs" variant="soft" @click="act('grants', loadGrants)">{{ L.refresh }}</UButton>
          </div>
          <p class="text-sm text-neutral-600 dark:text-neutral-300">{{ L.grantsNote }}</p>
          <p v-if="!grants.length" class="text-sm">{{ L.noGrants }}</p>
          <div v-for="grant in grants" :key="grant.id" class="flex flex-wrap items-center gap-2 border-b border-neutral-100 pb-2 text-sm dark:border-neutral-800">
            <span class="font-mono text-xs">{{ grant.shareId || grant.id }}</span>
            <span class="rounded bg-neutral-100 px-1.5 py-0.5 text-xs dark:bg-neutral-800">{{ grant.permission }}</span>
            <span v-if="grant.granteeAccountId" class="font-mono text-xs text-neutral-500">{{ grant.granteeAccountId }}</span>
            <span v-else-if="grant.granteeRole || grant.role" class="text-neutral-500">{{ grant.granteeRole || grant.role }}</span>
            <UButton size="xs" color="error" variant="soft" class="ml-auto" @click="removeGrant(grant)">{{ L.remove }}</UButton>
          </div>
          <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="addGrant">
            <label class="text-sm">{{ L.shareId }}
              <input v-model="grantShareId" required :class="`${inputCls} font-mono text-xs`">
            </label>
            <label class="text-sm">{{ L.permission }}
              <select v-model="grantPermission" :class="inputCls">
                <option value="view">view</option>
                <option value="comment">comment</option>
                <option value="edit">edit</option>
              </select>
            </label>
            <label class="text-sm">{{ L.grantee }}
              <input v-model="grantAccountId" :class="`${inputCls} font-mono text-xs`">
            </label>
            <label class="text-sm">{{ L.grantRole }}
              <select v-model="grantRole" :disabled="!!grantAccountId.trim()" :class="inputCls">
                <option value="">{{ L.allRoles }}</option>
                <option v-for="role in ROLES" :key="role" :value="role">{{ role }}</option>
              </select>
            </label>
            <UButton type="submit" size="sm" :loading="busyKey === 'grants'">{{ L.addGrant }}</UButton>
          </form>
          <h3 class="text-sm font-semibold">{{ L.teamShares }} ({{ teamShares.length }})</h3>
          <p v-if="!teamShares.length" class="text-sm">{{ L.noTeamShares }}</p>
          <div v-for="share in teamShares" :key="share.id" class="flex flex-wrap items-center gap-2 text-sm">
            <span class="font-medium">{{ share.title || share.id }}</span>
            <span v-if="share.permission" class="rounded bg-neutral-100 px-1.5 py-0.5 text-xs dark:bg-neutral-800">{{ share.permission }}</span>
            <span class="font-mono text-xs text-neutral-500">{{ share.id }}</span>
          </div>
          <p v-if="errors.grants" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.grants }}</p>
          <p v-if="notices.grants" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.grants }}</p>
        </section>

        <!-- Profiles -->
        <section :class="sectionCls">
          <div class="flex items-center gap-3">
            <h2 class="font-semibold">{{ L.profiles }} ({{ profiles.length }})</h2>
            <UButton size="xs" variant="soft" @click="act('profiles', loadProfiles)">{{ L.refresh }}</UButton>
          </div>
          <p class="text-sm text-neutral-600 dark:text-neutral-300">{{ L.profilesNote }}</p>
          <p v-if="!profiles.length" class="text-sm">{{ L.noProfiles }}</p>
          <div v-for="profile in profiles" :key="profile.id" class="flex flex-wrap items-center gap-2 border-b border-neutral-100 pb-2 text-sm dark:border-neutral-800">
            <span class="font-medium">{{ profile.name || profile.id }}</span>
            <span v-if="profile.version !== undefined" class="text-neutral-500">{{ L.profileVersion }} {{ profile.version }}</span>
            <span class="ml-auto flex gap-2">
              <UButton size="xs" variant="soft" @click="startEditProfile(profile)">{{ L.edit }}</UButton>
              <UButton size="xs" color="error" variant="soft" @click="deleteProfile(profile)">{{ L.delete }}</UButton>
            </span>
          </div>
          <form class="space-y-3" @submit.prevent="saveProfile">
            <label class="block text-sm">{{ L.profileName }}
              <input v-model="profileName" required :class="inputCls">
            </label>
            <label class="block text-sm">{{ L.profileSettings }}
              <textarea v-model="profileSettingsText" rows="5" spellcheck="false" :class="`${inputCls} font-mono text-sm`" />
            </label>
            <p v-if="editingProfileId" class="text-sm text-neutral-500">
              {{ L.edit }}: {{ editingProfileId }} · {{ L.profileVersion }} {{ profileVersion ?? '—' }}
            </p>
            <div class="flex flex-wrap gap-2">
              <UButton type="submit" size="sm" :loading="busyKey === 'profiles'">
                {{ editingProfileId ? L.saveProfile : L.createProfile }}
              </UButton>
              <UButton v-if="editingProfileId" size="sm" variant="soft" @click="cancelEditProfile">{{ L.cancelEdit }}</UButton>
            </div>
          </form>
          <p v-if="errors.profiles" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.profiles }}</p>
          <p v-if="notices.profiles" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.profiles }}</p>
        </section>

        <!-- Usage -->
        <section :class="sectionCls">
          <div class="flex items-center gap-3">
            <h2 class="font-semibold">{{ L.usage }}</h2>
            <UButton size="xs" variant="soft" @click="act('usage', loadUsage)">{{ L.refresh }}</UButton>
          </div>
          <div v-if="usageWarnings.length" role="alert" class="space-y-1 rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            <p class="font-semibold">{{ L.warnings }}</p>
            <p v-for="(warning, index) in usageWarnings" :key="index">{{ warning }}</p>
          </div>
          <p v-if="!usage" class="text-sm">{{ L.noUsage }}</p>
          <template v-else>
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <h3 class="text-sm font-semibold">{{ L.totals }}</h3>
                <dl class="mt-1 space-y-1 text-sm">
                  <div v-for="[key, value] in objectEntries(usage.totals)" :key="key" class="flex justify-between gap-3">
                    <dt class="text-neutral-500">{{ key }}</dt><dd class="break-all text-right font-medium">{{ value }}</dd>
                  </div>
                </dl>
              </div>
              <div>
                <h3 class="text-sm font-semibold">{{ L.quota }}</h3>
                <dl class="mt-1 space-y-1 text-sm">
                  <div v-for="[key, value] in objectEntries(usage.quota)" :key="key" class="flex justify-between gap-3">
                    <dt class="text-neutral-500">{{ key }}</dt><dd class="break-all text-right font-medium">{{ value }}</dd>
                  </div>
                </dl>
              </div>
              <div>
                <h3 class="text-sm font-semibold">{{ L.byMember }}</h3>
                <dl class="mt-1 space-y-1 text-sm">
                  <div v-for="[key, value] in breakdownRows(usage.byMember)" :key="key" class="flex justify-between gap-3">
                    <dt class="break-all text-neutral-500">{{ key }}</dt><dd class="break-all text-right font-medium">{{ value }}</dd>
                  </div>
                </dl>
              </div>
              <div>
                <h3 class="text-sm font-semibold">{{ L.byApiKey }}</h3>
                <dl class="mt-1 space-y-1 text-sm">
                  <div v-for="[key, value] in breakdownRows(usage.byApiKey)" :key="key" class="flex justify-between gap-3">
                    <dt class="break-all text-neutral-500">{{ key }}</dt><dd class="break-all text-right font-medium">{{ value }}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </template>
          <p v-if="errors.usage" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.usage }}</p>
        </section>
      </template>

      <!-- API keys -->
      <section :class="sectionCls">
        <div class="flex items-center gap-3">
          <h2 class="font-semibold">{{ L.apiKeys }} ({{ apiKeys.length }})</h2>
          <UButton size="xs" variant="soft" @click="act('apikeys', loadApiKeys)">{{ L.refresh }}</UButton>
        </div>
        <p class="text-sm text-neutral-600 dark:text-neutral-300">{{ L.apiKeysNote }}</p>
        <p v-if="!apiKeys.length" class="text-sm">{{ L.noKeys }}</p>
        <div v-for="key in apiKeys" :key="key.id" class="flex flex-wrap items-center gap-2 border-b border-neutral-100 pb-2 text-sm dark:border-neutral-800">
          <span class="font-medium">{{ key.name || key.id }}</span>
          <span v-if="key.prefix" class="font-mono text-xs text-neutral-500">{{ key.prefix }}…</span>
          <span v-if="key.scopes?.length" class="text-neutral-500">{{ key.scopes.join(', ') }}</span>
          <span v-if="key.teamId" class="font-mono text-xs text-neutral-500">team {{ key.teamId }}</span>
          <UButton size="xs" color="error" variant="soft" class="ml-auto" @click="deleteApiKey(key)">{{ L.delete }}</UButton>
        </div>
        <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="createApiKey">
          <label class="text-sm">{{ L.keyName }}
            <input v-model="keyName" required :class="inputCls">
          </label>
          <label class="text-sm">{{ L.scopes }}
            <input v-model="keyScopes" required :class="inputCls">
          </label>
          <label class="flex items-center gap-2 text-sm">
            <input v-model="keyForTeam" type="checkbox" :disabled="!selectedTeamId"> {{ L.keyForTeam }}
          </label>
          <UButton type="submit" size="sm" :loading="busyKey === 'apikeys'">{{ L.createKey }}</UButton>
        </form>
        <div v-if="shownKeySecret" class="space-y-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <p class="font-semibold">{{ L.secretOnce }}</p>
          <p class="break-all font-mono text-xs">{{ shownKeySecret }}</p>
          <div class="flex gap-2">
            <UButton size="xs" variant="soft" @click="copyText(shownKeySecret, 'apikeys')">{{ L.copy }}</UButton>
            <UButton size="xs" variant="soft" @click="shownKeySecret = ''">{{ L.dismissSecret }}</UButton>
          </div>
        </div>
        <div class="space-y-2">
          <p class="text-sm font-medium">{{ L.curlExample }}</p>
          <pre class="overflow-x-auto rounded-md bg-neutral-100 p-3 font-mono text-xs dark:bg-neutral-900">{{ curlExample }}</pre>
          <UButton size="xs" variant="soft" @click="copyText(curlExample, 'apikeys')">{{ L.copy }} curl</UButton>
        </div>
        <p v-if="errors.apikeys" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.apikeys }}</p>
        <p v-if="notices.apikeys" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.apikeys }}</p>
      </section>

      <!-- Webhooks -->
      <section :class="sectionCls">
        <div class="flex items-center gap-3">
          <h2 class="font-semibold">{{ L.webhooks }} ({{ webhooks.length }})</h2>
          <UButton size="xs" variant="soft" @click="act('webhooks', loadWebhooks)">{{ L.refresh }}</UButton>
        </div>
        <p class="text-sm text-neutral-600 dark:text-neutral-300">{{ L.webhooksNote }}</p>
        <p v-if="!webhooks.length" class="text-sm">{{ L.noWebhooks }}</p>
        <div v-for="webhook in webhooks" :key="webhook.id" class="space-y-2 border-b border-neutral-100 pb-3 text-sm dark:border-neutral-800">
          <div class="flex flex-wrap items-center gap-2">
            <span class="break-all font-medium">{{ webhook.url || webhook.id }}</span>
            <span v-if="webhook.events?.length" class="text-neutral-500">{{ webhook.events.join(', ') }}</span>
            <span v-if="webhook.teamId" class="font-mono text-xs text-neutral-500">team {{ webhook.teamId }}</span>
            <span class="ml-auto flex flex-wrap gap-2">
              <UButton size="xs" variant="soft" @click="testWebhook(webhook)">{{ L.test }}</UButton>
              <UButton size="xs" variant="soft" @click="loadDeliveries(webhook)">{{ L.deliveries }}</UButton>
              <UButton size="xs" color="error" variant="soft" @click="deleteWebhook(webhook)">{{ L.delete }}</UButton>
            </span>
          </div>
          <div v-if="deliveries[webhook.id]" class="space-y-1 pl-3">
            <p v-if="!deliveries[webhook.id]!.length" class="text-neutral-500">{{ L.noDeliveries }}</p>
            <p v-for="(delivery, index) in deliveries[webhook.id]" :key="String(delivery.id ?? index)" class="font-mono text-xs">
              {{ delivery.event ?? '' }} · {{ delivery.status ?? (delivery.success === undefined ? '' : delivery.success ? 'ok' : 'failed') }}
              <template v-if="delivery.statusCode || delivery.responseStatus">· HTTP {{ delivery.statusCode || delivery.responseStatus }}</template>
              <template v-if="delivery.error">· {{ delivery.error }}</template>
              <template v-if="delivery.createdAt">· {{ new Date(String(delivery.createdAt)).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US') }}</template>
            </p>
          </div>
        </div>
        <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="createWebhook">
          <label class="text-sm">{{ L.webhookUrl }}
            <input v-model="webhookUrl" type="url" required placeholder="https://example.com/hooks/diffviet" :class="inputCls">
          </label>
          <label class="text-sm">{{ L.events }}
            <input v-model="webhookEvents" required :class="inputCls">
          </label>
          <label class="flex items-center gap-2 text-sm">
            <input v-model="webhookForTeam" type="checkbox" :disabled="!selectedTeamId"> {{ L.webhookForTeam }}
          </label>
          <UButton type="submit" size="sm" :loading="busyKey === 'webhooks'">{{ L.createWebhook }}</UButton>
        </form>
        <div v-if="shownWebhookSecret" class="space-y-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <p class="font-semibold">{{ L.secretOnce }}</p>
          <p class="break-all font-mono text-xs">{{ shownWebhookSecret }}</p>
          <div class="flex gap-2">
            <UButton size="xs" variant="soft" @click="copyText(shownWebhookSecret, 'webhooks')">{{ L.copy }}</UButton>
            <UButton size="xs" variant="soft" @click="shownWebhookSecret = ''">{{ L.dismissSecret }}</UButton>
          </div>
        </div>
        <p v-if="errors.webhooks" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errors.webhooks }}</p>
        <p v-if="notices.webhooks" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notices.webhooks }}</p>
      </section>
    </template>
  </section>
</template>
