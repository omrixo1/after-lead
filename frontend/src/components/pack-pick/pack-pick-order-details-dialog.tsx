import { Dialog as DialogPrimitive } from 'radix-ui'
import { FileText, Loader2, Package, Warehouse as WarehouseIcon, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  listPackPickPreparationWarehouses,
  setPackPickPreparationWarehouse,
  type PackPickOrder,
  type PackPickPreparationWarehouseOption,
} from '@/lib/pack-pick-api'
import { cn } from '@/lib/utils'

const dtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : dtf.format(d)
}

function orderNumber(row: PackPickOrder) {
  return row.order.sourceOrderNumber || row.order.sourceOrderId || row.order.id
}

function formatMoney(amount: number, currency: string) {
  if (!Number.isFinite(amount)) return '—'
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: currency || 'TND' }).format(amount)
  } catch {
    return `${amount} ${currency}`
  }
}

function fulfillmentTypeLabel(type: PackPickOrder['fulfillmentType']) {
  return type === 'LIVRAISON_INTERNE' ? 'Livraison interne' : 'Livraison externe'
}

function statusLabel(status: PackPickOrder['status']) {
  const labels: Record<PackPickOrder['status'], string> = {
    PENDING_PACK: 'À emballer',
    PACKED: 'Emballé',
    ASSIGNED: 'Assigné',
    OUT_FOR_DELIVERY: 'En livraison',
    DELIVERED: 'Livré',
    READY_FOR_PICKUP: 'Prêt transporteur',
    HANDED_TO_CARRIER: 'Remis transporteur',
    CANCELLED: 'Annulé',
  }
  return labels[status]
}

function addressLines(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object') return []
  const o = raw as Record<string, unknown>
  const lines: string[] = []
  const name = [o.first_name, o.last_name].filter((v) => typeof v === 'string' && v.trim()).join(' ')
  if (name) lines.push(name)
  if (typeof o.name === 'string' && o.name.trim()) lines.push(o.name.trim())
  if (typeof o.address1 === 'string' && o.address1.trim()) lines.push(o.address1.trim())
  if (typeof o.address2 === 'string' && o.address2.trim()) lines.push(o.address2.trim())
  const cityLine = [o.zip, o.city].filter((v) => typeof v === 'string' && v.trim()).join(' ')
  if (cityLine) lines.push(cityLine)
  const region = [o.province, o.country].filter((v) => typeof v === 'string' && v.trim()).join(', ')
  if (region) lines.push(region)
  const phone = typeof o.phone === 'string' ? o.phone.trim() : ''
  if (phone) lines.push(`Tél. ${phone}`)
  return lines
}

type LineItemRow = { title: string; quantity: number; sku: string; price: number | null }

function parseLineItems(raw: unknown): LineItemRow[] {
  if (!Array.isArray(raw)) return []
  return raw.map((item, index) => {
    const o = item as Record<string, unknown>
    const quantity = Number(o.quantity ?? 1)
    const price = Number(o.price ?? o.unit_price ?? NaN)
    return {
      title: String(o.title ?? o.name ?? 'Produit'),
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
      sku: String(o.sku ?? o.variant_id ?? o.id ?? `L${index + 1}`),
      price: Number.isFinite(price) ? price : null,
    }
  })
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,9.5rem)_1fr] gap-x-3 gap-y-0.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-foreground">{children}</dd>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

type PackPickOrderDetailsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: PackPickOrder | null
  onPrint?: (order: PackPickOrder) => void
  onWarehouseUpdated?: (order: PackPickOrder) => void
}

