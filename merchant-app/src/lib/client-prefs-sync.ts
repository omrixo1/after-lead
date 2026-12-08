import { getPreferences, patchPreferences, type ClientPrefs } from '@/lib/me-api'
import { storageEnumerateLocalKeys, storageGet, storageSet } from '@/lib/storage'
import { STORAGE_REGISTRY, registryPhysicalPrefix } from '@/lib/storage-registry'

/**
 * Hydrate device-local UI prefs from `UserPreference.clientPrefs`, then debounce
 * PATCH merges (same pattern as nav-groups).
 */

const COLS_REGISTRY_PREFIX = `${registryPhysicalPrefix(STORAGE_REGISTRY.ordersVisibleCols)}:`

let profileLoaded = false
let profileToken: string | null = null
let saveTimer: number | null = null
let clientPrefsServerEnabled = false

function readOrderColumnsFromLocal(): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  try {
    for (const key of storageEnumerateLocalKeys()) {
      if (!key.startsWith(COLS_REGISTRY_PREFIX)) continue
      const stage = key.slice(COLS_REGISTRY_PREFIX.length)
      const cols = storageGet<string[]>('ordersVisibleCols', { suffix: stage })
      if (cols?.length) out[stage] = cols
    }
  } catch {
    return out
  }
  return out
}

function writeOrderColumnsToLocal(orderColumns: Record<string, string[]> | undefined): void {
  if (!orderColumns) return
  try {
    for (const [stage, cols] of Object.entries(orderColumns)) {
      storageSet('ordersVisibleCols', cols, { suffix: stage })
    }
  } catch {
    /* ignore */
  }
}

function readSavedViews(): ClientPrefs['savedViews'] {
  try {
    const parsed = storageGet<ClientPrefs['savedViews']>('activitySavedViews')
    return Array.isArray(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function writeSavedViews(views: ClientPrefs['savedViews']): void {
  if (!views) return
  try {
    storageSet('activitySavedViews', views)
  } catch {
    /* ignore */
  }
}

function readOrderTabs(
  userId: string | null,
  tenantId: string | null,
): ClientPrefs['orderTabs'] {
  if (!userId || !tenantId) return undefined
  try {
    return (
      storageGet<ClientPrefs['orderTabs']>('ordersTabs', {
        identity: { tenantId, userId },
      }) ?? undefined
    )
  } catch {
    return undefined
  }
}

function writeOrderTabs(
  userId: string | null,
  tenantId: string | null,
  tabs: ClientPrefs['orderTabs'],
): void {
  if (!tabs || !userId || !tenantId) return
  try {
    storageSet('ordersTabs', tabs, { identity: { tenantId, userId } })
  } catch {
    /* ignore */
  }
}

export function collectClientPrefsFromLocal(
  userId: string | null,
  tenantId: string | null,
): ClientPrefs {
  const out: ClientPrefs = {}
  const orderColumns = readOrderColumnsFromLocal()
  if (Object.keys(orderColumns).length > 0) out.orderColumns = orderColumns

  if (userId) {
    const kpiVal = storageGet<'today' | '7d' | '30d' | 'month'>('kpiPeriod', { identity: { userId } })
    if (kpiVal === 'today' || kpiVal === '7d' || kpiVal === '30d' || kpiVal === 'month') {
      out.kpiPeriod = kpiVal
    }
    const collapsed =
      storageGet<'0' | '1'>('sidebarCollapsed', { identity: { userId } }) ??
      storageGet<'0' | '1'>('sidebarCollapsed')
    if (collapsed === '1') out.sidebarCollapsed = true
    if (collapsed === '0') out.sidebarCollapsed = false
  }

  const savedViews = readSavedViews()
  if (savedViews?.length) out.savedViews = savedViews

  const activityViews = readSavedViews()
  if (activityViews?.length) out.activityViews = activityViews

  const orderTabs = readOrderTabs(userId, tenantId)
  if (orderTabs) out.orderTabs = orderTabs

  return out
}

function applyClientPrefsToLocal(
  prefs: ClientPrefs,
  userId: string | null,
  tenantId: string | null,
): void {
  writeOrderColumnsToLocal(prefs.orderColumns)
  if (userId && prefs.kpiPeriod) {
    try {
      storageSet('kpiPeriod', prefs.kpiPeriod, { identity: { userId } })
    } catch {
      /* ignore */
    }
  }
  if (userId && typeof prefs.sidebarCollapsed === 'boolean') {
    const flag = prefs.sidebarCollapsed ? ('1' as const) : ('0' as const)
    try {
      storageSet('sidebarCollapsed', flag, { identity: { userId } })
      storageSet('sidebarCollapsed', flag)
    } catch {
      /* ignore */
    }
  }
  if (prefs.savedViews) writeSavedViews(prefs.savedViews)
  if (prefs.activityViews) writeSavedViews(prefs.activityViews)
  if (prefs.orderTabs) writeOrderTabs(userId, tenantId, prefs.orderTabs)
}

function scheduleClientPrefsSave(userId: string | null, tenantId: string | null): void {
  if (!profileToken || !clientPrefsServerEnabled) return
  if (saveTimer) window.clearTimeout(saveTimer)
  const token = profileToken
  saveTimer = window.setTimeout(() => {
    saveTimer = null
    const snapshot = collectClientPrefsFromLocal(userId, tenantId)
    void patchPreferences(token, { clientPrefs: snapshot }).catch(() => undefined)
  }, 400)
}

export function notifyClientPrefsChanged(userId: string | null, tenantId: string | null): void {
  scheduleClientPrefsSave(userId, tenantId)
}

export function ensureClientPrefsHydrated(
  token: string | null,
  userId: string | null,
  tenantId: string | null,
): void {
  if (!token) return
  profileToken = token
  if (profileLoaded) return
  profileLoaded = true
  void getPreferences(token)
    .then((prefs) => {
      clientPrefsServerEnabled = prefs.clientPrefsEnabled === true
      if (prefs.clientPrefs && Object.keys(prefs.clientPrefs).length > 0) {
        applyClientPrefsToLocal(prefs.clientPrefs, userId, tenantId)
      }
    })
    .catch(() => undefined)
}

export function resetClientPrefsSyncForTests(): void {
  profileLoaded = false
  profileToken = null
  clientPrefsServerEnabled = false
  if (saveTimer) window.clearTimeout(saveTimer)
  saveTimer = null
}