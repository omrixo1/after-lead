import { CheckCircle2, History, RotateCcw, X } from 'lucide-react'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  academySuccessInteractiveChip,
  academySuccessTint,
} from '@/lib/academy-ui'
import type { CodConfirmationStatus, CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'
import {
  canShowCodConfirmButton,
  dtf,
  optionToneClass,
  parseCodStatusHistory,
  statusLabel,
} from '@/pages/cod-confirmations/lib/cod-labels'
import { cn } from '@/lib/utils'

import type { CodRowActions } from './cod-row-actions'

/** Hauteur / rayon homogènes pour la colonne Confirmer (évite le mélange badge vs bouton). */
const COD_CONFIRM_ROW_H = 'h-8 rounded-md'

/** Statut lecture seule — aspect « info », pas cliquable (pas de bordure type bouton). */
const codConfirmStateInfoClass = cn(
  COD_CONFIRM_ROW_H,
  'flex min-w-0 flex-1 basis-0 cursor-default select-none items-center justify-center gap-1.5 px-2 text-[11px] font-medium',
  academySuccessTint,
)

const codConfirmCancelledInfoClass = cn(
  COD_CONFIRM_ROW_H,
  'flex min-w-0 flex-1 basis-0 cursor-default select-none items-center justify-center gap-1.5 px-2 text-[11px] font-medium',
  'bg-rose-600/[0.09] text-rose-900 ring-1 ring-inset ring-rose-600/18',
  'dark:bg-rose-400/[0.09] dark:text-rose-100 dark:ring-rose-400/22',
)

/** Action principale — interaction claire (bordure, hover, curseur). */
const codConfirmActionBtnClass = cn(
  COD_CONFIRM_ROW_H,
  academySuccessInteractiveChip,
  'disabled:pointer-events-none disabled:opacity-50',
)

const codConfirmIconBtnMutedClass = cn(
  'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border-2 border-border/80 bg-card shadow-sm transition-[background-color,box-shadow,transform]',
  'text-muted-foreground hover:bg-muted hover:text-foreground hover:shadow-md active:translate-y-px',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
  'disabled:pointer-events-none disabled:opacity-50',
  'dark:border-input dark:hover:bg-muted/60',
)

export type CodConfirmColumnProps = {
  order: ShopifyOrder
  status: CodConfirmationStatus
  conf: CodOrderConfirmation | undefined
  hasDialablePhone: boolean
  savingOrderId: number | null
  rowActions: CodRowActions
}

export function CodConfirmColumn({
  order,
  status,
  conf,
  hasDialablePhone,
  savingOrderId,
  rowActions,
}: CodConfirmColumnProps) {
  if (status === 'confirmed') {
    return (
      <div className="flex w-full min-w-0 flex-row items-stretch gap-1 py-0.5">
        <div
          role="status"
          title={
            conf?.confirmedAt
              ? `Confirmé le ${dtf.format(new Date(conf.confirmedAt))}`
              : 'Confirmé'
          }
          className={codConfirmStateInfoClass}
        >
          <CheckCircle2 className="size-3 shrink-0 opacity-95" aria-hidden />
          <span className="min-w-0 truncate">Confirmé</span>
        </div>
      </div>
    )
  }
  if (status === 'returned') {
    return (
      <div className="flex w-full min-w-0 flex-row items-stretch gap-1 py-0.5">
        <div
          role="status"
          title="Retour client enregistré"
          className={cn(
            COD_CONFIRM_ROW_H,
            'flex min-w-0 flex-1 basis-0 cursor-default select-none items-center justify-center gap-1.5 px-2 text-[11px] font-semibold shadow-xs',
            optionToneClass('returned'),
          )}
        >
          <RotateCcw className="size-3 shrink-0 opacity-95" aria-hidden />
          <span className="min-w-0 truncate">{statusLabel('returned')}</span>
        </div>
      </div>
    )
  }
  if (status === 'cancelled') {
    const statusHist = parseCodStatusHistory(conf?.statusHistory)
    const statusHistNewestFirst = [...statusHist].reverse()
    return (
      <div className="flex w-full min-w-0 flex-row items-stretch gap-1 py-0.5">
        <div role="status" title="Confirmation COD annulée" className={codConfirmCancelledInfoClass}>
          <X className="size-3 shrink-0 opacity-95" aria-hidden />
          <span className="min-w-0 truncate">Annulé</span>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={codConfirmIconBtnMutedClass}
              aria-label="Historique des statuts COD"
              title="Voir tous les changements de statut enregistrés"
            >
              <History className="size-4" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            side="bottom"
            className="w-[min(20rem,calc(100vw-1.5rem))] p-3 text-xs"
          >
            <p className="mb-2 font-medium text-foreground">Historique des statuts COD</p>
            {statusHistNewestFirst.length === 0 ? (
              <p className="text-[11px] leading-snug text-muted-foreground">
                Aucune entrée pour l’instant. Les changements de statut à partir de maintenant seront
                listés ici.
              </p>
            ) : (
              <ul className="max-h-[min(260px,44vh)] space-y-2 overflow-y-auto pr-0.5">
                {statusHistNewestFirst.map((e, i) => (
                  <li
                    key={`${e.at}-${e.status}-${i}`}
                    className="border-b border-border/70 pb-2 last:border-0 last:pb-0"
                  >
                    <p className="text-[11px] font-semibold leading-snug text-foreground">
                      {statusLabel(e.status as CodConfirmationStatus)}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                      <span className="font-medium text-foreground/90">{e.byName}</span>
                      <span className="tabular-nums"> · {dtf.format(new Date(e.at))}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </PopoverContent>
        </Popover>
      </div>
    )
  }
  return canShowCodConfirmButton(status) ? (
    <div className="flex w-full min-w-0 justify-center py-0.5">
      <button
        type="button"
        title={
          !hasDialablePhone
            ? 'Aucun numéro sur la commande : ajoutez-le dans Shopify (adresses) ou complétez la fiche avant de confirmer.'
            : status === 'called'
              ? 'Valider avec nom, téléphones et adresse'
              : 'Passer en confirmé : saisir ou compléter les coordonnées (sans avoir à marquer Appelé avant)'
        }
        className={codConfirmActionBtnClass}
        disabled={savingOrderId === order.id || !hasDialablePhone}
        onPointerEnter={() => rowActions.scheduleStockPreviewWarm(order)}
        onFocus={() => rowActions.scheduleStockPreviewWarm(order)}
        onClick={() => rowActions.openConfirmOrderModal(order)}
      >
        <CheckCircle2 className="size-3.5 shrink-0 opacity-95" aria-hidden />
        <span className="truncate">Confirmer</span>
      </button>
    </div>
  ) : (
    <span className="block text-center text-[11px] text-muted-foreground">—</span>
  )
}
