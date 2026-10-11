import type { DriveWorkspace } from '@/lib/drive-storage'

const CACHE_VERSION = 1

type DriveWorkspaceCacheEnvelope = {
  version: typeof CACHE_VERSION
  cachedAt: string
  workspace: DriveWorkspace
}

function cacheKey(tenantId: string | undefined, userId: string) {
  return `erp-drive:cache:v${CACHE_VERSION}:${tenantId ?? 'no-tenant'}:${userId}`
}

function readEnvelope(raw: string | null): DriveWorkspaceCacheEnvelope | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (
      typeof parsed !== 'object' ||
      parsed == null ||
      (parsed as DriveWorkspaceCacheEnvelope).version !== CACHE_VERSION
    ) {
      return null
    }
    const env = parsed as DriveWorkspaceCacheEnvelope
    if (typeof env.cachedAt !== 'string' || !env.workspace) return null
    const ws = env.workspace
    if (!Array.isArray(ws.folders) || !Array.isArray(ws.files)) return null
    return env
  } catch {
    return null
  }
}

export function loadCachedDriveWorkspace(
  tenantId: string | undefined,
  userId: string,
): DriveWorkspace | null {
  if (!userId) return null
  try {
    const env = readEnvelope(localStorage.getItem(cacheKey(tenantId, userId)))
    return env?.workspace ?? null
  } catch {
    return null
  }
}

let lastPersistedSerialized: string | null = null

export function saveCachedDriveWorkspace(
  tenantId: string | undefined,
  userId: string,
  workspace: DriveWorkspace,
) {
  if (!userId) return
  const envelope: DriveWorkspaceCacheEnvelope = {
    version: CACHE_VERSION,
    cachedAt: new Date().toISOString(),
    workspace,
  }
  try {
    const serialized = JSON.stringify(envelope)
    if (serialized === lastPersistedSerialized) return
    localStorage.setItem(cacheKey(tenantId, userId), serialized)
    lastPersistedSerialized = serialized
  } catch {
    /* quota */
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null
let pendingPersist: { tenantId?: string; userId: string; workspace: DriveWorkspace } | null =
  null

export function scheduleCachedDriveWorkspace(
  tenantId: string | undefined,
  userId: string,
  workspace: DriveWorkspace,
  debounceMs = 1200,
) {
  if (!userId) return
  pendingPersist = { tenantId, userId, workspace }
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    if (pendingPersist) {
      saveCachedDriveWorkspace(
        pendingPersist.tenantId,
        pendingPersist.userId,
        pendingPersist.workspace,
      )
      pendingPersist = null
    }
    persistTimer = null
  }, debounceMs)
}

export function flushCachedDriveWorkspace() {
  if (persistTimer) clearTimeout(persistTimer)
  if (pendingPersist) {
    saveCachedDriveWorkspace(
      pendingPersist.tenantId,
      pendingPersist.userId,
      pendingPersist.workspace,
    )
    pendingPersist = null
  }
  persistTimer = null
}
