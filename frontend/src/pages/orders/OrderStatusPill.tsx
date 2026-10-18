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
}

/** Pastille statut FR — dropdown = verbs du registre, ou lecture seule. */
export function OrderStatusPill({
  label,
  tone,
  icon,
  actions,
  onAction,
  disabled,
}: Props) {
  const stageActions = actions.filter(
    (a) => a.id !== 'view' && a.id !== 'call' && a.id !== 'whatsapp' && a.id !== 'identify',
  )
  const readonly = stageActions.length === 0 || disabled

  const pill = (
    <span
      className={cn(
        'inline-flex h-[22px] max-w-full items-center gap-1 rounded-[6px] px-2 text-[12px] leading-none font-medium',
        statusTone[tone],
        !readonly && 'cursor-pointer',
      )}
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
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
