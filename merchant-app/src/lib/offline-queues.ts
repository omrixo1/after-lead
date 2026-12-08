// i18n-ignore-file — offline queue engine; user copy lives in offline-messages.
import {
  ERP_CACHE_STORE,
  erpCacheClear,
  erpCacheDel,
  erpCacheGet,
  erpCacheGetAll,
  erpCachePut,
  erpCachePutMany,
} from '@/lib/erp-cache-db'
import type { PosCartState } from '@/lib/pos-cart-storage'
import {
  storageEnumerateSessionKeys,
  storagePlainGetEither,
  storagePlainRemove,
  storageRemove,
} from '@/lib/storage'

const FLUSH_LOCK = 'erp-offline-flush'

const LEGACY_CONFIRMATION_KEY = 'al-confirmation-outcome-pending'
const LEGACY_WMS_KEY = 'erp.wms.offlineScanQueue'
const LEGACY_POS_PREFIX = 'erp_pos_cart_v2:'
const LEGACY_POS_V1 = 'erp_pos_cart_v1'

export const CONFIRMATION_QUEUE_TTL_MS = 2 * 60 * 60_000
export const WMS_QUEUE_TTL_MS = 24 * 60 * 60_000

export type OfflineQueueScope = { tenantId: string; userId: string }

export type ConfirmationQueueStatus = 'pending' | 'failed' | 'expired'

export type ConfirmationQueueItem = {
  id: string
  tenantId: string
  userId: string
  savedAt: number
  clientMutationId: string
  sessionId: string
  orderId: string
  expectedUpdatedAt?: string
  body: {
    outcome: string
    reason?: string
    recallPreset?: string
    callbackAt?: string
    confirmStatus?: string
    deliverySchedule?: { date: string; recallBeforeShip: boolean; note?: string }
    orderIds?: string[]
    skipNext: true
    clientMutationId: string
    expectedUpdatedAt?: string
  }
  orderRef?: string
  status?: ConfirmationQueueStatus
  lastError?: string
  retryCount?: number
}

export type WmsOfflineScanItem = {
  id: string
  tenantId: string
  userId: string
  savedAt: number
  clientMutationId: string
  path: string
  body: unknown
}

export type PosCartRecord = {
  key: string
  tenantId: string
  userId: string
  savedAt: number
  cart: PosCartState
}

export type OfflineQueueSummary = {
  activeScope: OfflineQueueScope | null
  confirmation: { pending: number; failed: number; expired: number }
  wms: { pending: number; expired: number }
  /** Items for other tenant/user on this device. */
  held: { confirmation: number; wms: number }
}

let activeScope: OfflineQueueScope | null = null
let legacyMigrated = false

export function setOfflineQueueScope(scope: OfflineQueueScope | null): void {
  activeScope = scope
  if (scope) void migrateLegacyQueues(scope).catch(() => undefined)
}

export function getOfflineQueueScope(): OfflineQueueScope | null {
  return activeScope ? { ...activeScope } : null
}

function scopeKey(scope: OfflineQueueScope): string {
  return `${scope.tenantId}:${scope.userId}`
}

function posCartKey(scope: OfflineQueueScope): string {
  return scopeKey(scope)
}

