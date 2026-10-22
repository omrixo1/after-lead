import { ChevronDown } from 'lucide-react'

import { statusTone, type StatusTone } from '@/components/data-table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import type { OrderAction } from '@/pages/orders/order-actions'

type Props = {
  label: string
  tone: StatusTone
  icon?: 'check'
  actions: OrderAction[]
  onAction: (action: OrderAction) => void
  disabled?: boolean
  title?: string
  color?: string | null
  moves?: Array<{ id: string; label: string }>
  onMove?: (stageId: string) => void
}

/** Pastille statut FR — dropdown = verbs du registre, ou lecture seule. */
export function OrderStatusPill({
  label,
  tone,
  icon,
  actions,
  onAction,
  disabled,
  title,
  color,
  moves,
  onMove,
}: Props) {
  const stageActions = actions.filter(
    (a) => a.id !== 'view' && a.id !== 'call' && a.id !== 'whatsapp' && a.id !== 'identify',
  )
  const moveItems = moves ?? []
  const readonly = (stageActions.length === 0 && moveItems.length === 0) || disabled

  const pill = (
    <span
      title={title}
      className={cn(
        'inline-flex h-[22px] max-w-full items-center gap-1 rounded-[6px] px-2 text-[12px] leading-none font-medium transition-colors duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)]',
        !color && statusTone[tone],
        !readonly && 'cursor-pointer',
      )}
      style={color ? { background: `${color}22`, color } : undefined}
    >
      {icon === 'check' ? (
        <span className="text-[10px]" aria-hidden>
          ✓
        </span>
      ) : null}
      <span className="truncate">{label}</span>
      {!readonly ? <ChevronDown className="size-3 shrink-0 opacity-70" /> : null}
    </span>
  )

  if (readonly) return pill

  const normal = stageActions.filter((a) => !a.destructive)
  const destructive = stageActions.filter((a) => a.destructive)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="inline-flex border-0 bg-transparent p-0">
          {pill}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[200px]">
        {normal.map((a) => (
          <DropdownMenuItem key={a.id} onSelect={() => onAction(a)}>
            {a.label}
          </DropdownMenuItem>
        ))}
        {destructive.length > 0 ? <DropdownMenuSeparator /> : null}
        {destructive.map((a) => (
          <DropdownMenuItem
            key={a.id}
            variant="destructive"
            onSelect={() => onAction(a)}
          >
            {a.label}
          </DropdownMenuItem>
        ))}
        {moveItems.length > 0 ? <DropdownMenuSeparator /> : null}
        {moveItems.length > 0 ? (
          <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-neutral-500">Déplacer vers…</div>
        ) : null}
        {moveItems.map((move) => (
          <DropdownMenuItem key={move.id} onSelect={() => onMove?.(move.id)}>
            {move.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
