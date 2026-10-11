import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  cancelIdeaDumpBackgroundSync,
  hasIdeaWorkspaceContent,
  readIdeaDumpCacheSnapshot,
  scheduleIdeaDumpBackgroundSync,
  syncIdeaDumpWorkspaceInBackground,
} from '@/lib/idea-dump-background-sync'
import {
  createIdeaDumpFolder,
  createIdeaDumpNote,
  deleteIdeaDumpFolder,
  deleteIdeaDumpNote,
  updateIdeaDumpFolder,
  updateIdeaDumpNote,
  uploadIdeaDumpImage,
} from '@/lib/idea-dump-api'
import { IDEA_DUMP_TRASH_RETENTION_DAYS } from '@/lib/idea-dump-constants'
import {
  flushCachedIdeaWorkspace,
  flushPatchCachedIdeaWorkspace,
  scheduleCachedIdeaWorkspace,
  schedulePatchCachedIdeaWorkspaceNote,
} from '@/lib/idea-dump-workspace-cache'
import type { IdeaDumpWorkspace, IdeaFolder, IdeaNoteColor, IdeaNoteDraft } from '@/lib/idea-dump-storage'

const EMPTY_WORKSPACE: IdeaDumpWorkspace = { folders: [], notes: [] }

function readInitialWorkspace(tenantId: string | undefined, userId: string) {
  if (!userId) return EMPTY_WORKSPACE
  return readIdeaDumpCacheSnapshot(tenantId, userId) ?? EMPTY_WORKSPACE
}

