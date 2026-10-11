import { FileUp, FolderPlus, Loader2, Plus, SquarePen } from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS } from '@/lib/toolbar-dropdown-ui'
import { workspaceHubAddMenuPlusIconClass, workspaceHubAddMenuTriggerClass } from '@/lib/workspace-hub-add-menu-ui'
import { cn } from '@/lib/utils'

export type IdeaDumpAddMenuButtonProps = {
  onNewFolder?: () => void
  onNewNote: () => void
  onImport?: () => void
  importDisabled?: boolean
  importDisabledTitle?: string
  importing?: boolean
  className?: string
}

export function IdeaDumpAddMenuButton({
  onNewFolder,
  onNewNote,
  onImport,
  importDisabled,
  importDisabledTitle,
  importing,
  className,
}: IdeaDumpAddMenuButtonProps) {
  const importBlocked = importDisabled || importing

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={workspaceHubAddMenuTriggerClass(className)}
          aria-label="Ajouter"
        >
          <Plus className={workspaceHubAddMenuPlusIconClass} aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side="bottom"
        collisionPadding={12}
        className={cn('min-w-[12.5rem]', TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS)}
      >
        {onNewFolder ? (
          <DropdownMenuItem
            className="gap-2 rounded-lg px-2.5 py-2 font-medium"
            onClick={onNewFolder}
          >
            <FolderPlus className="size-4 shrink-0 opacity-80" aria-hidden />
            Nouveau dossier
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          className="gap-2 rounded-lg px-2.5 py-2 font-medium"
          onClick={onNewNote}
        >
          <SquarePen className="size-4 shrink-0 opacity-80" aria-hidden />
          Nouvelle note
        </DropdownMenuItem>
        {onImport ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="gap-2 rounded-lg px-2.5 py-2 font-medium"
              disabled={importBlocked}
              title={
                importing
                  ? 'Import en cours…'
                  : importDisabled
                    ? importDisabledTitle
                    : undefined
              }
              onClick={onImport}
            >
              {importing ? (
                <Loader2 className="size-4 shrink-0 animate-spin opacity-80" aria-hidden />
              ) : (
                <FileUp className="size-4 shrink-0 opacity-80" aria-hidden />
              )}
              Importer PDF / Word
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
