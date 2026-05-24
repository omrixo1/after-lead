import { FolderPlus, Plus, Upload } from 'lucide-react'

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

export type DriveAddMenuButtonProps = {
  onNewFolder?: () => void
  onUpload: () => void
  uploadDisabled?: boolean
  uploadDisabledTitle?: string
  className?: string
}

export function DriveAddMenuButton({
  onNewFolder,
  onUpload,
  uploadDisabled,
  uploadDisabledTitle,
  className,
}: DriveAddMenuButtonProps) {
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
          <>
            <DropdownMenuItem
              className="gap-2 rounded-lg px-2.5 py-2 font-medium"
              onClick={onNewFolder}
            >
              <FolderPlus className="size-4 shrink-0 opacity-80" aria-hidden />
              Nouveau dossier
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem
          className="gap-2 rounded-lg px-2.5 py-2 font-medium"
          disabled={uploadDisabled}
          title={uploadDisabled ? uploadDisabledTitle : undefined}
          onClick={onUpload}
        >
          <Upload className="size-4 shrink-0 opacity-80" aria-hidden />
          Importer
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
