import { createContext, useContext } from 'react'

import type { UseDriveWorkspaceReturn } from '@/hooks/use-drive-workspace'
import type { DriveFile, DriveFolder } from '@/lib/drive-storage'

export type DriveOutletContext = UseDriveWorkspaceReturn & {
  openCreateFolder: (parentFolderId?: string | null) => void
  openEditFolder: (folder: DriveFolder) => void
  openDeleteFolderConfirm: (folder: DriveFolder) => void
  openDeleteFileConfirm: (file: DriveFile) => void
  folderDialogOpen: boolean
  setFolderDialogOpen: (open: boolean) => void
  editingFolder: DriveFolder | null
  setEditingFolder: (folder: DriveFolder | null) => void
  openFilePlayer: (file: DriveFile, scope?: DriveFile[]) => void
}

export const DriveContext = createContext<DriveOutletContext | null>(null)

export function useDriveContext() {
  const ctx = useContext(DriveContext)
  if (!ctx) throw new Error('useDriveContext must be used within DriveLayout')
  return ctx
}
