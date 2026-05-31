import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  cancelDriveBackgroundSync,
  hasDriveWorkspaceContent,
  readDriveCacheSnapshot,
  scheduleDriveBackgroundSync,
  syncDriveWorkspaceInBackground,
} from '@/lib/drive-background-sync'
import {
  createDriveFolder,
  deleteDriveFile,
  deleteDriveFolder,
  fetchDriveTrash,
  fetchDriveWorkspace,
  purgeDriveFile,
  purgeDriveFolder,
  restoreDriveFile,
  restoreDriveFolder,
  updateDriveFile,
  updateDriveFolder,
  uploadDriveFile,
} from '@/lib/drive-api'
import {
  flushCachedDriveWorkspace,
  scheduleCachedDriveWorkspace,
} from '@/lib/drive-workspace-cache'
import {
  flushCachedWorkspaceHubTrash,
  loadCachedDriveTrash,
  scheduleCachedDriveTrash,
} from '@/lib/workspace-hub-trash-cache'
import {
  createDrivePendingUpload,
  type DrivePendingUpload,
} from '@/lib/drive-pending-upload'
import { fetchIdeaDumpStorage } from '@/lib/idea-dump-api'
import {
  buildDriveStorageUsage,
  canAcceptDriveUploads,
  computeHubStorageUsedBytes,
  formatDriveStorageFullMessage,
  formatDriveStorageInsufficientMessage,
  splitFilesByDriveStorageQuota,
  type DriveUploadResult,
} from '@/lib/drive-storage-quota'
import { driveDescendantFolderIds } from '@/lib/drive-folder-tree'
import type {
  DriveFolder,
  DriveFolderColor,
  DriveTrash,
  DriveWorkspace,
} from '@/lib/drive-storage'

const EMPTY_WORKSPACE: DriveWorkspace = { folders: [], files: [] }
const EMPTY_TRASH: DriveTrash = { retentionDays: 15, folders: [], files: [] }

export type DriveTrashStatus = 'idle' | 'loading' | 'ready' | 'error'

function readInitialTrash(tenantId: string | undefined, userId: string) {
  if (!userId) return null
  return loadCachedDriveTrash(tenantId, userId)
}

function readInitialWorkspace(tenantId: string | undefined, userId: string) {
  if (!userId) return EMPTY_WORKSPACE
  return readDriveCacheSnapshot(tenantId, userId) ?? EMPTY_WORKSPACE
}

