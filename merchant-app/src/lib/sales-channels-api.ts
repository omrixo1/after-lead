import type { StageNameI18n } from '@afterlead/shared'

import { apiFetch } from '@/lib/api'
import type { MessageKey } from '@/lib/i18n'

export type BoutiqueConfirmationBy = 'AFTER_LEAD' | 'PROVIDER'

export type BoutiqueView = {
  id: string
  name: string
  logo: string | null
  labelName: string | null
  senderPhone: string | null
  senderAddress: string | null
  senderMf: string | null
  confirmationBy: BoutiqueConfirmationBy
  color: string | null
  defaultCarrierAccountId: string | null
  shippingFeeOverride: number | null
  packageOpenDefault: boolean | null
  confirmationScript: string | null
  isDefault: boolean
  channelsCount: number
  ordersCount: number
  createdAt: string
}

export type ChannelConnectionState =
  | 'connected'
  | 'action_required'
  | 'pending'
  | 'soon'
  | 'none'

export type SalesChannelView = {
  id: string
  name: string
  integration: string
  logo: string | null
  boutique: { id: string; name: string }
  connection: {
    id: string
    status: string
    provider: string
    externalAccountId: string
    lastSyncAt: string | null
    lastError: string | null
    /** Moves when lastError is noted — used as last-error time. */
    updatedAt?: string | null
  } | null
  connectionState: ChannelConnectionState
  isDefault: boolean
  /** Canal système (Manuel) : unique par tenant, non supprimable. */
  isSystem: boolean
  hiddenFromFilters: boolean
  active: boolean
  archivedAt: string | null
  ordersCount: number
  lastOrderAt: string | null
  createdAt: string
}

export type ChannelOptions = {
  boutiques: Array<{
    id: string
    name: string
    isDefault: boolean
    logo?: string | null
    color?: string | null
    shopDomain?: string | null
  }>
  /** Shopify stores requested in this workspace whose custom app is not connected yet. */
  pendingStores?: Array<{
    requestId: string
    shopDomain: string
    status: 'REQUESTED' | 'IN_PROGRESS' | 'READY_TO_INSTALL'
  }>
  /** true = the member only sees their allowed stores. */
  restricted?: boolean
  channels: Array<{
    id: string
    name: string
    integration: string
    boutiqueId: string
    isDefault: boolean
    active: boolean
    hiddenFromFilters: boolean
  }>
}

type Translate = (key: MessageKey) => string

const INTEGRATION_BRAND_NAMES: Record<string, string> = {
  shopify: 'Shopify',
  woocommerce: 'WooCommerce',
}

const INTEGRATION_LABEL_KEYS: Partial<Record<string, MessageKey>> = {
  manual: 'channelsUi.integration.manual',
  custom: 'channelsUi.integration.custom',
  pos: 'channelsUi.integration.pos',
}

export function integrationLabel(integration: string, t: Translate): string {
  const key = INTEGRATION_LABEL_KEYS[integration]
  return INTEGRATION_BRAND_NAMES[integration] ?? (key ? t(key) : integration)
}

const CONNECTION_STATE_LABEL_KEYS: Record<ChannelConnectionState, MessageKey | null> = {
  connected: 'channelsUi.state.connected',
  action_required: 'channelsUi.state.action_required',
  // Same vocabulary everywhere: pending / none → Non connecté.
  pending: 'settings.integrations.notConnectedBadge',
  soon: 'channelsUi.state.soon',
  none: 'settings.integrations.notConnectedBadge',
}

export function connectionStateLabel(state: ChannelConnectionState, t: Translate): string {
  const key = CONNECTION_STATE_LABEL_KEYS[state]
  return key ? t(key) : t('settings.integrations.notConnectedBadge')
}

export function fetchBoutiques(token: string) {
  return apiFetch<{
    companySender: { labelName: string | null; phone: string | null; address: string | null }
    items: BoutiqueView[]
  }>('/sales-channels/boutiques', { token })
}

export function createBoutique(
  token: string,
  body: Partial<
    Pick<
      BoutiqueView,
      | 'name'
      | 'logo'
      | 'labelName'
      | 'senderPhone'
      | 'senderAddress'
      | 'senderMf'
      | 'confirmationBy'
      | 'color'
      | 'defaultCarrierAccountId'
      | 'shippingFeeOverride'
      | 'packageOpenDefault'
      | 'confirmationScript'
    >
  >,
) {
  return apiFetch<{ id: string }>('/sales-channels/boutiques', { token, method: 'POST', body: JSON.stringify(body) })
}

