import { StatusPill } from '@afterlead/ui'

import { type StatusTone } from '@/components/data-table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { OrderAction } from '@/pages/orders/order-actions'
import { useI18n } from '@/lib/i18n'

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

/** Pastille statut — délègue à StatusPill soft partagé. */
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
  const { t } = useI18n()
  const stageActions = actions.filter(
    (a) => a.id !== 'view' && a.id !== 'call' && a.id !== 'whatsapp' && a.id !== 'identify',
  )
  const moveItems = moves ?? []
  const readonly = (stageActions.length === 0 && moveItems.length === 0) || disabled

  const pill = (
    <StatusPill
      label={label}
      tone={tone}
      color={color}
      icon={icon}
      interactive={!readonly}
      title={title}
    />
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
          <DropdownMenuItem key={a.id} variant="destructive" onSelect={() => onAction(a)}>
            {a.label}
          </DropdownMenuItem>
        ))}
        {moveItems.length > 0 ? <DropdownMenuSeparator /> : null}
        {moveItems.length > 0 ? (
          <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-neutral-500">
            {t('ordersUi.moveTo')}
          </div>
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
