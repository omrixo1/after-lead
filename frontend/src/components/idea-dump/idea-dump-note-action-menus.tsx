import { Pin } from 'lucide-react'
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

export type IdeaDumpNoteActions = {
  pinned: boolean
  onOpen: () => void
  onPrint: () => void
  onDownloadPdf: () => void
  onDownloadDoc: () => void
  onPin: () => void
  onDelete: () => void
}

type MenuItemComponent = typeof ContextMenuItem | typeof DropdownMenuItem
type SeparatorComponent = typeof ContextMenuSeparator | typeof DropdownMenuSeparator

function IdeaDumpNoteActionItems({
  actions,
  Item,
  Separator,
}: {
  actions: IdeaDumpNoteActions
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
        Modifier
      </ItemAny>
      <Sep />
      <ItemAny
        onClick={(e) => {
          e.stopPropagation()
          actions.onPrint()
        }}
      >
        Imprimer
      </ItemAny>
      <ItemAny
        onClick={(e) => {
          e.stopPropagation()
          actions.onDownloadPdf()
        }}
      >
        Télécharger PDF
      </ItemAny>
      <ItemAny
        onClick={(e) => {
          e.stopPropagation()
          actions.onDownloadDoc()
        }}
      >
        Télécharger .doc
      </ItemAny>
      <Sep />
      <ItemAny
        onClick={(e) => {
          e.stopPropagation()
          actions.onPin()
        }}
      >
        <Pin className="mr-2 size-3.5" />
        {actions.pinned ? 'Désépingler' : 'Épingler'}
      </ItemAny>
      <Sep />
      <ItemAny
        variant="destructive"
        onClick={(e) => {
          e.stopPropagation()
          actions.onDelete()
        }}
      >
        Supprimer
      </ItemAny>
    </>
  )
}

export function IdeaDumpNoteContextMenu({
  actions,
  children,
}: {
  actions: IdeaDumpNoteActions
  children: ReactNode
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent collisionPadding={12} className="min-w-[10rem]">
        <IdeaDumpNoteActionItems
          actions={actions}
          Item={ContextMenuItem}
          Separator={ContextMenuSeparator}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function IdeaDumpNoteOptionsDropdown({
  actions,
  trigger,
}: {
  actions: IdeaDumpNoteActions
  trigger: ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[10rem]">
        <IdeaDumpNoteActionItems
          actions={actions}
          Item={DropdownMenuItem}
          Separator={DropdownMenuSeparator}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
