import { CheckCircle2 } from 'lucide-react'

import type { CodAppSettings } from '@/lib/app-settings-api'
import type { CodConfirmationStatus, CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'
import { dtf, optionToneClass, statusLabel } from '@/pages/cod-confirmations/lib/cod-labels'
import { cn } from '@/lib/utils'

import { CodStatusMarkMenu } from './CodStatusMarkMenu'
import type { CodRowActions } from './cod-row-actions'

export type CodCallColumnProps = {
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

export function CodCallColumn({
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
}: CodCallColumnProps) {
  return (
    <div className="min-w-0">
      <div className="min-w-0 flex-1 rounded-lg border border-[#E8EAEF] bg-[#FAFBFC] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-white/10 dark:bg-zinc-900/40 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        {status === 'cancelled' ? (
          <div
            role="status"
            title="COD annulé — le statut d’appel n’est plus modifiable ici"
            className={cn(
              'flex h-8 w-full min-w-0 cursor-default select-none items-center px-2 text-[11px] font-semibold shadow-xs',
              optionToneClass('cancelled'),
            )}
          >
            <span className="min-w-0 truncate text-left">{statusLabel('cancelled')}</span>
          </div>
        ) : status === 'returned' || status === 'shipped' ? (
          <div
            role="status"
            title={
              status === 'returned'
                ? 'Retour enregistré — appel / Marquer figés'
                : 'Expédition enregistrée — appel / Marquer figés'
            }
            className={cn(
              'flex h-8 w-full min-w-0 cursor-default select-none items-center px-2 text-[11px] font-semibold shadow-xs',
              optionToneClass(status),
            )}
          >
            <span className="min-w-0 truncate text-left">{statusLabel(status)}</span>
          </div>
        ) : status === 'confirmed' ? (
          <div
            role="status"
            title={
              conf?.confirmedAt
                ? `Confirmé le ${dtf.format(new Date(conf.confirmedAt))} — appel/Marquer figés`
                : 'Confirmé — appel / Marquer figés'
            }
            className={cn(
              'flex h-8 w-full min-w-0 cursor-default select-none items-center gap-1.5 px-2 text-[11px] font-semibold shadow-xs',
              optionToneClass('confirmed'),
            )}
          >
            <CheckCircle2 className="size-3 shrink-0 opacity-95" aria-hidden />
            <span className="min-w-0 truncate text-left">{statusLabel('confirmed')}</span>
          </div>
        ) : (
          <CodStatusMarkMenu
            order={order}
            status={status}
            conf={conf}
            radioGroupValue={radioGroupValue}
            hasDialablePhone={hasDialablePhone}
            markStatusMenuOrderId={markStatusMenuOrderId}
            onMarkStatusMenuOrderIdChange={onMarkStatusMenuOrderIdChange}
            savingOrderId={savingOrderId}
            enabledMarkOptions={enabledMarkOptions}
            enabledDisqualReasonOptions={enabledDisqualReasonOptions}
            codSettings={codSettings}
            onError={onError}
            rowActions={rowActions}
          />
        )}
      </div>
    </div>
  )
}
