import { Download, Eye, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export type DriveFileActions = {
  fileName: string
  onOpen: () => void
  onDownload: () => void
  onDelete: () => void
}

type MenuItemComponent = typeof ContextMenuItem | typeof DropdownMenuItem
type SeparatorComponent = typeof ContextMenuSeparator | typeof DropdownMenuSeparator

function DriveFileActionItems({
  actions,
  Item,
  Separator,
}: {
  actions: DriveFileActions
  Item: MenuItemComponent
  Separator: SeparatorComponent
}) {
  const ItemAny = Item as typeof ContextMenuItem
  const Sep = Separator as typeof ContextMenuSeparator
  return (
    <>
      <ItemAny
        onClick={(e) => {
          e.stopPropagation()
          actions.onOpen()
        }}
      >
        <Eye className="size-3.5" />
        Ouvrir
      </ItemAny>
      <ItemAny
        onClick={(e) => {
          e.stopPropagation()
          actions.onDownload()
        }}
      >
        <Download className="size-3.5" />
        Télécharger
      </ItemAny>
      <Sep />
      <ItemAny
        variant="destructive"
        onClick={(e) => {
          e.stopPropagation()
          actions.onDelete()
        }}
      >
        <Trash2 className="size-3.5" />
        Supprimer
      </ItemAny>
    </>
  )
}

export function DriveFileContextMenu({
  actions,
  children,
}: {
  actions: DriveFileActions
  children: ReactNode
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent collisionPadding={12}>
        <DriveFileActionItems
          actions={actions}
          Item={ContextMenuItem}
          Separator={ContextMenuSeparator}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function DriveFileOptionsDropdown({
  actions,
  trigger,
}: {
  actions: DriveFileActions
  trigger: ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="bottom" collisionPadding={12} className="z-50">
        <DriveFileActionItems
          actions={actions}
          Item={DropdownMenuItem}
          Separator={DropdownMenuSeparator}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
