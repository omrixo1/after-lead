import type { DriveTrash } from '@/lib/drive-storage'
import type { IdeaDumpTrash } from '@/lib/idea-dump-storage'

const CACHE_VERSION = 1

type WorkspaceHubTrashCacheEnvelope = {
  version: typeof CACHE_VERSION
  cachedAt: string
  drive: DriveTrash
  idea: IdeaDumpTrash
}

function cacheKey(tenantId: string | undefined, userId: string) {
  return `erp-workspace-hub-trash:v${CACHE_VERSION}:${tenantId ?? 'no-tenant'}:${userId}`
}

function isDriveTrash(value: unknown): value is DriveTrash {
  if (!value || typeof value !== 'object') return false
  const trash = value as DriveTrash
  return (
    typeof trash.retentionDays === 'number' &&
    Array.isArray(trash.folders) &&
    Array.isArray(trash.files)
  )
}

function isIdeaDumpTrash(value: unknown): value is IdeaDumpTrash {
  if (!value || typeof value !== 'object') return false
  const trash = value as IdeaDumpTrash
  return (
    typeof trash.retentionDays === 'number' &&
    Array.isArray(trash.folders) &&
    Array.isArray(trash.notes)
  )
}

function readEnvelope(raw: string | null): WorkspaceHubTrashCacheEnvelope | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (
      typeof parsed !== 'object' ||
      parsed == null ||
      (parsed as WorkspaceHubTrashCacheEnvelope).version !== CACHE_VERSION
    ) {
      return null
    }
    const env = parsed as WorkspaceHubTrashCacheEnvelope
    if (typeof env.cachedAt !== 'string' || !isDriveTrash(env.drive) || !isIdeaDumpTrash(env.idea)) {
      return null
    }
    return env
  } catch {
    return null
  }
}

export function loadCachedWorkspaceHubTrash(
  tenantId: string | undefined,
  userId: string,
): WorkspaceHubTrashCacheEnvelope | null {
  if (!userId) return null
  try {
    return readEnvelope(localStorage.getItem(cacheKey(tenantId, userId)))
  } catch {
    return null
  }
}

export function loadCachedDriveTrash(
  tenantId: string | undefined,
  userId: string,
): DriveTrash | null {
  return loadCachedWorkspaceHubTrash(tenantId, userId)?.drive ?? null
}

export function loadCachedIdeaDumpTrash(
  tenantId: string | undefined,
  userId: string,
): IdeaDumpTrash | null {
  return loadCachedWorkspaceHubTrash(tenantId, userId)?.idea ?? null
}

export function hasWorkspaceHubTrashCache(
  tenantId: string | undefined,
  userId: string,
): boolean {
  return loadCachedWorkspaceHubTrash(tenantId, userId) !== null
}

let lastPersistedSerialized: string | null = null

export function saveCachedWorkspaceHubTrash(
  tenantId: string | undefined,
  userId: string,
  data: Pick<WorkspaceHubTrashCacheEnvelope, 'drive' | 'idea'>,
) {
  if (!userId) return
  const envelope: WorkspaceHubTrashCacheEnvelope = {
    version: CACHE_VERSION,
    cachedAt: new Date().toISOString(),
    drive: data.drive,
    idea: data.idea,
  }
  try {
    const serialized = JSON.stringify(envelope)
    if (serialized === lastPersistedSerialized) return
    localStorage.setItem(cacheKey(tenantId, userId), serialized)
    lastPersistedSerialized = serialized
  } catch {
    /* quota / mode privé */
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null
let pendingPersist: {
  tenantId?: string
  userId: string
  drive: DriveTrash
  idea: IdeaDumpTrash
} | null = null

function mergeWithCached(
  tenantId: string | undefined,
  userId: string,
  partial: Partial<Pick<WorkspaceHubTrashCacheEnvelope, 'drive' | 'idea'>>,
): Pick<WorkspaceHubTrashCacheEnvelope, 'drive' | 'idea'> {
  const cached = loadCachedWorkspaceHubTrash(tenantId, userId)
  return {
    drive: partial.drive ?? cached?.drive ?? { retentionDays: 15, folders: [], files: [] },
    idea:
      partial.idea ??
      cached?.idea ?? {
        retentionDays: 15,
        folders: [],
        notes: [],
        totalSizeBytes: 0,
      },
  }
}

export function scheduleCachedWorkspaceHubTrash(
  tenantId: string | undefined,
  userId: string,
  partial: Partial<Pick<WorkspaceHubTrashCacheEnvelope, 'drive' | 'idea'>>,
  debounceMs = 800,
) {
  if (!userId) return
  const merged = mergeWithCached(tenantId, userId, partial)
  pendingPersist = { tenantId, userId, ...merged }
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    if (pendingPersist) {
      saveCachedWorkspaceHubTrash(
        pendingPersist.tenantId,
        pendingPersist.userId,
        pendingPersist,
      )
      pendingPersist = null
    }
    persistTimer = null
  }, debounceMs)
}

export function scheduleCachedDriveTrash(
  tenantId: string | undefined,
  userId: string,
  drive: DriveTrash,
  debounceMs = 800,
) {
  scheduleCachedWorkspaceHubTrash(tenantId, userId, { drive }, debounceMs)
}

export function scheduleCachedIdeaDumpTrash(
  tenantId: string | undefined,
  userId: string,
  idea: IdeaDumpTrash,
  debounceMs = 800,
) {
  scheduleCachedWorkspaceHubTrash(tenantId, userId, { idea }, debounceMs)
}

export function flushCachedWorkspaceHubTrash() {
  if (persistTimer) clearTimeout(persistTimer)
  if (pendingPersist) {
    saveCachedWorkspaceHubTrash(
      pendingPersist.tenantId,
      pendingPersist.userId,
      pendingPersist,
    )
    pendingPersist = null
  }
  persistTimer = null
}
