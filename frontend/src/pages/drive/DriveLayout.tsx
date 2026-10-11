import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import '@/components/idea-dump/idea-dump-motion.css'
import { DriveFilePlayer } from '@/components/drive/drive-file-player'
import { DriveFileDeleteDialog } from '@/components/drive/drive-file-delete-dialog'
import { DriveFolderDeleteDialog } from '@/components/drive/drive-folder-delete-dialog'
import { DriveFolderDialog } from '@/components/drive/drive-folder-dialog'
import { DriveStatusBanner } from '@/components/drive/drive-status-banner'
import { DriveStorageQuotaBanner } from '@/components/drive/drive-storage-quota-banner'
import { useDriveWorkspace } from '@/hooks/use-drive-workspace'
import { useRefreshWorkspaceHubHeader } from '@/pages/workspace/workspace-hub-drive-header-bridge'
import { sortDriveFilesForPlayer } from '@/lib/drive-preview'
import type { DriveFile, DriveFolder } from '@/lib/drive-storage'
import { WORKSPACE_HUB_NAV_HREF, workspaceHubDriveFolderPath } from '@/lib/workspace-hub-tabs'
import { cn } from '@/lib/utils'

import { DriveContext, type DriveOutletContext } from './drive-context'
import { DrivePageTransition } from './DrivePageTransition'

export function DriveLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const workspaceState = useDriveWorkspace()

  const [folderDialogOpen, setFolderDialogOpen] = useState(false)
  const [editingFolder, setEditingFolder] = useState<DriveFolder | null>(null)
  const [createFolderParentId, setCreateFolderParentId] = useState<string | null>(null)
  const [folderPendingDelete, setFolderPendingDelete] = useState<DriveFolder | null>(null)
  const [folderDeleteBusy, setFolderDeleteBusy] = useState(false)
  const [filePendingDelete, setFilePendingDelete] = useState<DriveFile | null>(null)
  const [fileDeleteBusy, setFileDeleteBusy] = useState(false)
  const [playerFile, setPlayerFile] = useState<DriveFile | null>(null)
  const [playerFiles, setPlayerFiles] = useState<DriveFile[]>([])

  const openFilePlayer = useCallback((file: DriveFile, scope?: DriveFile[]) => {
    const pool = scope?.length ? scope : [file]
    const list = sortDriveFilesForPlayer(pool)
    const active = list.find((f) => f.id === file.id) ?? file
    setPlayerFiles(list)
    setPlayerFile(active)
  }, [])

  const closeFilePlayer = useCallback(() => {
    setPlayerFile(null)
    setPlayerFiles([])
  }, [])

  const contextValue = useMemo<DriveOutletContext>(
    () => ({
      ...workspaceState,
      openFilePlayer,
      openCreateFolder: (parentFolderId?: string | null) => {
        setEditingFolder(null)
        setCreateFolderParentId(parentFolderId ?? null)
        setFolderDialogOpen(true)
      },
      openEditFolder: (folder) => {
        setEditingFolder(folder)
        setFolderDialogOpen(true)
      },
      openDeleteFolderConfirm: (folder) => {
        setFolderPendingDelete(folder)
      },
      openDeleteFileConfirm: (file) => {
        setFilePendingDelete(file)
      },
      folderDialogOpen,
      setFolderDialogOpen,
      editingFolder,
      setEditingFolder,
    }),
    [workspaceState, folderDialogOpen, editingFolder, openFilePlayer],
  )

  async function confirmDeleteFile() {
    if (!filePendingDelete || fileDeleteBusy) return
    const fileId = filePendingDelete.id
    setFileDeleteBusy(true)
    try {
      const ok = await workspaceState.handleDeleteFile(fileId)
      if (!ok) return
      setFilePendingDelete(null)
      if (playerFile?.id === fileId) closeFilePlayer()
    } finally {
      setFileDeleteBusy(false)
    }
  }

  async function confirmDeleteFolder() {
    if (!folderPendingDelete || folderDeleteBusy) return
    const folderId = folderPendingDelete.id
    setFolderDeleteBusy(true)
    try {
      const ok = await workspaceState.handleDeleteFolder(folderId)
      if (!ok) return
      setFolderPendingDelete(null)
      if (location.pathname.includes(workspaceHubDriveFolderPath(folderId))) {
        const parentId = folderPendingDelete.parentFolderId
        navigate(
          parentId ? workspaceHubDriveFolderPath(parentId) : WORKSPACE_HUB_NAV_HREF,
          { replace: true },
        )
      }
    } finally {
      setFolderDeleteBusy(false)
    }
  }

  const showStatusBanner = Boolean(workspaceState.loadError)
  const refreshHubHeader = useRefreshWorkspaceHubHeader()
  useEffect(() => {
    void refreshHubHeader?.()
  }, [
    refreshHubHeader,
    workspaceState.trash.folders.length,
    workspaceState.trash.files.length,
    workspaceState.workspace.files.length,
    workspaceState.storageUsage.usedBytes,
  ])

  return (
    <DriveContext.Provider value={contextValue}>
      <div
        className={cn(
          'min-w-0 space-y-10 transition-opacity duration-200',
          workspaceState.syncing && workspaceState.hasCache && 'opacity-[0.98]',
        )}
      >
        {showStatusBanner ? (
          <DriveStatusBanner
            loadError={workspaceState.loadError!}
            usingLocalFallback={workspaceState.usingLocalFallback}
          />
        ) : null}

        {workspaceState.hasCache ? (
          <DriveStorageQuotaBanner usage={workspaceState.storageUsage} />
        ) : null}

        <DrivePageTransition />
      </div>

      <DriveFolderDialog
        open={folderDialogOpen}
        onOpenChange={(open) => {
          setFolderDialogOpen(open)
          if (!open) {
            setEditingFolder(null)
            setCreateFolderParentId(null)
          }
        }}
        editing={editingFolder}
        parentFolderName={
          createFolderParentId
            ? workspaceState.workspace.folders.find((f) => f.id === createFolderParentId)
                ?.name
            : undefined
        }
        onSave={async (name, color) => {
          await workspaceState.handleSaveFolder(
            editingFolder,
            name,
            color,
            editingFolder ? undefined : createFolderParentId,
          )
          setEditingFolder(null)
          setCreateFolderParentId(null)
        }}
      />

      <DriveFilePlayer
        file={playerFile}
        files={playerFiles}
        open={playerFile !== null}
        onOpenChange={(open) => {
          if (!open) closeFilePlayer()
        }}
        onFileChange={setPlayerFile}
      />

      <DriveFileDeleteDialog
        file={filePendingDelete}
        open={filePendingDelete !== null}
        busy={fileDeleteBusy}
        onOpenChange={(open) => {
          if (!open && !fileDeleteBusy) setFilePendingDelete(null)
        }}
        onConfirm={() => void confirmDeleteFile()}
      />

      <DriveFolderDeleteDialog
        folder={folderPendingDelete}
        fileCount={
          folderPendingDelete
            ? workspaceState.fileCountByFolderId(folderPendingDelete.id)
            : 0
        }
        open={folderPendingDelete !== null}
        busy={folderDeleteBusy}
        onOpenChange={(open) => {
          if (!open && !folderDeleteBusy) setFolderPendingDelete(null)
        }}
        onConfirm={() => void confirmDeleteFolder()}
      />
    </DriveContext.Provider>
  )
}
