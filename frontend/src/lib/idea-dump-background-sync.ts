import { ApiError } from '@/lib/api'
import {
  fetchIdeaDumpWorkspace,
  importIdeaDumpWorkspace,
} from '@/lib/idea-dump-api'
import {
  clearLegacyIdeaWorkspace,
  loadCachedIdeaWorkspace,
  loadLegacyIdeaWorkspace,
  saveCachedIdeaWorkspace,
} from '@/lib/idea-dump-workspace-cache'
import type { IdeaDumpWorkspace } from '@/lib/idea-dump-storage'

export function hasIdeaWorkspaceContent(ws: IdeaDumpWorkspace) {
  return ws.folders.length > 0 || ws.notes.length > 0
}

export function resolveIdeaDumpLoadErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return 'Serveur injoignable'
    if (e.status >= 500) return 'Erreur serveur'
    return e.message
  }
  if (e instanceof Error) return e.message
  return 'Impossible de charger Notes & Docs'
}

export type IdeaDumpSyncResult = {
  workspace: IdeaDumpWorkspace
  usingLocalFallback: boolean
  error: string | null
}

/** Lecture cache locale (affichage immédiat). */
export function readIdeaDumpCacheSnapshot(
  tenantId: string | undefined,
  userId: string,
): IdeaDumpWorkspace | null {
  if (!userId) return null
  return loadCachedIdeaWorkspace(tenantId, userId)
}

/**
 * Synchronisation API + import legacy + repli cache — à exécuter après le premier rendu UI.
 */
export async function syncIdeaDumpWorkspaceInBackground(
  token: string,
  tenantId: string | undefined,
  userId: string,
  signal?: AbortSignal,
): Promise<IdeaDumpSyncResult> {
  const empty: IdeaDumpWorkspace = { folders: [], notes: [] }

  try {
    let ws = await fetchIdeaDumpWorkspace(token)
    if (signal?.aborted) return { workspace: empty, usingLocalFallback: false, error: null }

    if (!hasIdeaWorkspaceContent(ws)) {
      const legacy = loadLegacyIdeaWorkspace(tenantId, userId)
      if (hasIdeaWorkspaceContent(legacy)) {
        ws = await importIdeaDumpWorkspace(token, legacy)
        if (!signal?.aborted) clearLegacyIdeaWorkspace(tenantId, userId)
      }
    }

    if (!signal?.aborted) {
      saveCachedIdeaWorkspace(tenantId, userId, ws)
    }

    return { workspace: ws, usingLocalFallback: false, error: null }
  } catch (e) {
    if (signal?.aborted) return { workspace: empty, usingLocalFallback: false, error: null }

    const cached = loadCachedIdeaWorkspace(tenantId, userId)
    if (cached && hasIdeaWorkspaceContent(cached)) {
      return {
        workspace: cached,
        usingLocalFallback: true,
        error: resolveIdeaDumpLoadErrorMessage(e),
      }
    }

    const legacy = loadLegacyIdeaWorkspace(tenantId, userId)
    if (hasIdeaWorkspaceContent(legacy)) {
      return {
        workspace: legacy,
        usingLocalFallback: true,
        error: resolveIdeaDumpLoadErrorMessage(e),
      }
    }

    return {
      workspace: empty,
      usingLocalFallback: false,
      error: resolveIdeaDumpLoadErrorMessage(e),
    }
  }
}

export function scheduleIdeaDumpBackgroundSync(task: () => void) {
  if (typeof requestIdleCallback === 'function') {
    return requestIdleCallback(() => task(), { timeout: 120 })
  }
  return window.setTimeout(task, 0)
}

export function cancelIdeaDumpBackgroundSync(handle: number) {
  if (typeof cancelIdleCallback === 'function') {
    cancelIdleCallback(handle)
  } else {
    clearTimeout(handle)
  }
}
