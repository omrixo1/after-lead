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

export type WorkspaceHubFolderActions = {
  onOpen?: () => void
  onEdit: () => void
  onDelete: () => void
}

type MenuItemComponent = typeof ContextMenuItem | typeof DropdownMenuItem
type SeparatorComponent = typeof ContextMenuSeparator | typeof DropdownMenuSeparator

function WorkspaceHubFolderActionItems({
  actions,
  Item,
  Separator,
}: {
  actions: WorkspaceHubFolderActions
  Item: MenuItemComponent
  Separator: SeparatorComponent
}) {
  const ItemAny = Item as typeof ContextMenuItem
  const Sep = Separator as typeof ContextMenuSeparator
  return (
    <>
      {actions.onOpen ? (
        <ItemAny
          onClick={(e) => {
            e.stopPropagation()
            actions.onOpen?.()
          }}
        >
          Ouvrir
        </ItemAny>
      ) : null}
      <ItemAny
        onClick={(e) => {
          e.stopPropagation()
          actions.onEdit()
        }}
      >
        Modifier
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

export function WorkspaceHubFolderContextMenu({
  actions,
  children,
}: {
  actions: WorkspaceHubFolderActions
  children: ReactNode
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent collisionPadding={12}>
        <WorkspaceHubFolderActionItems
          actions={actions}
          Item={ContextMenuItem}
          Separator={ContextMenuSeparator}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function WorkspaceHubFolderOptionsDropdown({
  actions,
  trigger,
}: {
  actions: WorkspaceHubFolderActions
  trigger: ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={12}>
        <WorkspaceHubFolderActionItems
          actions={actions}
          Item={DropdownMenuItem}
          Separator={DropdownMenuSeparator}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