export function newOfflineMutationId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `mut_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function removeLegacyRaw(key: string, backend: 'local' | 'session' = 'local'): void {
  storagePlainRemove(backend, key)
}

function removeRegistryLegacy(name: 'confirmationOutcomePending' | 'wmsOfflineScanQueue' | 'posCart'): void {
  try {
    storageRemove(name)
  } catch {
    /* ignore */
  }
}

async function migrateLegacyQueues(scope: OfflineQueueScope): Promise<void> {
  if (legacyMigrated) return
  legacyMigrated = true

  try {
    const rawConf = storagePlainGetEither(LEGACY_CONFIRMATION_KEY)
    if (rawConf) {
      const parsed = JSON.parse(rawConf) as unknown[]
      if (Array.isArray(parsed) && parsed.length) {
        const existing = await erpCacheGetAll<ConfirmationQueueItem>(ERP_CACHE_STORE.confirmationOutcomes)
        const ids = new Set(existing.map((i) => i.id))
        const migrated: ConfirmationQueueItem[] = []
        for (const row of parsed) {
          const item = row as Partial<ConfirmationQueueItem> & {
            savedAt?: string | number
            clientMutationId?: string
            orderId?: string
            body?: ConfirmationQueueItem['body']
          }
          if (!item.id || !item.orderId || !item.body) continue
          if (ids.has(item.id)) continue
          const savedAt =
            typeof item.savedAt === 'number'
              ? item.savedAt
              : item.savedAt
                ? Date.parse(item.savedAt)
                : Date.now()
          migrated.push({
            id: item.id,
            tenantId: scope.tenantId,
            userId: scope.userId,
            savedAt: Number.isFinite(savedAt) ? savedAt : Date.now(),
            clientMutationId: item.clientMutationId ?? item.id,
            sessionId: item.sessionId ?? '',
            orderId: item.orderId,
            expectedUpdatedAt: item.expectedUpdatedAt ?? item.body.expectedUpdatedAt,
            body: item.body,
            orderRef: item.orderRef,
            status: item.status === 'failed' ? 'failed' : 'pending',
            lastError: item.lastError,
            retryCount: item.retryCount,
          })
        }
        if (migrated.length) await erpCachePutMany(ERP_CACHE_STORE.confirmationOutcomes, migrated)
      }
      removeLegacyRaw(LEGACY_CONFIRMATION_KEY)
      removeRegistryLegacy('confirmationOutcomePending')
    }
  } catch {
    removeLegacyRaw(LEGACY_CONFIRMATION_KEY)
  }

  try {
    const rawWms = storagePlainGetEither(LEGACY_WMS_KEY)
    if (rawWms) {
      const parsed = JSON.parse(rawWms) as Array<{ id?: string; path: string; body: unknown; createdAt?: number }>
      if (Array.isArray(parsed) && parsed.length) {
        const items: WmsOfflineScanItem[] = parsed.map((row) => ({
          id: row.id ?? newOfflineMutationId(),
          tenantId: scope.tenantId,
          userId: scope.userId,
          savedAt: row.createdAt ?? Date.now(),
          clientMutationId: row.id ?? newOfflineMutationId(),
          path: row.path,
          body: row.body,
        }))
        await erpCachePutMany(ERP_CACHE_STORE.wmsOfflineScans, items)
      }
      removeLegacyRaw(LEGACY_WMS_KEY)
      removeRegistryLegacy('wmsOfflineScanQueue')
    }
  } catch {
    removeLegacyRaw(LEGACY_WMS_KEY)
  }

  removeLegacyRaw(LEGACY_POS_V1)
  removeLegacyRaw(LEGACY_POS_V1, 'session')

  try {
    const carts: PosCartRecord[] = []
    for (const k of storageEnumerateSessionKeys()) {
      if (!k.startsWith(LEGACY_POS_PREFIX)) continue
      const parts = k.slice(LEGACY_POS_PREFIX.length).split(':')
      if (parts.length < 2) continue
      const [tenantId, userId] = parts
      const raw = storagePlainGetEither(k)
      if (!raw) continue
      try {
        const cart = JSON.parse(raw) as PosCartState
        carts.push({
          key: `${tenantId}:${userId}`,
          tenantId,
          userId,
          savedAt: Date.now(),
          cart,
        })
      } catch {
        /* skip */
      }
      storagePlainRemove('session', k)
    }
    if (carts.length) await erpCachePutMany(ERP_CACHE_STORE.posCarts, carts)
    removeRegistryLegacy('posCart')
  } catch {
    /* ignore */
  }
}

function isExpired(savedAt: number, ttlMs: number): boolean {
  return Date.now() - savedAt > ttlMs
}

export function effectiveConfirmationStatus(item: ConfirmationQueueItem): ConfirmationQueueStatus {
  if (item.status === 'failed') return 'failed'
  if (isExpired(item.savedAt, CONFIRMATION_QUEUE_TTL_MS)) return 'expired'
  return item.status === 'expired' ? 'expired' : 'pending'
}

function matchesScope(item: { tenantId: string; userId: string }, scope: OfflineQueueScope): boolean {
  return item.tenantId === scope.tenantId && item.userId === scope.userId
}

export async function listConfirmationQueueItems(scope: OfflineQueueScope | null = activeScope): Promise<ConfirmationQueueItem[]> {
  if (scope) await migrateLegacyQueues(scope)
  const all = await erpCacheGetAll<ConfirmationQueueItem>(ERP_CACHE_STORE.confirmationOutcomes)
  if (!scope) return all
  return all.filter((i) => matchesScope(i, scope))
}

export async function writeConfirmationQueueForScope(
  scope: OfflineQueueScope,
  items: ConfirmationQueueItem[],
): Promise<void> {
  const all = await erpCacheGetAll<ConfirmationQueueItem>(ERP_CACHE_STORE.confirmationOutcomes)
  const other = all.filter((i) => !matchesScope(i, scope))
  const enriched = items.map((i) => ({
    ...i,
    tenantId: scope.tenantId,
    userId: scope.userId,
    status: effectiveConfirmationStatus(i),
  }))
  await erpCacheClear(ERP_CACHE_STORE.confirmationOutcomes)
  await erpCachePutMany(ERP_CACHE_STORE.confirmationOutcomes, [...other, ...enriched])
}

export async function enqueueConfirmationOutcome(
  scope: OfflineQueueScope,
  item: Omit<ConfirmationQueueItem, 'tenantId' | 'userId' | 'savedAt'> & { savedAt?: number },
): Promise<void> {
  const existing = await listConfirmationQueueItems(scope)
  const next: ConfirmationQueueItem = {
    ...item,
    tenantId: scope.tenantId,
    userId: scope.userId,
    savedAt: item.savedAt ?? Date.now(),
  }
  const merged = [...existing.filter((i) => i.orderId !== next.orderId), next].slice(-100)
  await writeConfirmationQueueForScope(scope, merged)
}

export async function listWmsOfflineScans(scope: OfflineQueueScope | null = activeScope): Promise<WmsOfflineScanItem[]> {
  if (scope) await migrateLegacyQueues(scope)
  const all = await erpCacheGetAll<WmsOfflineScanItem>(ERP_CACHE_STORE.wmsOfflineScans)
  if (!scope) return all
  return all.filter((i) => matchesScope(i, scope))
}

export async function clearWmsOfflineScansForScope(scope: OfflineQueueScope): Promise<void> {
  const all = await erpCacheGetAll<WmsOfflineScanItem>(ERP_CACHE_STORE.wmsOfflineScans)
  const kept = all.filter((i) => !matchesScope(i, scope))
  await erpCacheClear(ERP_CACHE_STORE.wmsOfflineScans)
  await erpCachePutMany(ERP_CACHE_STORE.wmsOfflineScans, kept)
}

export async function enqueueWmsOfflineScan(
  scope: OfflineQueueScope,
  path: string,
  body: unknown,
): Promise<number> {
  const id = newOfflineMutationId()
  const item: WmsOfflineScanItem = {
    id,
    tenantId: scope.tenantId,
    userId: scope.userId,
    savedAt: Date.now(),
    clientMutationId: id,
    path,
    body,
  }
  const queue = await listWmsOfflineScans(scope)
  queue.push(item)
  const trimmed = queue.slice(-200)
  const all = await erpCacheGetAll<WmsOfflineScanItem>(ERP_CACHE_STORE.wmsOfflineScans)
  const other = all.filter((i) => !matchesScope(i, scope))
  await erpCacheClear(ERP_CACHE_STORE.wmsOfflineScans)
  await erpCachePutMany(ERP_CACHE_STORE.wmsOfflineScans, [...other, ...trimmed])
  return trimmed.length
}

export async function loadPosCartFromIdb(scope: OfflineQueueScope): Promise<PosCartState | null> {
  await migrateLegacyQueues(scope)
  const rec = await erpCacheGet(ERP_CACHE_STORE.posCarts, posCartKey(scope))
  const row = rec as PosCartRecord | undefined
  return row?.cart ?? null
}

export async function savePosCartToIdb(scope: OfflineQueueScope, cart: PosCartState): Promise<void> {
  const record: PosCartRecord = {
    key: posCartKey(scope),
    tenantId: scope.tenantId,
    userId: scope.userId,
    savedAt: Date.now(),
    cart,
  }
  await erpCachePut(ERP_CACHE_STORE.posCarts, record)
}

export async function clearPosCartIdb(scope: OfflineQueueScope): Promise<void> {
  await erpCacheDel(ERP_CACHE_STORE.posCarts, posCartKey(scope))
}

export async function clearAllPosCartsIdb(): Promise<void> {
  await erpCacheClear(ERP_CACHE_STORE.posCarts)
}

export async function getOfflineQueueSummary(scope: OfflineQueueScope | null = activeScope): Promise<OfflineQueueSummary> {
  const confirmations = await erpCacheGetAll<ConfirmationQueueItem>(ERP_CACHE_STORE.confirmationOutcomes)
  const wms = await erpCacheGetAll<WmsOfflineScanItem>(ERP_CACHE_STORE.wmsOfflineScans)

  const summary: OfflineQueueSummary = {
    activeScope: scope,
    confirmation: { pending: 0, failed: 0, expired: 0 },
    wms: { pending: 0, expired: 0 },
    held: { confirmation: 0, wms: 0 },
  }

  for (const item of confirmations) {
    const eff = effectiveConfirmationStatus(item)
    if (scope && matchesScope(item, scope)) {
      if (eff === 'failed') summary.confirmation.failed++
      else if (eff === 'expired') summary.confirmation.expired++
      else summary.confirmation.pending++
    } else {
      summary.held.confirmation++
    }
  }

  for (const item of wms) {
    const expired = isExpired(item.savedAt, WMS_QUEUE_TTL_MS)
    if (scope && matchesScope(item, scope)) {
      if (expired) summary.wms.expired++
      else summary.wms.pending++
    } else {
      summary.held.wms++
    }
  }

  return summary
}

export async function clearOfflineQueueScope(scope: OfflineQueueScope): Promise<void> {
  const conf = await erpCacheGetAll<ConfirmationQueueItem>(ERP_CACHE_STORE.confirmationOutcomes)
  const wms = await erpCacheGetAll<WmsOfflineScanItem>(ERP_CACHE_STORE.wmsOfflineScans)
  const confKeep = conf.filter((i) => !matchesScope(i, scope))
  const wmsKeep = wms.filter((i) => !matchesScope(i, scope))
  await erpCacheClear(ERP_CACHE_STORE.confirmationOutcomes)
  await erpCachePutMany(ERP_CACHE_STORE.confirmationOutcomes, confKeep)
  await erpCacheClear(ERP_CACHE_STORE.wmsOfflineScans)
  await erpCachePutMany(ERP_CACHE_STORE.wmsOfflineScans, wmsKeep)
  await clearPosCartIdb(scope)
}

export type OfflineQueueWarn = { count: number; shouldWarn: boolean }

export async function warnOfflineQueuesOnLogout(scope: OfflineQueueScope | null = activeScope): Promise<OfflineQueueWarn> {
  const s = await getOfflineQueueSummary(scope)
  const count = s.confirmation.pending + s.confirmation.failed + s.wms.pending
  const shouldWarn = count > 0
  if (shouldWarn) {
    console.warn(`[offline-queues] logout with ${count} unsynced item(s) for active scope`)
  }
  return { count, shouldWarn }
}

export async function warnOfflineQueuesOnWorkspaceSwitch(
  previous: OfflineQueueScope | null,
  next: OfflineQueueScope,
): Promise<OfflineQueueWarn> {
  const s = await getOfflineQueueSummary(previous)
  const count =
    s.confirmation.pending +
    s.confirmation.failed +
    s.wms.pending +
    s.held.confirmation +
    s.held.wms
  const shouldWarn = Boolean(previous && (previous.tenantId !== next.tenantId || previous.userId !== next.userId) && count > 0)
  if (shouldWarn) {
    console.warn(
      `[offline-queues] workspace switch ${previous!.tenantId}:${previous!.userId} → ${next.tenantId}:${next.userId}; held/on-scope queues: ${count}`,
    )
  }
  return { count, shouldWarn }
}

export async function withOfflineFlushLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(FLUSH_LOCK, fn)
  }
  return fn()
}

export type FlushConfirmationSend = (
  item: ConfirmationQueueItem,
) => Promise<unknown>

export type FlushWmsSend = (item: WmsOfflineScanItem) => Promise<unknown>

export async function flushConfirmationQueue(
  scope: OfflineQueueScope,
  send: FlushConfirmationSend,
): Promise<{ flushed: number; remaining: number }> {
  return withOfflineFlushLock(async () => {
    const queue = await listConfirmationQueueItems(scope)
    const remaining: ConfirmationQueueItem[] = []
    let flushed = 0
    for (const item of queue) {
      const status = effectiveConfirmationStatus(item)
      if (status === 'failed' || status === 'expired') {
        remaining.push({ ...item, status })
        continue
      }
      try {
        await send(item)
        flushed++
      } catch {
        remaining.push(item)
        break
      }
    }
    await writeConfirmationQueueForScope(scope, remaining)
    return { flushed, remaining: remaining.filter((i) => effectiveConfirmationStatus(i) === 'pending').length }
  })
}

export async function flushWmsOfflineQueueScoped(
  scope: OfflineQueueScope,
  send: FlushWmsSend,
): Promise<{ flushed: number; remaining: number }> {
  return withOfflineFlushLock(async () => {
    const queue = await listWmsOfflineScans(scope)
    const remaining: WmsOfflineScanItem[] = []
    let flushed = 0
    for (const item of queue) {
      if (isExpired(item.savedAt, WMS_QUEUE_TTL_MS)) {
        remaining.push(item)
        continue
      }
      try {
        await send(item)
        flushed++
      } catch {
        remaining.push(item)
        remaining.push(...queue.slice(queue.indexOf(item) + 1))
        break
      }
    }
    const all = await erpCacheGetAll<WmsOfflineScanItem>(ERP_CACHE_STORE.wmsOfflineScans)
    const other = all.filter((i) => !matchesScope(i, scope))
    await erpCacheClear(ERP_CACHE_STORE.wmsOfflineScans)
    await erpCachePutMany(ERP_CACHE_STORE.wmsOfflineScans, [...other, ...remaining])
    const pendingLeft = remaining.filter((i) => !isExpired(i.savedAt, WMS_QUEUE_TTL_MS)).length
    return { flushed, remaining: pendingLeft }
  })
}

/** Drop every offline queue row (device wipe). */
export async function clearAllOfflineQueues(): Promise<void> {
  await erpCacheClear(ERP_CACHE_STORE.confirmationOutcomes)
  await erpCacheClear(ERP_CACHE_STORE.wmsOfflineScans)
  await erpCacheClear(ERP_CACHE_STORE.posCarts)
}

export function resetOfflineQueuesMigrationForTests(): void {
  legacyMigrated = false
}