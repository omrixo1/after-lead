import { ApiError } from '@/lib/api'
import { fetchDriveWorkspace } from '@/lib/drive-api'
import {
  loadCachedDriveWorkspace,
  saveCachedDriveWorkspace,
} from '@/lib/drive-workspace-cache'
import type { DriveWorkspace } from '@/lib/drive-storage'

export function hasDriveWorkspaceContent(ws: DriveWorkspace) {
  return ws.folders.length > 0 || ws.files.length > 0
}

export function resolveDriveLoadErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return 'Serveur injoignable'
    if (e.status >= 500) return 'Erreur serveur'
    return e.message
  }
  if (e instanceof Error) return e.message
  return 'Impossible de charger Drive'
}

export type DriveSyncResult = {
  workspace: DriveWorkspace
  usingLocalFallback: boolean
  error: string | null
}

export function readDriveCacheSnapshot(
  tenantId: string | undefined,
  userId: string,
): DriveWorkspace | null {
  if (!userId) return null
  return loadCachedDriveWorkspace(tenantId, userId)
}

export async function syncDriveWorkspaceInBackground(
  token: string,
  tenantId: string | undefined,
  userId: string,
  signal?: AbortSignal,
): Promise<DriveSyncResult> {
  const empty: DriveWorkspace = { folders: [], files: [] }

  try {
    const ws = await fetchDriveWorkspace(token)
    if (signal?.aborted) return { workspace: empty, usingLocalFallback: false, error: null }

    if (!signal?.aborted) {
      saveCachedDriveWorkspace(tenantId, userId, ws)
    }

    return { workspace: ws, usingLocalFallback: false, error: null }
  } catch (e) {
    if (signal?.aborted) return { workspace: empty, usingLocalFallback: false, error: null }

    const cached = loadCachedDriveWorkspace(tenantId, userId)
    if (cached && hasDriveWorkspaceContent(cached)) {
      return {
        workspace: cached,
        usingLocalFallback: true,
        error: resolveDriveLoadErrorMessage(e),
      }
    }

    return {
      workspace: empty,
      usingLocalFallback: false,
      error: resolveDriveLoadErrorMessage(e),
    }
  }
}

export function scheduleDriveBackgroundSync(task: () => void) {
  if (typeof requestIdleCallback === 'function') {
    return requestIdleCallback(() => task(), { timeout: 120 })
  }
  return window.setTimeout(task, 0)
}

export function cancelDriveBackgroundSync(handle: number) {
  if (typeof cancelIdleCallback === 'function') {
    cancelIdleCallback(handle)
  } else {
    clearTimeout(handle)
  }
}
