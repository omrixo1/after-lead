import { createContext, useContext } from 'react'

import type { UseIdeaDumpWorkspaceReturn } from '@/hooks/use-idea-dump-workspace'
import type { IdeaFolder, IdeaNote } from '@/lib/idea-dump-storage'

export type IdeaDumpComposeState = {
  editing: IdeaNote | null
  defaultFolderId: string | null
  returnTo: string
}

export type IdeaDumpOutletContext = UseIdeaDumpWorkspaceReturn & {
  openCompose: (options?: { note?: IdeaNote | null; folderId?: string | null; returnTo?: string }) => void
  openCreateFolder: () => void
  openEditFolder: (folder: IdeaFolder) => void
  openDeleteFolderConfirm: (folder: IdeaFolder) => void
  folderDialogOpen: boolean
  setFolderDialogOpen: (open: boolean) => void
  editingFolder: IdeaFolder | null
  setEditingFolder: (folder: IdeaFolder | null) => void
}

export const IdeaDumpContext = createContext<IdeaDumpOutletContext | null>(null)

export function useIdeaDumpContext() {
  const ctx = useContext(IdeaDumpContext)
  if (!ctx) throw new Error('useIdeaDumpContext must be used within IdeaDumpLayout')
  return ctx
}
