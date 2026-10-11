import { CalendarClock, ChevronDown } from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { CodAppSettings } from '@/lib/app-settings-api'
import type { CodConfirmationStatus, CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'
import {
  dtf,
  optionItemToneClass,
  optionToneClass,
  statusLabel,
} from '@/pages/cod-confirmations/lib/cod-labels'
import { cn } from '@/lib/utils'

import type { CodRowActions } from './cod-row-actions'

export type CodStatusMarkMenuProps = {
  order: ShopifyOrder
  status: CodConfirmationStatus
  conf: CodOrderConfirmation | undefined
  radioGroupValue: CodConfirmationStatus | undefined
  hasDialablePhone: boolean
  markStatusMenuOrderId: number | null
  onMarkStatusMenuOrderIdChange: (orderId: number | null) => void
  savingOrderId: number | null
  enabledMarkOptions: { value: CodConfirmationStatus; label: string }[]
  enabledDisqualReasonOptions: { slug: string; label: string }[]
  codSettings: CodAppSettings | null
  onError: (message: string) => void
  rowActions: CodRowActions
}

export function CodStatusMarkMenu({
  order,
  status,
  conf,
  radioGroupValue,
  hasDialablePhone,
  markStatusMenuOrderId,
  onMarkStatusMenuOrderIdChange,
  savingOrderId,
  enabledMarkOptions,
  enabledDisqualReasonOptions,
  codSettings,
  onError,
  rowActions,
}: CodStatusMarkMenuProps) {
  return (
    <DropdownMenu
      open={markStatusMenuOrderId === order.id}
      onOpenChange={(open) => onMarkStatusMenuOrderIdChange(open ? order.id : null)}
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex w-full min-w-0 items-center justify-between gap-1.5 rounded-md border px-2 font-semibold shadow-xs transition-colors',
            status === 'callback_scheduled' && conf?.scheduledCallAt
              ? 'min-h-[2.75rem] py-1 text-[11px]'
              : 'h-8 text-[11px]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35',
            optionToneClass(status),
          )}
          disabled={savingOrderId === order.id}
        >
          <span className="min-w-0 truncate text-left">
            {status === 'pending' ? (
              'Marquer…'
            ) : status === 'callback_scheduled' ? (
              <span className="flex min-w-0 flex-col gap-0 leading-tight">
                <span className="truncate">{statusLabel(status)}</span>
                {conf?.scheduledCallAt ? (
                  <span className="truncate text-[10px] font-normal opacity-90 tabular-nums">
                    {dtf.format(new Date(conf.scheduledCallAt))}
                  </span>
                ) : null}
              </span>
            ) : (
              statusLabel(status)
            )}
          </span>
          <ChevronDown className="size-3 shrink-0 opacity-60 dark:opacity-80" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="min-w-[184px] rounded-xl border border-slate-200/80 bg-white/90 p-1 text-xs text-popover-foreground shadow-xl backdrop-blur-sm data-[state=open]:slide-in-from-top-1 dark:border-border dark:bg-popover dark:shadow-2xl"
      >
        <DropdownMenuRadioGroup
          value={radioGroupValue}
          onValueChange={(value) => {
            onMarkStatusMenuOrderIdChange(null)
            if (value === 'called' && !hasDialablePhone) {
              onError(
                'Aucun numéro de téléphone sur la commande : complétez-le dans Shopify (livraison / facturation) ou via Détails avant de marquer Appelé.',
              )
              return
            }
            if (value === 'callback_scheduled') {
              rowActions.openScheduleCallbackModal(order)
              return
            }
            if (value === 'disqualified') {
              if (enabledDisqualReasonOptions.length === 0) {
                onError('Aucun motif d’annulation activé (paramètres super-admin).')
                return
              }
              rowActions.openDisqualifyModal(order)
              return
            }
            if (value === 'called') {
              const maxA = codSettings?.codMaxCallAttempts ?? 0
              const att = conf?.callAttempts ?? 0
              const curStatus = conf?.status ?? 'pending'
              if (maxA > 0 && att + 1 >= maxA && curStatus !== 'confirmed') {
                if (enabledDisqualReasonOptions.length === 0) {
                  onError('Aucun motif d’annulation activé (paramètres super-admin).')
                  return
                }
                void rowActions.applyCallCapDisqualify(order)
                return
              }
            }
            void rowActions.updateStatus(order, value as CodConfirmationStatus)
          }}
        >
          {enabledMarkOptions.map((opt) => (
            <DropdownMenuRadioItem
              key={opt.value}
              value={opt.value}
              disabled={opt.value === 'called' && !hasDialablePhone}
              title={
                opt.value === 'called' && !hasDialablePhone
                  ? 'Ajoutez un numéro (Shopify ou fiche commande) pour marquer Appelé.'
                  : undefined
              }
              className={cn(
                'mb-0.5 rounded-md border px-1.5 py-1 text-[11px] font-medium transition-all duration-200 ease-out hover:-translate-y-px hover:shadow-sm focus:-translate-y-px focus:shadow-sm last:mb-0',
                optionItemToneClass(opt.value),
              )}
            >
              {opt.value === 'callback_scheduled' ? (
                <span className="flex items-center gap-1.5">
                  <CalendarClock className="size-3.5 shrink-0 opacity-85" aria-hidden />
                  {opt.label}
                </span>
              ) : (
                opt.label
              )}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