export function useDriveWorkspace() {
  const { token, user } = useAuth()
  const userId = user?.id ?? ''
  const tenantId = user?.tenantId

  const [workspace, setWorkspace] = useState<DriveWorkspace>(() =>
    readInitialWorkspace(tenantId, userId),
  )
  const [syncing, setSyncing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [usingLocalFallback, setUsingLocalFallback] = useState(false)
  const [pendingUploads, setPendingUploads] = useState<DrivePendingUpload[]>([])
  const [trash, setTrash] = useState<DriveTrash>(() => readInitialTrash(tenantId, userId) ?? EMPTY_TRASH)
  const [trashStatus, setTrashStatus] = useState<DriveTrashStatus>(() =>
    readInitialTrash(tenantId, userId) ? 'ready' : 'idle',
  )
  const [hasTrashCache, setHasTrashCache] = useState(
    () => readInitialTrash(tenantId, userId) !== null,
  )
  const [trashError, setTrashError] = useState<string | null>(null)
  const [trashBusyId, setTrashBusyId] = useState<string | null>(null)
  const [notesStorageBytes, setNotesStorageBytes] = useState(0)
  const trashRequestIdRef = useRef(0)

  const workspaceRef = useRef(workspace)
  workspaceRef.current = workspace
  const trashRef = useRef(trash)
  trashRef.current = trash
  const pendingUploadsRef = useRef(pendingUploads)
  pendingUploadsRef.current = pendingUploads

  const applyWorkspace = useCallback(
    (next: DriveWorkspace, options?: { persistCache?: boolean }) => {
      setWorkspace(next)
      if (options?.persistCache !== false && userId) {
        scheduleCachedDriveWorkspace(tenantId, userId, next)
      }
    },
    [tenantId, userId],
  )

  const applyTrash = useCallback(
    (next: DriveTrash, options?: { persistCache?: boolean }) => {
      setTrash(next)
      if (options?.persistCache !== false && userId) {
        scheduleCachedDriveTrash(tenantId, userId, next)
      }
    },
    [tenantId, userId],
  )

  const refreshTrash = useCallback(async (options?: { silent?: boolean }) => {
    if (!token) {
      trashRequestIdRef.current += 1
      applyTrash(EMPTY_TRASH, { persistCache: false })
      setTrashStatus('ready')
      setTrashError(null)
      setHasTrashCache(false)
      return
    }

    const requestId = ++trashRequestIdRef.current
    if (!options?.silent) {
      setTrashStatus('loading')
      setTrashError(null)
    }

    try {
      const next = await fetchDriveTrash(token)
      if (requestId !== trashRequestIdRef.current) return
      applyTrash(next)
      setTrashStatus('ready')
      setTrashError(null)
      setHasTrashCache(true)
    } catch {
      if (requestId !== trashRequestIdRef.current) return
      if (options?.silent) return
      setTrashError('Impossible de charger la corbeille. Vérifiez votre connexion.')
      setTrashStatus('error')
    }
  }, [token, applyTrash])

  useEffect(() => {
    trashRequestIdRef.current += 1
    if (!token) {
      applyTrash(EMPTY_TRASH, { persistCache: false })
      setTrashStatus('ready')
      setTrashError(null)
      setHasTrashCache(false)
      return
    }
    const cached = readInitialTrash(tenantId, userId)
    applyTrash(cached ?? EMPTY_TRASH, { persistCache: false })
    setTrashStatus(cached ? 'ready' : 'idle')
    setTrashError(null)
    setHasTrashCache(cached !== null)
  }, [token, tenantId, userId, applyTrash])

  useEffect(() => {
    if (!userId) {
      setWorkspace(EMPTY_WORKSPACE)
      setSyncing(false)
      return
    }
    setWorkspace(readInitialWorkspace(tenantId, userId))
  }, [tenantId, userId])

  useEffect(() => {
    if (!token || !userId) {
      setSyncing(false)
      setLoadError(null)
      setUsingLocalFallback(false)
      return
    }

    const abort = new AbortController()
    let cancelled = false

    setLoadError(null)
    setUsingLocalFallback(false)
    setSyncing(true)

    const handle = scheduleDriveBackgroundSync(() => {
      void (async () => {
        const result = await syncDriveWorkspaceInBackground(
          token,
          tenantId,
          userId,
          abort.signal,
        )
        if (cancelled || abort.signal.aborted) return

        applyWorkspace(result.workspace, { persistCache: true })
        setUsingLocalFallback(result.usingLocalFallback)
        setLoadError(result.error)
        setSyncing(false)
        void refreshTrash({ silent: true })
      })()
    })

    return () => {
      cancelled = true
      abort.abort()
      cancelDriveBackgroundSync(handle)
    }
  }, [token, userId, tenantId, applyWorkspace, refreshTrash])

  useEffect(() => {
    if (!token) {
      setNotesStorageBytes(0)
      return
    }
    let cancelled = false
    void fetchIdeaDumpStorage(token)
      .then((storage) => {
        if (!cancelled) setNotesStorageBytes(storage.usedBytes)
      })
      .catch(() => {
        /* conserve la dernière valeur */
      })
    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => () => {
    flushCachedDriveWorkspace()
    flushCachedWorkspaceHubTrash()
  }, [])

  const folderFileCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const file of workspace.files) {
      if (!file.folderId) continue
      counts.set(file.folderId, (counts.get(file.folderId) ?? 0) + 1)
    }
    return counts
  }, [workspace.files])

  const fileCountByFolderId = useCallback(
    (folderId: string) => folderFileCounts.get(folderId) ?? 0,
    [folderFileCounts],
  )

  const handleUploadFiles = useCallback(
    async (files: File[], folderId?: string | null): Promise<DriveUploadResult> => {
      const empty: DriveUploadResult = {
        succeeded: [],
        failed: [],
        quotaBlocked: false,
        quotaSkipped: [],
        quotaMessage: null,
      }
      if (!token || !files.length) return empty

      const usage = buildDriveStorageUsage(
        computeHubStorageUsedBytes({
          files: workspaceRef.current.files,
          trashFiles: trashRef.current.files,
          pendingUploads: pendingUploadsRef.current,
          notesStorageBytes,
        }),
      )

      const { accepted, skipped, neededBytes } = splitFilesByDriveStorageQuota(files, usage)
      const quotaSkipped = skipped.map((f) => f.name)

      if (accepted.length === 0) {
        const quotaBlocked = !canAcceptDriveUploads(usage) || skipped.length > 0
        return {
          succeeded: [],
          failed: [],
          quotaBlocked,
          quotaSkipped,
          quotaMessage: !canAcceptDriveUploads(usage)
            ? formatDriveStorageFullMessage(usage)
            : formatDriveStorageInsufficientMessage(usage, neededBytes),
        }
      }

      const entries = accepted.map((file) => ({
        file,
        pending: createDrivePendingUpload(file, folderId),
      }))
      setPendingUploads((prev) => [...entries.map((e) => e.pending), ...prev])

      const succeeded: string[] = []
      const failed: string[] = []

      for (const { file, pending } of entries) {
        try {
          const created = await uploadDriveFile(token, file, folderId)
          succeeded.push(created.id)
          setPendingUploads((prev) => prev.filter((p) => p.id !== pending.id))
          setWorkspace((prev) => {
            const next = { ...prev, files: [created, ...prev.files] }
            scheduleCachedDriveWorkspace(tenantId, userId, next)
            return next
          })
        } catch {
          setPendingUploads((prev) => prev.filter((p) => p.id !== pending.id))
          failed.push(file.name)
        }
      }

      if (folderId && succeeded.length > 0) {
        setWorkspace((prev) => ({
          ...prev,
          folders: prev.folders.map((f) =>
            f.id === folderId ? { ...f, updatedAt: new Date().toISOString() } : f,
          ),
        }))
      }

      const quotaMessage =
        quotaSkipped.length > 0
          ? formatDriveStorageInsufficientMessage(
              buildDriveStorageUsage(
                computeHubStorageUsedBytes({
                  files: workspaceRef.current.files,
                  trashFiles: trashRef.current.files,
                  pendingUploads: pendingUploadsRef.current,
                  notesStorageBytes,
                }),
              ),
              skipped.reduce((acc, f) => acc + f.size, 0),
            )
          : null

      return {
        succeeded,
        failed,
        quotaBlocked: quotaSkipped.length > 0 && succeeded.length === 0,
        quotaSkipped,
        quotaMessage,
      }
    },
    [token, tenantId, userId, notesStorageBytes],
  )

  const handleDeleteFile = useCallback(
    async (id: string) => {
      if (token) {
        try {
          await deleteDriveFile(token, id)
        } catch {
          return false
        }
      }
      applyWorkspace({
        ...workspaceRef.current,
        files: workspaceRef.current.files.filter((f) => f.id !== id),
      })
      void refreshTrash({ silent: true })
      return true
    },
    [token, applyWorkspace, refreshTrash],
  )

  const handleMoveFile = useCallback(
    async (fileId: string, folderId: string | null) => {
      const current = workspaceRef.current.files.find((f) => f.id === fileId)
      if (!current || current.folderId === folderId) return true

      if (token) {
        try {
          const updated = await updateDriveFile(token, fileId, { folderId })
          applyWorkspace({
            ...workspaceRef.current,
            files: workspaceRef.current.files.map((f) => (f.id === fileId ? updated : f)),
            folders: workspaceRef.current.folders.map((folder) => {
              const touches =
                folder.id === folderId || folder.id === current.folderId
              return touches
                ? { ...folder, updatedAt: new Date().toISOString() }
                : folder
            }),
          })
          return true
        } catch {
          return false
        }
      }

      applyWorkspace({
        ...workspaceRef.current,
        files: workspaceRef.current.files.map((f) =>
          f.id === fileId ? { ...f, folderId, updatedAt: new Date().toISOString() } : f,
        ),
      })
      return true
    },
    [token, applyWorkspace],
  )

  const handleSaveFolder = useCallback(
    async (
      editingFolder: DriveFolder | null,
      name: string,
      color: DriveFolderColor,
      parentFolderId?: string | null,
    ) => {
      if (!token) return null
      try {
        if (editingFolder) {
          const updated = await updateDriveFolder(token, editingFolder.id, { name, color })
          applyWorkspace({
            ...workspaceRef.current,
            folders: workspaceRef.current.folders.map((f) =>
              f.id === editingFolder.id ? updated : f,
            ),
          })
          return updated
        }
        const created = await createDriveFolder(token, {
          name,
          color,
          parentFolderId: parentFolderId ?? null,
        })
        applyWorkspace({
          ...workspaceRef.current,
          folders: [created, ...workspaceRef.current.folders],
        })
        return created
      } catch {
        return null
      }
    },
    [token, applyWorkspace],
  )

  const handleDeleteFolder = useCallback(
    async (id: string) => {
      const removeIds = new Set([
        id,
        ...driveDescendantFolderIds(workspaceRef.current.folders, id),
      ])
      if (token) {
        try {
          await deleteDriveFolder(token, id)
        } catch {
          return false
        }
      }
      applyWorkspace({
        folders: workspaceRef.current.folders.filter((f) => !removeIds.has(f.id)),
        files: workspaceRef.current.files.filter(
          (f) => !f.folderId || !removeIds.has(f.folderId),
        ),
      })
      void refreshTrash({ silent: true })
      return true
    },
    [token, applyWorkspace, refreshTrash],
  )

  const reloadWorkspace = useCallback(async () => {
    if (!token) return
    try {
      const ws = await fetchDriveWorkspace(token)
      applyWorkspace(ws)
    } catch {
      /* garde l’état local */
    }
  }, [token, applyWorkspace])

  const handleRestoreFolder = useCallback(
    async (id: string) => {
      if (!token) return false
      setTrashBusyId(id)
      try {
        await restoreDriveFolder(token, id)
        await Promise.all([reloadWorkspace(), refreshTrash({ silent: true })])
        return true
      } catch {
        return false
      } finally {
        setTrashBusyId(null)
      }
    },
    [token, reloadWorkspace, refreshTrash],
  )

  const handleRestoreFile = useCallback(
    async (id: string) => {
      if (!token) return false
      setTrashBusyId(id)
      try {
        await restoreDriveFile(token, id)
        await Promise.all([reloadWorkspace(), refreshTrash({ silent: true })])
        return true
      } catch {
        return false
      } finally {
        setTrashBusyId(null)
      }
    },
    [token, reloadWorkspace, refreshTrash],
  )

  const handlePurgeFolder = useCallback(
    async (id: string) => {
      if (!token) return false
      setTrashBusyId(id)
      try {
        await purgeDriveFolder(token, id)
        applyTrash({
          ...trashRef.current,
          folders: trashRef.current.folders.filter((f) => f.id !== id),
          files: trashRef.current.files.filter((f) => f.folderId !== id),
        })
        return true
      } catch {
        return false
      } finally {
        setTrashBusyId(null)
      }
    },
    [token, applyTrash],
  )

  const handlePurgeFile = useCallback(
    async (id: string) => {
      if (!token) return false
      setTrashBusyId(id)
      try {
        await purgeDriveFile(token, id)
        applyTrash({
          ...trashRef.current,
          files: trashRef.current.files.filter((f) => f.id !== id),
        })
        return true
      } catch {
        return false
      } finally {
        setTrashBusyId(null)
      }
    },
    [token, applyTrash],
  )

  const hasCache = hasDriveWorkspaceContent(workspace)

  const storageUsage = useMemo(() => {
    const usedBytes = computeHubStorageUsedBytes({
      files: workspace.files,
      trashFiles: trash.files,
      pendingUploads,
      notesStorageBytes,
    })
    return buildDriveStorageUsage(usedBytes)
  }, [workspace.files, trash.files, pendingUploads, notesStorageBytes])

  const canUpload = canAcceptDriveUploads(storageUsage)

  return {
    workspace,
    trash,
    storageUsage,
    canUpload,
    trashStatus,
    trashError,
    trashBusyId,
    hasTrashCache,
    syncing,
    hasCache,
    loadError,
    usingLocalFallback,
    pendingUploads,
    fileCountByFolderId,
    handleUploadFiles,
    handleDeleteFile,
    handleMoveFile,
    handleSaveFolder,
    handleDeleteFolder,
    handleRestoreFolder,
    handleRestoreFile,
    handlePurgeFolder,
    handlePurgeFile,
    refreshTrash,
  }
}

export type UseDriveWorkspaceReturn = ReturnType<typeof useDriveWorkspace>