export function updateBoutique(
  token: string,
  id: string,
  body: Partial<
    Pick<
      BoutiqueView,
      | 'name'
      | 'logo'
      | 'labelName'
      | 'senderPhone'
      | 'senderAddress'
      | 'senderMf'
      | 'confirmationBy'
      | 'color'
      | 'defaultCarrierAccountId'
      | 'shippingFeeOverride'
      | 'packageOpenDefault'
      | 'confirmationScript'
    >
  >,
) {
  return apiFetch<{ ok: true }>(`/sales-channels/boutiques/${id}`, { token, method: 'PATCH', body: JSON.stringify(body) })
}

export function setDefaultBoutique(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/sales-channels/boutiques/${id}/default`, { token, method: 'POST' })
}

export function deleteBoutique(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/sales-channels/boutiques/${id}`, { token, method: 'DELETE' })
}

export function fetchChannels(token: string, archivedOnly = false) {
  return apiFetch<{ defaultChannelId: string | null; items: SalesChannelView[] }>(
    archivedOnly ? '/sales-channels/channels?archived=only' : '/sales-channels/channels',
    { token },
  )
}

export function deleteChannel(
  token: string,
  id: string,
  body: {
    mode: 'delete' | 'archive' | 'transfer'
    targetChannelId?: string
    acknowledgeDisconnect?: boolean
  },
) {
  return apiFetch<{ ok: true; action: 'deleted' | 'archived' | 'transferred'; movedCount?: number }>(
    `/sales-channels/channels/${id}`,
    { token, method: 'DELETE', body: JSON.stringify(body) },
  )
}

export function restoreChannel(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/sales-channels/channels/${id}/restore`, { token, method: 'POST' })
}

export function createChannel(
  token: string,
  body: { name: string; boutiqueId: string; integration: string; connectionId?: string | null },
) {
  return apiFetch<{ id: string }>('/sales-channels/channels', { token, method: 'POST', body: JSON.stringify(body) })
}

export function updateChannel(
  token: string,
  id: string,
  body: Partial<{ name: string; boutiqueId: string; logo: string | null; active: boolean; connectionId: string | null; incomingStageId: string | null; hiddenFromFilters: boolean }>,
) {
  return apiFetch<{ ok: true }>(`/sales-channels/channels/${id}`, { token, method: 'PATCH', body: JSON.stringify(body) })
}

export function setDefaultChannel(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/sales-channels/channels/${id}/default`, { token, method: 'POST' })
}

export function fetchChannelOptions(token: string) {
  return apiFetch<ChannelOptions>('/sales-channels/options', { token })
}

export type ChannelOverview = {
  channel: {
    id: string
    name: string
    integration: string
    logo: string | null
    isDefault: boolean
    isSystem: boolean
    hiddenFromFilters: boolean
    active: boolean
    incomingStageId: string | null
    boutique: { id: string; name: string }
    ordersCount: number
    createdAt: string
  }
  incomingStages: Array<{
    id: string
    name: string
    nameI18n?: StageNameI18n
    globalStatus: string
    isDefault: boolean
  }>
  connection: {
    id: string
    provider: string
    status: string
    externalAccountId: string
    name: string
    createdAt: string
    lastSyncAt: string | null
    lastWebhookAt: string | null
    lastError: string | null
    displayStatus: 'connected' | 'sync_late' | 'disconnected' | 'action_required'
    health: string
    healthMessage: string
    needsReconnect: boolean
    lastUpdatedAt: string | null
    missedByWebhook: number
  } | null
  kpis: {
    ordersToday: number
    orders7d: number
    ordersPrev7d: number
    deltaPct: number | null
    productsSynced: number
    lastOrderAt: string | null
    lastOrderNumber: string | null
  }
  daily: Array<{ date: string; count: number }>
  activity: Array<{ kind: 'order' | 'catalog' | 'stock'; label: string; at: string; orderId: string | null }>
  health: {
    ordersReception: 'ok' | 'warn' | 'error'
    catalogSync: 'ok' | 'warn' | 'error'
    stock: { visible: boolean; state: 'ok' | 'warn' | 'error' }
    permissions: 'ok' | 'warn' | 'error'
  } | null
  unmappedCount: number
}

export function fetchChannelOverview(token: string, channelId: string) {
  return apiFetch<ChannelOverview>(`/sales-channels/channels/${channelId}/overview`, { token })
}

export type SeparatePreview = {
  dryRun: true
  from: { id: string; name: string }
  suggestedName: string
  channelsInSource: number
  historyOrders: number
}

export function previewSeparateChannel(token: string, channelId: string) {
  return apiFetch<SeparatePreview>(`/sales-channels/channels/${channelId}/separate`, {
    token,
    method: 'POST',
    body: JSON.stringify({ dryRun: true }),
  })
}

export function separateChannel(token: string, channelId: string, body: { name?: string; moveHistory?: boolean }) {
  return apiFetch<{ boutiqueId: string; movedOrders: number }>(`/sales-channels/channels/${channelId}/separate`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}
