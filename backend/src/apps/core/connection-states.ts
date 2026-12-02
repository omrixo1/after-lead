/** Badge unifié catalogue / Connexions / Transporteurs (tous providers). */
export type ConnectionStateBadge = {
  state: string
  count: number
  label: string | null
  lastSyncAt: string | null
}

export type AppConnectionStateRow = {
  provider: string
  status: string
  name: string | null
  lastSyncAt: Date | null
  authFailureCount: number
}

export type ConnectionRequestStateRow = {
  provider: string
  status: string
}

export type CarrierAccountStateRow = {
  carrierKey: string
  name: string
  active: boolean
  updatedAt: Date
  /** When false/omitted for Intigo, the account row exists but is not a real connection. */
  hasCredentials?: boolean
}

export type FulfillmentAccountStateRow = {
  provider: string
  status: string
  name: string | null
  /** DELIVERY_ONLY = Shipper as a carrier: its CarrierAccount is the account, not a second one. */
  serviceMode?: string
  lastProductSyncAt: Date | null
  lastStockSyncAt: Date | null
  lastReconcileAt: Date | null
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null
}

function maxDate(dates: Array<Date | null | undefined>): Date | null {
  let best: Date | null = null
  for (const d of dates) {
    if (!d) continue
    if (!best || d.getTime() > best.getTime()) best = d
  }
  return best
}

type Acc = {
  count: number
  label: string | null
  lastSyncAt: Date | null
  /** Priorité : EXPIRED > ERROR > CONNECTED > pipeline > DISCONNECTED > NOT_REQUESTED */
  hasConnected: boolean
  hasError: boolean
  hasExpired: boolean
  hasDisconnected: boolean
  pipeline: string | null
}

function emptyAcc(): Acc {
  return {
    count: 0,
    label: null,
    lastSyncAt: null,
    hasConnected: false,
    hasError: false,
    hasExpired: false,
    hasDisconnected: false,
    pipeline: null,
  }
}

function addAccount(acc: Acc, name: string | null | undefined, sync: Date | null) {
  acc.count += 1
  if (acc.count === 1) acc.label = name?.trim() || null
  else acc.label = null
  acc.lastSyncAt = maxDate([acc.lastSyncAt, sync])
}

function finalizeState(acc: Acc): string {
  // Compte sain gagne ; sinon expired / error ; sinon pipeline demande.
  if (acc.hasConnected) return 'CONNECTED'
  if (acc.hasExpired) return 'EXPIRED'
  if (acc.hasError) return 'ERROR'
  if (acc.pipeline) return acc.pipeline
  if (acc.hasDisconnected || acc.count > 0) return 'DISCONNECTED'
  return 'NOT_REQUESTED'
}

/**
 * Agrège AppConnection + ConnectionRequest + CarrierAccount + FulfillmentAccount
 * en un badge par clé registre (Shopify, Intigo, Shipper, …).
 */
export function buildConnectionStates(input: {
  providers: string[]
  apps: AppConnectionStateRow[]
  requests: ConnectionRequestStateRow[]
  carriers: CarrierAccountStateRow[]
  fulfillments: FulfillmentAccountStateRow[]
}): Record<string, ConnectionStateBadge> {
  const byProvider = new Map<string, Acc>()
  for (const provider of input.providers) byProvider.set(provider, emptyAcc())

  const requestByProvider = new Map<string, ConnectionRequestStateRow>()
  for (const row of input.requests) {
    if (!requestByProvider.has(row.provider)) requestByProvider.set(row.provider, row)
  }

  for (const row of input.apps) {
    const acc = byProvider.get(row.provider)
    if (!acc) continue
    if (row.status === 'CONNECTED') {
      addAccount(acc, row.name, row.lastSyncAt)
      if (row.authFailureCount >= 3) acc.hasExpired = true
      else acc.hasConnected = true
    } else if (row.status === 'ERROR') {
      acc.hasError = true
    } else if (row.status === 'DISCONNECTED') {
      acc.hasDisconnected = true
    } else if (row.status === 'PENDING' && !acc.pipeline) {
      acc.pipeline = 'READY_TO_INSTALL'
    }
  }

  for (const [provider, request] of requestByProvider) {
    const acc = byProvider.get(provider)
    if (!acc || acc.pipeline) continue
    if (request.status === 'READY_TO_INSTALL') acc.pipeline = 'READY_TO_INSTALL'
    else if (request.status === 'IN_PROGRESS') acc.pipeline = 'IN_PROGRESS'
    else acc.pipeline = 'REQUESTED'
  }

  for (const row of input.carriers) {
    const acc = byProvider.get(row.carrierKey)
    if (!acc) continue
    // Intigo without an API key is a shell account — never count as connected.
    if (row.carrierKey === 'intigo' && row.hasCredentials === false) {
      acc.hasDisconnected = true
      continue
    }
    if (row.active) {
      addAccount(acc, row.name, row.updatedAt)
      acc.hasConnected = true
    } else {
      acc.hasDisconnected = true
    }
  }

  for (const row of input.fulfillments) {
    const acc = byProvider.get(row.provider)
    if (!acc) continue
    if (row.status === 'DISCONNECTED') {
      acc.hasDisconnected = true
      continue
    }
    if (row.serviceMode === 'DELIVERY_ONLY' && acc.count > 0) {
      // Already counted through its CarrierAccount: only the sync date and the health are merged.
      acc.lastSyncAt = maxDate([acc.lastSyncAt, row.lastReconcileAt])
    } else {
      addAccount(
        acc,
        row.name,
        maxDate([row.lastProductSyncAt, row.lastStockSyncAt, row.lastReconcileAt]),
      )
    }
    if (row.status === 'ERROR') acc.hasError = true
    else acc.hasConnected = true
  }

  const result: Record<string, ConnectionStateBadge> = {}
  for (const provider of input.providers) {
    const acc = byProvider.get(provider) ?? emptyAcc()
    result[provider] = {
      state: finalizeState(acc),
      count: acc.count,
      label: acc.count === 1 ? acc.label : null,
      lastSyncAt: iso(acc.lastSyncAt),
    }
  }
  return result
}
