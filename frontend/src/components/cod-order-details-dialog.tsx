import { Dialog as DialogPrimitive } from 'radix-ui'
import { AlertTriangle, FileDown, Info, Loader2, Printer, X } from 'lucide-react'
import { useCallback, useState, type ReactNode } from 'react'

import { CodOrderDetailsSections } from '@/components/cod-order-details-sections'
import { formatOrderPreparationWarehouse } from '@/lib/order-preparation-warehouse-label'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import {
  downloadOrderDetailsPdf,
  printOrderDetailsWindow,
} from '@/lib/cod-order-details-export'
import { COD_FLAGGED_CLIENT_TEXT_CLASS } from '@/lib/cod-blacklist-ui'
import { customerLabel, orderDialablePhone, type CodOrderConfirmation, type ShopifyOrder } from '@/lib/shopify-api'
import { cn } from '@/lib/utils'

function shopifyFinancialLabel(raw: string | null | undefined): string {
  if (!raw) return '—'
  const s = raw.toLowerCase()
  const map: Record<string, string> = {
    pending: 'En attente',
    authorized: 'Autorisé',
    paid: 'Payé',
    partially_paid: 'Partiellement payé',
    refunded: 'Remboursé',
    voided: 'Annulé',
    unpaid: 'Non payé',
    partially_refunded: 'Partiellement remboursé',
  }
  return map[s] ?? raw
}

function shopifyFulfillmentLabel(raw: string | null | undefined): string {
  if (!raw) return '—'
  const s = raw.toLowerCase()
  const map: Record<string, string> = {
    fulfilled: 'Expédiée',
    partial: 'Partielle',
    restocked: 'Restockée',
    unfulfilled: 'Non expédiée',
    on_hold: 'En attente',
    scheduled: 'Planifiée',
    open: 'Ouverte',
  }
  return map[s] ?? raw
}

function formatOrderTotal(order: ShopifyOrder): string {
  const n = Number.parseFloat(order.total_price)
  if (Number.isNaN(n)) return `${order.total_price} ${order.currency}`
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: order.currency || 'TND',
    }).format(n)
  } catch {
    return `${order.total_price} ${order.currency}`
  }
}

type CodOrderDetailsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: ShopifyOrder | null
  conf: CodOrderConfirmation | undefined
  fulfillmentSettings?: FulfillmentAppSettings | null
  /** Boutons à gauche du pied de modale (ex. Supprimer commande manuelle). */
  footerStart?: ReactNode
  blacklistBusy?: boolean
  onToggleBlacklist?: (order: ShopifyOrder, phone: string, next: boolean) => void
}

