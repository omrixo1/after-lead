import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import '@/components/idea-dump/idea-dump-motion.css'
import { IdeaDumpComposeSkeleton } from '@/components/idea-dump/idea-dump-compose-skeleton'
import { IDEA_DUMP_COMPOSE_SHELL_CLASS } from '@/components/idea-dump/idea-dump-compose-layout'
import { IDEA_DUMP_COMPOSE_EXIT_MS } from '@/lib/idea-dump-motion'
import { IdeaDumpFolderDeleteDialog } from '@/components/idea-dump/idea-dump-folder-delete-dialog'
import { IdeaDumpFolderDialog } from '@/components/idea-dump/idea-dump-folder-dialog'
import { IdeaDumpStatusBanner } from '@/components/idea-dump/idea-dump-status-banner'
import { useIdeaDumpWorkspace } from '@/hooks/use-idea-dump-workspace'
import { prefetchIdeaDumpFolderRoute } from '@/lib/idea-dump-route-prefetch'
import type { IdeaFolder } from '@/lib/idea-dump-storage'
import {
  isWorkspaceHubNotesFolderPath,
  WORKSPACE_HUB_PATH_PREFIX,
} from '@/lib/workspace-hub-tabs'
import { cn } from '@/lib/utils'

import { useRefreshWorkspaceHubHeader } from '@/pages/workspace/workspace-hub-drive-header-bridge'

import { IdeaDumpContext, type IdeaDumpComposeState, type IdeaDumpOutletContext } from './idea-dump-context'
import { IdeaDumpPageTransition } from './IdeaDumpPageTransition'

const IdeaDumpComposeView = lazy(() =>
  import('@/components/idea-dump/idea-dump-compose-view').then((m) => ({
    default: m.IdeaDumpComposeView,
  })),
)

export function IdeaDumpLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const workspaceState = useIdeaDumpWorkspace()
  const refreshHubHeader = useRefreshWorkspaceHubHeader()

  useEffect(() => {
    void import('@/components/idea-dump/idea-dump-compose-view')
    prefetchIdeaDumpFolderRoute()
  }, [])

  const [folderDialogOpen, setFolderDialogOpen] = useState(false)
  const [editingFolder, setEditingFolder] = useState<IdeaFolder | null>(null)
  const [folderPendingDelete, setFolderPendingDelete] = useState<IdeaFolder | null>(null)
  const [folderDeleteBusy, setFolderDeleteBusy] = useState(false)
  const [compose, setCompose] = useState<IdeaDumpComposeState | null>(null)
  const [composeExiting, setComposeExiting] = useState(false)
  const composeExitTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const openCompose: IdeaDumpOutletContext['openCompose'] = (options) => {
    const returnTo = options?.returnTo ?? location.pathname
    setCompose({
      editing: options?.note ?? null,
      defaultFolderId: options?.folderId ?? options?.note?.folderId ?? null,
      returnTo,
    })
  }

  const contextValue = useMemo<IdeaDumpOutletContext>(
    () => ({
      ...workspaceState,
      handleDeleteNote: async (id: string) => {
        await workspaceState.handleDeleteNote(id)
        void refreshHubHeader?.()
      },
      handleDeleteNoteById: async (noteId: string) => {
        const ok = await workspaceState.handleDeleteNoteById(noteId)
        if (ok) void refreshHubHeader?.()
        return ok
      },
      openCompose,
      openCreateFolder: () => {
        setEditingFolder(null)
        setFolderDialogOpen(true)
      },
      openEditFolder: (folder) => {
        setEditingFolder(folder)
        setFolderDialogOpen(true)
      },
      openDeleteFolderConfirm: (folder) => {
        setFolderPendingDelete(folder)
      },
      folderDialogOpen,
      setFolderDialogOpen,
      editingFolder,
      setEditingFolder,
    }),
    [workspaceState, folderDialogOpen, editingFolder, location.pathname, refreshHubHeader],
  )

  async function confirmDeleteFolder() {
    if (!folderPendingDelete || folderDeleteBusy) return
    const folderId = folderPendingDelete.id
    setFolderDeleteBusy(true)
    try {
      const ok = await workspaceState.handleDeleteFolder(folderId)
      if (!ok) return
      setFolderPendingDelete(null)
      void refreshHubHeader?.()
      if (isWorkspaceHubNotesFolderPath(location.pathname, folderId)) {
        navigate(WORKSPACE_HUB_PATH_PREFIX, { replace: true })
      }
    } finally {
      setFolderDeleteBusy(false)
    }
  }

  useEffect(
    () => () => {
      if (composeExitTimer.current) clearTimeout(composeExitTimer.current)
    },
    [],
  )

  function closeCompose() {
    if (!compose || composeExiting) return
    setComposeExiting(true)
    composeExitTimer.current = setTimeout(() => {
      setCompose(null)
      setComposeExiting(false)
      composeExitTimer.current = null
    }, IDEA_DUMP_COMPOSE_EXIT_MS)
  }

  async function handleDeleteNoteInCompose(noteId: string) {
    const ok = await contextValue.handleDeleteNoteById(noteId)
    if (ok) closeCompose()
  }

  if (compose) {
    return (
      <Suspense
        fallback={
          <div className={cn(IDEA_DUMP_COMPOSE_SHELL_CLASS, 'idea-dump-view-enter')}>
            <IdeaDumpComposeSkeleton />
          </div>
        }
      >
        <div
          className={cn(
            IDEA_DUMP_COMPOSE_SHELL_CLASS,
            composeExiting ? 'idea-dump-view-exit' : 'idea-dump-view-enter',
          )}
        >
          <IdeaDumpComposeView
            editing={compose.editing}
            folders={workspaceState.workspace.folders}
            defaultFolderId={compose.defaultFolderId}
            onBack={closeCompose}
            onAutoSave={workspaceState.handleAutoSaveNote}
            onDelete={handleDeleteNoteInCompose}
            uploadImage={workspaceState.uploadImage}
          />
        </div>
      </Suspense>
    )
  }

  const showStatusBanner = Boolean(workspaceState.loadError)

  return (
    <IdeaDumpContext.Provider value={contextValue}>
      <div
        className={cn(
          'min-w-0 space-y-10 transition-opacity duration-200',
          workspaceState.syncing && workspaceState.hasCache && 'opacity-[0.98]',
        )}
      >
        {showStatusBanner ? (
          <IdeaDumpStatusBanner
            loadError={workspaceState.loadError!}
            usingLocalFallback={workspaceState.usingLocalFallback}
          />
        ) : null}

        <IdeaDumpPageTransition />
      </div>

      <IdeaDumpFolderDialog
        open={folderDialogOpen}
        onOpenChange={(open) => {
          setFolderDialogOpen(open)
          if (!open) setEditingFolder(null)
        }}
        editing={editingFolder}
        onSave={async (name, color) => {
          await workspaceState.handleSaveFolder(editingFolder, name, color)
          setEditingFolder(null)
        }}
      />

      <IdeaDumpFolderDeleteDialog
        folder={folderPendingDelete}
        noteCount={
          folderPendingDelete
            ? workspaceState.noteCountByFolderId(folderPendingDelete.id)
            : 0
        }
        open={folderPendingDelete !== null}
        busy={folderDeleteBusy}
        onOpenChange={(open) => {
          if (!open && !folderDeleteBusy) setFolderPendingDelete(null)
        }}
        onConfirm={() => void confirmDeleteFolder()}
      />
    </IdeaDumpContext.Provider>
  )
}
