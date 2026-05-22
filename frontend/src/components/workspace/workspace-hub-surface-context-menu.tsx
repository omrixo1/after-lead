import { FolderPlus, SquarePen, Upload } from 'lucide-react'
import type { ReactNode } from 'react'

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'

/** Clic droit sur la zone vide — Drive (comme Google Drive). */
export function WorkspaceHubDriveSurfaceContextMenu({
  onNewFolder,
  onUpload,
  disabled,
  children,
}: {
  /** Absent dans une vue dossier (pas de sous-dossiers). */
  onNewFolder?: () => void
  onUpload: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={disabled}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent collisionPadding={12} className="min-w-[11rem]">
        {onNewFolder ? (
          <>
            <ContextMenuItem onClick={onNewFolder}>
              <FolderPlus className="size-3.5" />
              Nouveau dossier
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        ) : null}
        <ContextMenuItem onClick={onUpload}>
          <Upload className="size-3.5" />
          Importer des fichiers
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** Clic droit sur la zone vide — Notes & Docs. */
export function WorkspaceHubNotesSurfaceContextMenu({
  onNewFolder,
  onNewNote,
  onImport,
  importDisabled,
  disabled,
  children,
}: {
  onNewFolder: () => void
  onNewNote: () => void
  onImport: () => void
  importDisabled?: boolean
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={disabled}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent collisionPadding={12} className="min-w-[11rem]">
        <ContextMenuItem onClick={onNewFolder}>
          <FolderPlus className="size-3.5" />
          Nouveau dossier
        </ContextMenuItem>
        <ContextMenuItem onClick={onNewNote}>
          <SquarePen className="size-3.5" />
          Nouvelle note
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem disabled={importDisabled} onClick={onImport}>
          <Upload className="size-3.5" />
          Importer un document
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