export function CodOrderDetailsDialog({
  open,
  onOpenChange,
  order,
  conf,
  fulfillmentSettings = null,
  footerStart,
  blacklistBusy = false,
  onToggleBlacklist,
}: CodOrderDetailsDialogProps) {
  const [pdfBusy, setPdfBusy] = useState(false)

  const onPrint = useCallback(() => {
    if (!order) return
    printOrderDetailsWindow(order, conf, fulfillmentSettings)
  }, [order, conf, fulfillmentSettings])

  const onPdf = useCallback(async () => {
    if (!order || pdfBusy) return
    setPdfBusy(true)
    try {
      await downloadOrderDetailsPdf(order, conf, fulfillmentSettings)
    } finally {
      setPdfBusy(false)
    }
  }, [order, conf, fulfillmentSettings, pdfBusy])

  const blacklistPhone = order ? orderDialablePhone(order, conf) : ''
  const isBlacklisted = Boolean(order?.blacklisted_customer)

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          )}
        />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 flex max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-xl outline-none ring-1 ring-black/[0.04] dark:ring-white/10',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
          )}
        >
          <div className="relative shrink-0 overflow-hidden border-b border-border bg-gradient-to-br from-[#1F2937]/[0.09] via-muted/20 to-card px-6 pb-5 pt-6 dark:from-primary/10 dark:via-muted/15 dark:to-card">
            <div className="pointer-events-none absolute -right-16 -top-16 size-40 rounded-full bg-[#1F2937]/10 blur-2xl dark:bg-primary/15" aria-hidden />
            <div className="relative flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-4">
                <div
                  className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-[#1F2937] shadow-md ring-1 ring-[#1F2937]/15 dark:bg-card dark:text-primary dark:ring-primary/20"
                  aria-hidden
                >
                  <Info className="size-6" />
                </div>
                <div className="min-w-0 space-y-2 pt-0.5">
                  <DialogPrimitive.Title className="text-xl font-semibold leading-tight tracking-tight text-foreground">
                    Détails de la commande
                  </DialogPrimitive.Title>
                  {order ? (
                    <>
                      <p className="font-mono text-sm font-semibold text-[#1F2937] dark:text-primary">
                        {order.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="secondary"
                          className="border-0 bg-white/90 px-2 py-0.5 text-[11px] font-medium shadow-sm dark:bg-muted"
                        >
                          {shopifyFinancialLabel(order.financial_status)}
                        </Badge>
                        <Badge
                          variant="secondary"
                          className="border-0 bg-white/90 px-2 py-0.5 text-[11px] font-medium shadow-sm dark:bg-muted"
                        >
                          {shopifyFulfillmentLabel(order.fulfillment_status)}
                        </Badge>
                        {order.warehouseId?.trim() || order.warehouseName?.trim() ? (
                          <Badge
                            variant="secondary"
                            className="border-0 bg-white/90 px-2 py-0.5 text-[11px] font-medium shadow-sm dark:bg-muted"
                            title="Entrepôt de préparation"
                          >
                            {formatOrderPreparationWarehouse(order)}
                          </Badge>
                        ) : null}
                        <span className="text-sm font-semibold tabular-nums text-foreground">
                          {formatOrderTotal(order)}
                        </span>
                      </div>
                      {isBlacklisted ? (
                        <p
                          className={cn(
                            'flex flex-wrap items-center gap-1.5 text-sm font-medium leading-snug',
                            COD_FLAGGED_CLIENT_TEXT_CLASS,
                          )}
                          role="status"
                        >
                          <span className="shrink-0" aria-hidden>
                            ⛔
                          </span>
                          <span>
                            Client blacklisté
                            <span className="font-normal opacity-90">
                              {' '}
                              — {customerLabel(order)}
                              {blacklistPhone ? (
                                <span className="font-mono tabular-nums"> · {blacklistPhone}</span>
                              ) : null}
                            </span>
                          </span>
                        </p>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </div>
              <DialogPrimitive.Close asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="-mr-1 shrink-0 rounded-xl"
                  aria-label="Fermer"
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </DialogPrimitive.Close>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#FAFAFA]/40 px-6 py-5 dark:bg-background/40">
            {order ? (
              <div className="rounded-xl border border-border/70 bg-card p-4 shadow-sm dark:border-border dark:bg-card">
                <CodOrderDetailsSections
                  order={order}
                  conf={conf}
                  fulfillmentSettings={fulfillmentSettings}
                />
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-6 py-4 dark:bg-muted/10">
            <div className="flex min-w-0 flex-wrap items-center gap-2">{footerStart ?? <span />}</div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {order && blacklistPhone && onToggleBlacklist ? (
                <Button
                  type="button"
                  variant={isBlacklisted ? 'secondary' : 'outline'}
                  size="sm"
                  className={cn(
                    isBlacklisted
                      ? 'bg-red-100 text-red-800 hover:bg-red-200 dark:bg-red-950/40 dark:text-red-100'
                      : 'border-red-200 bg-white text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/30',
                  )}
                  disabled={blacklistBusy}
                  title={`${isBlacklisted ? 'Retirer le red flag' : 'Marquer en red flag'} pour le numéro ${blacklistPhone}`}
                  aria-label={
                    isBlacklisted
                      ? `Retirer le red flag pour le téléphone ${blacklistPhone}`
                      : `Marquer le téléphone ${blacklistPhone} en red flag`
                  }
                  onClick={() => onToggleBlacklist(order, blacklistPhone, !isBlacklisted)}
                >
                  {blacklistBusy ? (
                    <Loader2 className="mr-1.5 size-4 shrink-0 animate-spin" aria-hidden />
                  ) : (
                    <AlertTriangle className="mr-1.5 size-4 shrink-0" aria-hidden />
                  )}
                  {isBlacklisted ? 'Retirer red flag' : 'Red flag client'}
                  <span className="sr-only"> ({blacklistPhone})</span>
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-[#E5E7EB] bg-white shadow-xs dark:border-border dark:bg-card"
                disabled={!order}
                onClick={onPrint}
              >
                <Printer className="mr-1.5 size-4 shrink-0" aria-hidden />
                Imprimer
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-[#E5E7EB] bg-white shadow-xs dark:border-border dark:bg-card"
                disabled={!order || pdfBusy}
                onClick={() => void onPdf()}
              >
                {pdfBusy ? (
                  <Loader2 className="mr-1.5 size-4 shrink-0 animate-spin" aria-hidden />
                ) : (
                  <FileDown className="mr-1.5 size-4 shrink-0" aria-hidden />
                )}
                Télécharger PDF
              </Button>
              <DialogPrimitive.Close asChild>
                <Button type="button" variant="secondary">
                  Fermer
                </Button>
              </DialogPrimitive.Close>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