export function useIdeaDumpWorkspace() {
  const { token, user } = useAuth()
  const userId = user?.id ?? ''
  const tenantId = user?.tenantId

  const [workspace, setWorkspace] = useState<IdeaDumpWorkspace>(() =>
    readInitialWorkspace(tenantId, userId),
  )
  const [syncing, setSyncing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [usingLocalFallback, setUsingLocalFallback] = useState(false)

  const workspaceRef = useRef(workspace)
  workspaceRef.current = workspace

  const applyWorkspace = useCallback(
    (next: IdeaDumpWorkspace, options?: { persistCache?: boolean }) => {
      setWorkspace(next)
      if (options?.persistCache !== false && userId) {
        scheduleCachedIdeaWorkspace(tenantId, userId, next)
      }
    },
    [tenantId, userId],
  )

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

    const handle = scheduleIdeaDumpBackgroundSync(() => {
      void (async () => {
        const result = await syncIdeaDumpWorkspaceInBackground(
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
      })()
    })

    return () => {
      cancelled = true
      abort.abort()
      cancelIdeaDumpBackgroundSync(handle)
    }
  }, [token, userId, tenantId, applyWorkspace])

  useEffect(
    () => () => {
      flushCachedIdeaWorkspace()
      flushPatchCachedIdeaWorkspace()
    },
    [],
  )

  const folderNoteCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const note of workspace.notes) {
      if (!note.folderId) continue
      counts.set(note.folderId, (counts.get(note.folderId) ?? 0) + 1)
    }
    return counts
  }, [workspace.notes])

  const noteCountByFolderId = useCallback(
    (folderId: string) => folderNoteCounts.get(folderId) ?? 0,
    [folderNoteCounts],
  )

  const uploadImage = useCallback(
    async (file: File, noteId?: string | null) => {
      if (!token) throw new Error('Non connecté')
      const { url } = await uploadIdeaDumpImage(token, file, noteId)
      return url
    },
    [token],
  )

  const handleAutoSaveNote = useCallback(
    async (draft: IdeaNoteDraft, noteId: string | null): Promise<string | undefined> => {
      if (!draft.body.trim() || !token) return undefined

      if (noteId) {
        const updated = await updateIdeaDumpNote(token, noteId, draft)
        setWorkspace((prev) => ({
          ...prev,
          notes: prev.notes.map((n) => (n.id === noteId ? updated : n)),
        }))
        schedulePatchCachedIdeaWorkspaceNote(tenantId, userId, updated)
        return updated.id
      }

      const created = await createIdeaDumpNote(token, draft)
      setWorkspace((prev) => {
        const next = { ...prev, notes: [created, ...prev.notes] }
        scheduleCachedIdeaWorkspace(tenantId, userId, next)
        return next
      })
      return created.id
    },
    [token, tenantId, userId],
  )

  const handleDeleteNoteById = useCallback(
    async (noteId: string) => {
      if (
        !window.confirm(
          `Mettre cette note à la corbeille ? Elle sera conservée ${IDEA_DUMP_TRASH_RETENTION_DAYS} jours.`,
        )
      ) {
        return false
      }
      if (token) {
        try {
          await deleteIdeaDumpNote(token, noteId)
        } catch {
          return false
        }
      }
      applyWorkspace({
        ...workspaceRef.current,
        notes: workspaceRef.current.notes.filter((n) => n.id !== noteId),
      })
      return true
    },
    [token, applyWorkspace],
  )

  const handleDeleteNote = useCallback(
    async (id: string) => {
      if (
        !window.confirm(
          `Mettre cette note à la corbeille ? Elle sera conservée ${IDEA_DUMP_TRASH_RETENTION_DAYS} jours.`,
        )
      ) {
        return
      }
      if (token) {
        try {
          await deleteIdeaDumpNote(token, id)
        } catch {
          return
        }
      }
      applyWorkspace({
        ...workspaceRef.current,
        notes: workspaceRef.current.notes.filter((n) => n.id !== id),
      })
    },
    [token, applyWorkspace],
  )

  const handleMoveNote = useCallback(
    async (noteId: string, folderId: string | null) => {
      const current = workspaceRef.current.notes.find((n) => n.id === noteId)
      if (!current || current.folderId === folderId) return true

      if (folderId) {
        const folderExists = workspaceRef.current.folders.some((f) => f.id === folderId)
        if (!folderExists) return false
      }

      if (token) {
        try {
          const updated = await updateIdeaDumpNote(token, noteId, { folderId })
          setWorkspace((prev) => {
            const next = {
              ...prev,
              notes: prev.notes.map((n) => (n.id === noteId ? updated : n)),
            }
            scheduleCachedIdeaWorkspace(tenantId, userId, next)
            return next
          })
          schedulePatchCachedIdeaWorkspaceNote(tenantId, userId, updated)
          return true
        } catch {
          return false
        }
      }

      const updated: typeof current = {
        ...current,
        folderId,
        updatedAt: new Date().toISOString(),
      }
      applyWorkspace({
        ...workspaceRef.current,
        notes: workspaceRef.current.notes.map((n) => (n.id === noteId ? updated : n)),
      })
      return true
    },
    [token, tenantId, userId, applyWorkspace],
  )

  const handleTogglePin = useCallback(
    async (id: string) => {
      const note = workspaceRef.current.notes.find((n) => n.id === id)
      if (!note || !token) return
      const pinned = !note.pinned
      try {
        const updated = await updateIdeaDumpNote(token, id, { pinned })
        setWorkspace((prev) => {
          const next = {
            ...prev,
            notes: prev.notes.map((n) => (n.id === id ? updated : n)),
          }
          scheduleCachedIdeaWorkspace(tenantId, userId, next)
          return next
        })
      } catch {
        /* ignore */
      }
    },
    [token, tenantId, userId],
  )

  const handleSaveFolder = useCallback(
    async (editingFolder: IdeaFolder | null, name: string, color: IdeaNoteColor) => {
      if (!token) return null
      try {
        if (editingFolder) {
          const updated = await updateIdeaDumpFolder(token, editingFolder.id, { name, color })
          applyWorkspace({
            ...workspaceRef.current,
            folders: workspaceRef.current.folders.map((f) =>
              f.id === editingFolder.id ? updated : f,
            ),
          })
          return updated
        }
        const created = await createIdeaDumpFolder(token, { name, color })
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
      if (token) {
        try {
          await deleteIdeaDumpFolder(token, id)
        } catch {
          return false
        }
      }
      applyWorkspace({
        folders: workspaceRef.current.folders.filter((f) => f.id !== id),
        notes: workspaceRef.current.notes.filter((n) => n.folderId !== id),
      })
      return true
    },
    [token, applyWorkspace],
  )

  const hasCache = hasIdeaWorkspaceContent(workspace)

  return {
    workspace,
    syncing,
    hasCache,
    loadError,
    usingLocalFallback,
    folderNoteCounts,
    noteCountByFolderId,
    uploadImage,
    handleAutoSaveNote,
    handleDeleteNoteById,
    handleDeleteNote,
    handleTogglePin,
    handleMoveNote,
    handleSaveFolder,
    handleDeleteFolder,
  }
}

export type UseIdeaDumpWorkspaceReturn = ReturnType<typeof useIdeaDumpWorkspace>
