import type { IdeaDumpWorkspace } from '@/lib/idea-dump-storage'
import { loadIdeaWorkspace, saveIdeaWorkspace } from '@/lib/idea-dump-storage'

const CACHE_VERSION = 1

type IdeaDumpWorkspaceCacheEnvelope = {
  version: typeof CACHE_VERSION
  cachedAt: string
  workspace: IdeaDumpWorkspace
}

function cacheKey(tenantId: string | undefined, userId: string) {
  return `erp-idea-dump:cache:v${CACHE_VERSION}:${tenantId ?? 'no-tenant'}:${userId}`
}

function readEnvelope(raw: string | null): IdeaDumpWorkspaceCacheEnvelope | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (
      typeof parsed !== 'object' ||
      parsed == null ||
      (parsed as IdeaDumpWorkspaceCacheEnvelope).version !== CACHE_VERSION
    ) {
      return null
    }
    const env = parsed as IdeaDumpWorkspaceCacheEnvelope
    if (typeof env.cachedAt !== 'string' || !env.workspace) return null
    const ws = env.workspace
    if (!Array.isArray(ws.folders) || !Array.isArray(ws.notes)) return null
    return env
  } catch {
    return null
  }
}

/** Dernière copie API connue (affichage immédiat au chargement). */
export function loadCachedIdeaWorkspace(
  tenantId: string | undefined,
  userId: string,
): IdeaDumpWorkspace | null {
  if (!userId) return null
  try {
    const env = readEnvelope(localStorage.getItem(cacheKey(tenantId, userId)))
    return env?.workspace ?? null
  } catch {
    return null
  }
}

export function getCachedIdeaWorkspaceAgeMs(
  tenantId: string | undefined,
  userId: string,
): number | null {
  if (!userId) return null
  try {
    const env = readEnvelope(localStorage.getItem(cacheKey(tenantId, userId)))
    if (!env) return null
    const t = new Date(env.cachedAt).getTime()
    return Number.isNaN(t) ? null : Date.now() - t
  } catch {
    return null
  }
}

let lastPersistedSerialized: string | null = null

export function saveCachedIdeaWorkspace(
  tenantId: string | undefined,
  userId: string,
  workspace: IdeaDumpWorkspace,
) {
  if (!userId) return
  const envelope: IdeaDumpWorkspaceCacheEnvelope = {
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
    /* quota / mode privé */
  }
}

/** Met à jour une seule note dans le cache sans attendre le prochain rendu React. */
export function patchCachedIdeaWorkspaceNote(
  tenantId: string | undefined,
  userId: string,
  note: IdeaDumpWorkspace['notes'][number],
) {
  if (!userId) return
  const current = loadCachedIdeaWorkspace(tenantId, userId)
  if (!current) return
  const idx = current.notes.findIndex((n) => n.id === note.id)
  const notes =
    idx === -1 ? [note, ...current.notes] : current.notes.map((n, i) => (i === idx ? note : n))
  saveCachedIdeaWorkspace(tenantId, userId, { ...current, notes })
}

/** Ancien stockage local (import unique vers l’API). */
export function loadLegacyIdeaWorkspace(tenantId: string | undefined, userId: string) {
  return loadIdeaWorkspace(tenantId, userId)
}

export function clearLegacyIdeaWorkspace(tenantId: string | undefined, userId: string) {
  saveIdeaWorkspace(tenantId, userId, { folders: [], notes: [] })
}

let persistTimer: ReturnType<typeof setTimeout> | null = null
let pendingPersist: { tenantId?: string; userId: string; workspace: IdeaDumpWorkspace } | null =
  null

/** Écriture différée pour éviter de saturer localStorage lors de mutations rapides. */
export function scheduleCachedIdeaWorkspace(
  tenantId: string | undefined,
  userId: string,
  workspace: IdeaDumpWorkspace,
  debounceMs = 1200,
) {
  if (!userId) return
  pendingPersist = { tenantId, userId, workspace }
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    if (pendingPersist) {
      saveCachedIdeaWorkspace(
        pendingPersist.tenantId,
        pendingPersist.userId,
        pendingPersist.workspace,
      )
      pendingPersist = null
    }
    persistTimer = null
  }, debounceMs)
}

export function flushCachedIdeaWorkspace() {
  if (persistTimer) clearTimeout(persistTimer)
  if (pendingPersist) {
    saveCachedIdeaWorkspace(
      pendingPersist.tenantId,
      pendingPersist.userId,
      pendingPersist.workspace,
    )
    pendingPersist = null
  }
  persistTimer = null
}

let patchTimer: ReturnType<typeof setTimeout> | null = null
let pendingPatch: {
  tenantId?: string
  userId: string
  note: IdeaDumpWorkspace['notes'][number]
} | null = null

/** Patch d’une note (autosave compose) sans réécrire tout le workspace à chaque frappe. */
export function schedulePatchCachedIdeaWorkspaceNote(
  tenantId: string | undefined,
  userId: string,
  note: IdeaDumpWorkspace['notes'][number],
  debounceMs = 1800,
) {
  if (!userId) return
  pendingPatch = { tenantId, userId, note }
  if (patchTimer) clearTimeout(patchTimer)
  patchTimer = setTimeout(() => {
    if (pendingPatch) {
      patchCachedIdeaWorkspaceNote(
        pendingPatch.tenantId,
        pendingPatch.userId,
        pendingPatch.note,
      )
      pendingPatch = null
    }
    patchTimer = null
  }, debounceMs)
}

export function flushPatchCachedIdeaWorkspace() {
  if (patchTimer) clearTimeout(patchTimer)
  if (pendingPatch) {
    patchCachedIdeaWorkspaceNote(
      pendingPatch.tenantId,
      pendingPatch.userId,
      pendingPatch.note,
    )
    pendingPatch = null
  }
  patchTimer = null
}