export function PackPickOrderDetailsDialog({
  open,
  onOpenChange,
  order,
  onPrint,
  onWarehouseUpdated,
}: PackPickOrderDetailsDialogProps) {
  const { token } = useAuth()
  const [whOpts, setWhOpts] = useState<PackPickPreparationWarehouseOption[]>([])
  const [whLoading, setWhLoading] = useState(false)
  const [whSaving, setWhSaving] = useState(false)

  const mergedWarehouseOptions = useMemo(() => {
    if (!order?.warehouseId?.trim()) return whOpts
    if (whOpts.some((o) => o.warehouseId === order.warehouseId)) return whOpts
    return [
      {
        warehouseId: order.warehouseId,
        name: (order.warehouseName ?? order.warehouseId).trim(),
        sufficient: true,
      },
      ...whOpts,
    ]
  }, [order?.warehouseId, order?.warehouseName, whOpts])

  useEffect(() => {
    if (!open || !order || !token) {
      setWhOpts([])
      return
    }
    let cancelled = false
    setWhLoading(true)
    void listPackPickPreparationWarehouses(token, order.id)
      .then((res) => {
        if (!cancelled) setWhOpts(Array.isArray(res.options) ? res.options : [])
      })
      .catch(() => {
        if (!cancelled) setWhOpts([])
      })
      .finally(() => {
        if (!cancelled) setWhLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, order?.id, token])

  const handleWarehouseChange = useCallback(
    async (warehouseId: string) => {
      if (!order || !token || !warehouseId.trim()) return
      setWhSaving(true)
      try {
        const updated = await setPackPickPreparationWarehouse(token, order.id, warehouseId.trim())
        onWarehouseUpdated?.(updated)
      } finally {
        setWhSaving(false)
      }
    },
    [order, token, onWarehouseUpdated],
  )

  const number = order ? orderNumber(order) : ''
  const shipLines = order ? addressLines(order.order.shippingAddress) : []
  const lineItems = order ? parseLineItems(order.order.lineItems) : []
  const cod = order?.codConfirmation ?? null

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
            'fixed left-1/2 top-1/2 z-50 flex max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-xl outline-none ring-1 ring-black/[0.04] dark:ring-white/10',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
          )}
        >
          <div className="relative shrink-0 overflow-hidden border-b border-border bg-gradient-to-br from-[#1F2937]/[0.09] via-muted/20 to-card px-6 pb-5 pt-6 dark:from-primary/10 dark:via-muted/15 dark:to-card">
            <div className="relative flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-4">
                <div
                  className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-[#1F2937] shadow-md ring-1 ring-[#1F2937]/15 dark:bg-card dark:text-primary dark:ring-primary/20"
                  aria-hidden
                >
                  <Package className="size-6" />
                </div>
                <div className="min-w-0 space-y-2 pt-0.5">
                  <DialogPrimitive.Title className="text-xl font-semibold leading-tight tracking-tight text-foreground">
                    Détails commande
                  </DialogPrimitive.Title>
                  {order ? (
                    <>
                      <p className="font-mono text-sm font-semibold text-[#1F2937] dark:text-primary">#{number}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="text-[11px] font-medium">
                          {statusLabel(order.status)}
                        </Badge>
                        <Badge
                          variant="secondary"
                          className="border-0 bg-white/90 px-2 py-0.5 text-[11px] font-medium shadow-sm dark:bg-muted"
                        >
                          {fulfillmentTypeLabel(order.fulfillmentType)}
                        </Badge>
                        <span className="text-sm font-semibold tabular-nums">
                          {formatMoney(order.order.totalPrice, order.order.currency)}
                        </span>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
              <DialogPrimitive.Close asChild>
                <Button type="button" variant="ghost" size="icon-sm" className="-mr-1 shrink-0 rounded-xl" aria-label="Fermer">
                  <X className="size-4" aria-hidden />
                </Button>
              </DialogPrimitive.Close>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#FAFAFA]/40 px-6 py-5 dark:bg-background/40">
            {order ? (
            <div className="space-y-5 rounded-xl border border-border/70 bg-card p-4 shadow-sm dark:border-border">
              <Section title="Client">
                <dl className="space-y-2">
                  <DetailRow label="Nom">{order.order.customerName?.trim() || '—'}</DetailRow>
                  <DetailRow label="Téléphone">{order.order.customerPhone?.trim() || '—'}</DetailRow>
                  {order.order.shopDomain ? (
                    <DetailRow label="Boutique">{order.order.shopDomain}</DetailRow>
                  ) : null}
                  {order.order.channelName ? <DetailRow label="Canal">{order.order.channelName}</DetailRow> : null}
                </dl>
              </Section>

              <Section title="Adresse de livraison">
                {shipLines.length > 0 ? (
                  <address className="not-italic text-sm leading-relaxed text-foreground">
                    {shipLines.map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                  </address>
                ) : (
                  <p className="text-sm text-muted-foreground">—</p>
                )}
              </Section>

              <Section title="Articles">
                {lineItems.length > 0 ? (
                  <div className="overflow-x-auto rounded-md border border-border">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border bg-muted/40 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          <th className="px-2 py-1.5">Qté</th>
                          <th className="px-2 py-1.5">Réf.</th>
                          <th className="px-2 py-1.5">Produit</th>
                          <th className="px-2 py-1.5 text-right">Prix</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lineItems.map((li, i) => (
                          <tr key={`${li.sku}-${i}`} className="border-b border-border/60 last:border-0">
                            <td className="px-2 py-1.5 tabular-nums text-muted-foreground">{li.quantity}×</td>
                            <td className="px-2 py-1.5 font-mono text-[11px]">{li.sku}</td>
                            <td className="px-2 py-1.5">{li.title}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {li.price != null ? li.price.toFixed(3) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Aucune ligne.</p>
                )}
              </Section>

              {order.fulfillmentType !== 'FULFILLMENT_CENTER' &&
              ['PENDING_PACK', 'PACKED', 'ASSIGNED', 'OUT_FOR_DELIVERY'].includes(order.status) ? (
                <Section title="Préparation entrepôt">
                  <div className="flex items-start gap-2 text-muted-foreground">
                    <WarehouseIcon className="mt-0.5 size-4 shrink-0 text-foreground/70" aria-hidden />
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="text-xs leading-snug text-muted-foreground">
                        Choisissez l&apos;entrepôt opérationnel pour cette commande (aligne{' '}
                        <span className="font-medium text-foreground">UniversalOrder</span> et{' '}
                        <span className="font-medium text-foreground">Pack&nbsp;&amp;&nbsp;Pick</span>). Les entrepôts sans
                        aucune quantité sur les lignes commandées sont masqués ; un libellé « stock partiel » signifie que
                        cet entrepôt seul ne couvre pas toutes les lignes.
                      </p>
                      {whLoading ? (
                        <p className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin" aria-hidden />
                          Chargement des entrepôts…
                        </p>
                      ) : mergedWarehouseOptions.length === 0 ? (
                        <p className="text-xs text-amber-900 dark:text-amber-100">
                          Aucun entrepôt avec du stock détecté pour les lignes de cette commande (vérifiez les liaisons
                          canal → inventaire).
                        </p>
                      ) : (
                        <label className="block space-y-1.5">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Préparer depuis
                          </span>
                          <select
                            className={cn(
                              'h-9 w-full max-w-md rounded-md border border-input bg-background px-2 text-sm shadow-xs outline-none',
                              'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35',
                              'disabled:cursor-not-allowed disabled:opacity-60 dark:bg-input/30',
                            )}
                            disabled={whSaving}
                            value={order.warehouseId ?? ''}
                            onChange={(e) => void handleWarehouseChange(e.target.value)}
                          >
                            <option value="">— Choisir —</option>
                            {mergedWarehouseOptions.map((o) => (
                              <option key={o.warehouseId} value={o.warehouseId}>
                                {o.name}
                                {!o.sufficient ? ' — stock partiel' : ''}
                              </option>
                            ))}
                          </select>
                          {whSaving ? (
                            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                              <Loader2 className="size-3 animate-spin" aria-hidden />
                              Enregistrement…
                            </span>
                          ) : null}
                        </label>
                      )}
                    </div>
                  </div>
                </Section>
              ) : null}

              <Section title="Pack & Pick">
                <dl className="space-y-2">
                  <DetailRow label="Statut file">{statusLabel(order.status)}</DetailRow>
                  <DetailRow label="Créée le">{formatDate(order.createdAt)}</DetailRow>
                  <DetailRow label="Mise à jour">{formatDate(order.updatedAt)}</DetailRow>
                  {order.packedAt ? <DetailRow label="Emballée">{formatDate(order.packedAt)}</DetailRow> : null}
                  {order.packedByName ? <DetailRow label="Emballé par">{order.packedByName}</DetailRow> : null}
                  {order.assignedDriverName ? <DetailRow label="Livreur">{order.assignedDriverName}</DetailRow> : null}
                  {order.assignedAt ? <DetailRow label="Assignée">{formatDate(order.assignedAt)}</DetailRow> : null}
                  {order.pickedUpAt ? <DetailRow label="Sortie">{formatDate(order.pickedUpAt)}</DetailRow> : null}
                  {order.carrierName ? <DetailRow label="Transporteur">{order.carrierName}</DetailRow> : null}
                  {order.trackingNumber ? <DetailRow label="Tracking">{order.trackingNumber}</DetailRow> : null}
                  {order.handedToCarrierAt ? <DetailRow label="Remise transporteur">{formatDate(order.handedToCarrierAt)}</DetailRow> : null}
                  {order.deliveredAt ? <DetailRow label="Livrée">{formatDate(order.deliveredAt)}</DetailRow> : null}
                  {order.packingNotes ? <DetailRow label="Notes emballage">{order.packingNotes}</DetailRow> : null}
                  {order.deliveryNotes ? <DetailRow label="Notes livraison">{order.deliveryNotes}</DetailRow> : null}
                </dl>
              </Section>

              {cod ? (
                <Section title="Confirmation COD">
                  <dl className="space-y-2">
                    <DetailRow label="Statut COD">{cod.status}</DetailRow>
                    {cod.deliveryType ? <DetailRow label="Type livraison">{cod.deliveryType}</DetailRow> : null}
                    {cod.internalDeliveryStatus ? (
                      <DetailRow label="Statut livraison">{cod.internalDeliveryStatus}</DetailRow>
                    ) : null}
                    {cod.confirmedAt ? <DetailRow label="Confirmée">{formatDate(cod.confirmedAt)}</DetailRow> : null}
                    {cod.callAttempts > 0 ? <DetailRow label="Tentatives">{cod.callAttempts}</DetailRow> : null}
                    {cod.notes ? <DetailRow label="Notes">{cod.notes}</DetailRow> : null}
                  </dl>
                </Section>
              ) : null}
            </div>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/20 px-6 py-4 dark:bg-muted/10">
            {onPrint && order ? (
              <Button type="button" variant="outline" size="sm" onClick={() => onPrint(order)}>
                <FileText className="size-4" aria-hidden />
                Bon de commande
              </Button>
            ) : null}
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="default" size="sm">
                Fermer
              </Button>
            </DialogPrimitive.Close>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
