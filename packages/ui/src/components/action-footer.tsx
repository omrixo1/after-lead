'use client'

import * as React from 'react'
import { ChevronDown } from 'lucide-react'

import { cn } from '../cn'
import { Button } from './button'
import { ConfirmDialog } from './confirm-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './menu'

export type ActionFooterItem = {
  id: string
  label: string
  onSelect: () => void
  disabled?: boolean
  destructive?: boolean
  /** Si true, ouvre ConfirmDialog avant onSelect (actions destructives). */
  needsConfirm?: boolean
  confirmTitle?: string
  confirmDescription?: string
  confirmLabel?: string
  cancelLabel?: string
}

export type ActionFooterProps = {
  primary?: ActionFooterItem | null
  secondary?: ActionFooterItem | null
  more?: ActionFooterItem[]
  /** Tiroirs < 480px : primary en flex-1, secondaires compacts. */
  narrow?: boolean
  className?: string
  /** Libellé du menu Plus (défaut « Plus »). */
  moreLabel?: string
  cancelConfirmLabel?: string
}

const FOOTER_SHELL =
  'flex h-16 shrink-0 flex-nowrap items-center gap-2 overflow-hidden border-t border-neutral-200 px-4 py-3 dark:border-neutral-800'

/**
 * Pied de drawer/dialog canonique : 1 primary + 1 secondary + menu « Plus ▾ ».
 * Une seule rangée 64px, jamais de wrap ; destructif uniquement dans Plus (dernier, rouge, confirm).
 * Le libellé du primary n’est jamais tronqué : le secondary rétrécit d’abord.
 */
function ActionFooter({
  primary,
  secondary,
  more = [],
  narrow = false,
  className,
  moreLabel = 'Plus',
  cancelConfirmLabel = 'Annuler',
}: ActionFooterProps) {
  const [confirmItem, setConfirmItem] = React.useState<ActionFooterItem | null>(null)

  const nonDestructiveMore = more.filter((a) => !a.destructive)
  const destructiveMore = more.filter((a) => a.destructive)
  const hasMore = more.length > 0

  function runItem(item: ActionFooterItem) {
    if (item.disabled) return
    if (item.destructive || item.needsConfirm) {
      setConfirmItem(item)
      return
    }
    item.onSelect()
  }

  return (
    <>
      <div
        data-slot="action-footer"
        data-narrow={narrow || undefined}
        className={cn(FOOTER_SHELL, className)}
      >
        {hasMore ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="secondary"
                className={cn('shrink-0 whitespace-nowrap', narrow && 'px-2.5')}
                aria-label={moreLabel}
              >
                {moreLabel}
                <ChevronDown className="size-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-[220px]">
              {nonDestructiveMore.map((item) => (
                <DropdownMenuItem
                  key={item.id}
                  disabled={item.disabled}
                  onSelect={() => runItem(item)}
                >
                  {item.label}
                </DropdownMenuItem>
              ))}
              {nonDestructiveMore.length > 0 && destructiveMore.length > 0 ? (
                <DropdownMenuSeparator />
              ) : null}
              {destructiveMore.map((item) => (
                <DropdownMenuItem
                  key={item.id}
                  disabled={item.disabled}
                  variant="destructive"
                  onSelect={() => runItem(item)}
                >
                  {item.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        <div className="ms-auto flex min-w-0 flex-nowrap items-center gap-2">
          {secondary ? (
            <Button
              type="button"
              variant="secondary"
              disabled={secondary.disabled}
              onClick={() => runItem(secondary)}
              className={cn(
                'min-w-0 shrink whitespace-nowrap',
                narrow && 'max-w-[9.5rem] px-2.5',
              )}
              title={secondary.label}
            >
              <span className="truncate">{secondary.label}</span>
            </Button>
          ) : null}
          {primary ? (
            <Button
              type="button"
              disabled={primary.disabled}
              onClick={() => runItem(primary)}
              className={cn('shrink-0 whitespace-nowrap', narrow && 'flex-1')}
              title={primary.label}
            >
              <span className="truncate">{primary.label}</span>
            </Button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmItem)}
        onOpenChange={(open) => {
          if (!open) setConfirmItem(null)
        }}
        title={confirmItem?.confirmTitle ?? confirmItem?.label ?? ''}
        description={confirmItem?.confirmDescription}
        confirmLabel={confirmItem?.confirmLabel ?? confirmItem?.label ?? ''}
        cancelLabel={confirmItem?.cancelLabel ?? cancelConfirmLabel}
        destructive={Boolean(confirmItem?.destructive)}
        onConfirm={() => {
          const item = confirmItem
          setConfirmItem(null)
          item?.onSelect()
        }}
      />
    </>
  )
}

/** Répartit une liste d’actions : 1 primary, 1 secondary, le reste en more (destructif en dernier). */
function partitionFooterActions<T extends { primary?: boolean; destructive?: boolean }>(
  actions: T[],
): { primary: T | null; secondary: T | null; more: T[] } {
  const primary = actions.find((a) => a.primary && !a.destructive) ?? null
  const rest = actions.filter((a) => a !== primary)
  const secondary =
    rest.find((a) => !a.destructive && !a.primary) ?? null
  const more = rest.filter((a) => a !== secondary)
  const safe = more.filter((a) => !a.destructive)
  const danger = more.filter((a) => a.destructive)
  return { primary, secondary, more: [...safe, ...danger] }
}

export { ActionFooter, partitionFooterActions, FOOTER_SHELL }
