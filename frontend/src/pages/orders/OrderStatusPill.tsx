import { ChevronDown } from 'lucide-react'

import { type StatusTone } from '@/components/data-table'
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

/** Soft status pill: tinted bg 10%, border 25%, colored dot, chevron on hover. */
const softTone: Record<StatusTone, { wrap: string; dot: string }> = {
  amber: {
    wrap: 'border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300',
    dot: 'bg-amber-700 dark:bg-amber-400',
  },
  blue: {
    wrap: 'border-blue-500/25 bg-blue-500/10 text-blue-800 dark:text-blue-300',
    dot: 'bg-blue-700 dark:bg-blue-400',
  },
  violet: {
    wrap: 'border-violet-500/25 bg-violet-500/10 text-violet-800 dark:text-violet-300',
    dot: 'bg-violet-700 dark:bg-violet-400',
  },
  indigo: {
    wrap: 'border-indigo-500/25 bg-indigo-500/10 text-indigo-800 dark:text-indigo-300',
    dot: 'bg-indigo-700 dark:bg-indigo-400',
  },
  sky: {
    wrap: 'border-sky-500/25 bg-sky-500/10 text-sky-800 dark:text-sky-300',
    dot: 'bg-sky-700 dark:bg-sky-400',
  },
  cyan: {
    wrap: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300',
    dot: 'bg-cyan-700 dark:bg-cyan-400',
  },
  green: {
    wrap: 'border-green-500/25 bg-green-500/10 text-green-800 dark:text-green-300',
    dot: 'bg-green-700 dark:bg-green-400',
  },
  emerald: {
    wrap: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-300',
    dot: 'bg-emerald-800 dark:bg-emerald-400',
  },
  red: {
    wrap: 'border-red-500/25 bg-red-500/10 text-red-800 dark:text-red-300',
    dot: 'bg-red-700 dark:bg-red-400',
  },
  orange: {
    wrap: 'border-orange-500/25 bg-orange-500/10 text-orange-800 dark:text-orange-300',
    dot: 'bg-orange-700 dark:bg-orange-400',
  },
  rose: {
    wrap: 'border-rose-500/25 bg-rose-500/10 text-rose-800 dark:text-rose-300',
    dot: 'bg-rose-700 dark:bg-rose-400',
  },
  slate: {
    wrap: 'border-slate-500/25 bg-slate-500/10 text-slate-700 dark:text-slate-300',
    dot: 'bg-slate-600 dark:bg-slate-400',
  },
  stone: {
    wrap: 'border-stone-500/25 bg-stone-500/10 text-stone-700 dark:text-stone-300',
    dot: 'bg-stone-600 dark:bg-stone-400',
  },
  teal: {
    wrap: 'border-teal-500/25 bg-teal-500/10 text-teal-800 dark:text-teal-300',
    dot: 'bg-teal-700 dark:bg-teal-400',
  },
}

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
  const soft = softTone[tone]

  const pill = (
    <span
      title={title}
      className={cn(
        'group/pill inline-flex h-6 max-w-full items-center gap-1.5 rounded-full border px-2.5 text-[12px] leading-none font-medium transition-colors duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)]',
        !color && soft.wrap,
        !readonly && 'cursor-pointer',
      )}
      style={
        color
          ? {
              background: `${color}1a`,
              borderColor: `${color}40`,
              color,
            }
          : undefined
      }
    >
      {icon === 'check' ? (
        <span className="text-[10px]" aria-hidden>
          ✓
        </span>
      ) : (
        <span
          className={cn('size-1.5 shrink-0 rounded-full', !color && soft.dot)}
          style={color ? { background: color } : undefined}
          aria-hidden
        />
      )}
      <span className="truncate">{label}</span>
      {!readonly ? (
        <ChevronDown className="size-3 shrink-0 opacity-0 transition-opacity duration-[120ms] group-hover/pill:opacity-70" />
      ) : null}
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
