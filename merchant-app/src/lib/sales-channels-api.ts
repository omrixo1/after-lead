import { apiFetch } from '@/lib/api'

export type BoutiqueView = {
  id: string
  name: string
  logo: string | null
  labelName: string | null
  senderPhone: string | null
  senderAddress: string | null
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
  boutiques: Array<{ id: string; name: string; isDefault: boolean }>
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

export const INTEGRATION_LABEL: Record<string, string> = {
  shopify: 'Shopify',
  woocommerce: 'WooCommerce',
  manual: 'Manuel',
  custom: 'Formulaire / API personnalisée',
  pos: 'Point de vente',
}

export const CONNECTION_STATE_LABEL: Record<ChannelConnectionState, string> = {
  connected: 'Connecté',
  action_required: 'Action requise',
  pending: 'En attente',
  soon: 'Bientôt',
  none: '—',
}

export function fetchBoutiques(token: string) {
  return apiFetch<{
    companySender: { labelName: string | null; phone: string | null; address: string | null }
    items: BoutiqueView[]
  }>('/sales-channels/boutiques', { token })
}

export function createBoutique(
  token: string,
  body: Partial<Pick<BoutiqueView, 'name' | 'logo' | 'labelName' | 'senderPhone' | 'senderAddress'>>,
) {
  return apiFetch<{ id: string }>('/sales-channels/boutiques', { token, method: 'POST', body: JSON.stringify(body) })
}

export function updateBoutique(
  token: string,
  id: string,
  body: Partial<Pick<BoutiqueView, 'name' | 'logo' | 'labelName' | 'senderPhone' | 'senderAddress'>>,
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
  incomingStages: Array<{ id: string; name: string; isDefault: boolean }>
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
