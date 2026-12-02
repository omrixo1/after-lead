import { useState } from 'react'
import type { ComputedOffer } from '@afterlead/shared'
import { toast } from '@afterlead/ui'

import { AddressFields, addressLabelCls } from '@/components/address/AddressFields'
import { addressIssues, EMPTY_ADDRESS, zipInvalid, zoneEditInvalid, type AddressValue } from '@/components/address/address-model'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useManualFeeDefaultQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import { lineDiscountAmount } from '@/lib/money'
import { createManualOrder } from '@/lib/orders-api'
import type { ChannelOptions } from '@/lib/sales-channels-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useQueryScope } from '@/lib/use-query-scope'
import type { AddProductPick } from '@/pages/orders/AddProductPopover'
import { OrderLinesEditor, type EditorLine } from '@/pages/orders/OrderLinesEditor'

const UNDO_MS = 6000

function priced(line: EditorLine, units: number, discountPct: number): EditorLine {
  return {
    ...line,
    quantity: units,
    discountPct,
    lineTotal: units * line.unitPrice,
    discountAmount: lineDiscountAmount({ quantity: units, unitPrice: line.unitPrice }, discountPct),
  }
}

/** « Créer une commande »: same blocks as the confirmation card (client, address, cart, delivery note). */
export function CreateOrderDialog({
  open,
  onOpenChange,
  token,
  channelOptions,
  defaultStoreId,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  token: string | null
  channelOptions: ChannelOptions
  defaultStoreId: string | undefined
  onCreated: () => void
}) {
  const { t } = useI18n()
  const scope = useQueryScope()
  const [storeId, setStoreId] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [phone2, setPhone2] = useState('')
  const [address, setAddress] = useState<AddressValue>(EMPTY_ADDRESS)
  const [lines, setLines] = useState<EditorLine[]>([])
  const [fee, setFee] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [tried, setTried] = useState(false)
  const [creating, setCreating] = useState(false)

  // Prefilled from the store fee / the livreur tariff of the zone / the workspace default (a typed fee wins).
  const feeQ = useManualFeeDefaultQuery(token, scope, {
    boutiqueId: storeId || defaultStoreId,
    governorate: address.shippingGov || null,
    delegation: address.shippingCity || null,
  })
  const shownFee = fee ?? Number(feeQ.data?.fee ?? 0)
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0)
  const discount = lines.reduce((s, l) => s + (l.discountAmount ?? 0), 0)
  const total = Math.round((subtotal - discount + shownFee) * 1000) / 1000
  const missingName = !name.trim()
  const missingPhone = !phone.trim()
  const missingLines = lines.length === 0

  function reset() {
    setStoreId('')
    setName('')
    setPhone('')
    setPhone2('')
    setAddress(EMPTY_ADDRESS)
    setLines([])
    setFee(null)
    setNote('')
    setTried(false)
  }

  function add(pick: AddProductPick) {
    const base: EditorLine = {
      title: pick.title,
      variantTitle: pick.variantTitle,
      quantity: pick.units,
      unitPrice: pick.unitPrice,
      imageUrl: pick.imageUrl,
      lineTotal: 0,
      variantId: pick.variantId,
      productId: pick.productId,
      mappingStatus: 'MAPPED',
    }
    setLines((cur) => [...cur, priced(base, pick.units, pick.discountPct)])
  }

  function changeOffer(index: number, offer: ComputedOffer) {
    setLines((cur) => cur.map((l, i) => (i === index ? priced(l, offer.units, offer.discountPct) : l)))
  }

  function remove(index: number) {
    const line = lines[index]
    if (!line) return
    setLines((cur) => cur.filter((_, i) => i !== index))
    toast.success(t('orderForm.lineRemoved'), {
      durationMs: UNDO_MS,
      action: {
        label: t('orderForm.undo'),
        onClick: () =>
          setLines((cur) => {
            const next = [...cur]
            next.splice(Math.min(index, next.length), 0, line)
            return next
          }),
      },
    })
  }

  // Gouvernorat + délégation (of that gouvernorat, from the list) are mandatory, as to confirm.
  const zoneIssues = addressIssues(address, { requireDelegation: true })
  const missingZone = zoneIssues.governorate || zoneIssues.delegation
  const addressInvalid = missingZone || zoneEditInvalid(EMPTY_ADDRESS, address) || zipInvalid(address.shippingZip)

  async function submit() {
    setTried(true)
    if (!token || creating || missingName || missingPhone || missingLines || addressInvalid) return
    setCreating(true)
    try {
      const created = await createManualOrder(token, {
        boutiqueId: storeId || defaultStoreId,
        customerName: name.trim(),
        customerPhone: phone.trim(),
        ...(phone2.trim() ? { customerPhone2: phone2.trim() } : {}),
        shippingGov: address.shippingGov || undefined,
        shippingCity: address.shippingCity.trim() || undefined,
        shippingAddress: address.shippingAddress.trim() || undefined,
        shippingLocality: address.shippingLocality.trim() || undefined,
        shippingLandmark: address.shippingLandmark.trim() || undefined,
        shippingZip: address.shippingZip.trim() || undefined,
        ...(note.trim() ? { deliveryNote: note.trim() } : {}),
        computeTotal: true,
        // The fee on screen is the fee of the order (prefilled or typed).
        ...(fee !== null || feeQ.data ? { shippingFee: shownFee } : {}),
        lines: lines.map((l) => ({
          title: l.title,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          discountPct: l.discountPct ?? 0,
          ...(l.variantTitle ? { variantTitle: l.variantTitle } : {}),
          ...(l.variantId ? { variantId: l.variantId } : {}),
        })),
      })
      toast.success(t('orderForm.created', { ref: formatOrderRef(created.externalNumber, created.id) }))
      reset()
      onOpenChange(false)
      onCreated()
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t('common.error'))
    } finally {
      setCreating(false)
    }
  }

  const stores = channelOptions.boutiques

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <form
          className="flex max-h-[92vh] flex-col"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <DialogHeader className="border-b border-neutral-100 px-5 py-4 dark:border-white/10">
            <DialogTitle>{t('orders.create')}</DialogTitle>
            <DialogDescription>{t('orderForm.desc')}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {stores.length > 1 ? (
              <label className="grid max-w-xs gap-1">
                <span className={addressLabelCls}>{t('orderForm.store')}</span>
                <select
                  value={storeId || defaultStoreId || ''}
                  onChange={(e) => setStoreId(e.target.value)}
                  className="h-9 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 outline-none focus-visible:border-neutral-400 dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100"
                >
                  {stores.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <section className="space-y-2">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.04em] text-neutral-600 dark:text-neutral-300">
                {t('orderForm.client')}
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="grid gap-1">
                  <span className={addressLabelCls}>{t('orderForm.name')}</span>
                  <Input
                    autoFocus
                    value={name}
                    dir="auto"
                    aria-invalid={(tried && missingName) || undefined}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label className="grid gap-1">
                  <span className={addressLabelCls}>{t('orderForm.phone1')}</span>
                  <Input
                    value={phone}
                    dir="ltr"
                    inputMode="tel"
                    aria-invalid={(tried && missingPhone) || undefined}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>
                <label className="grid gap-1">
                  <span className={addressLabelCls}>
                    {t('orderForm.phone2')}
                    <span className="ms-1 font-normal text-neutral-500 dark:text-neutral-400">({t('address.optional')})</span>
                  </span>
                  <Input value={phone2} dir="ltr" inputMode="tel" onChange={(e) => setPhone2(e.target.value)} />
                </label>
              </div>
            </section>

            <section className="space-y-2 rounded-xl border border-neutral-200 bg-surface-2 px-3.5 py-3 dark:border-white/10">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.04em] text-neutral-600 dark:text-neutral-300">
                {t('address.title')}
              </h3>
              <AddressFields value={address} onChange={setAddress} requireDelegation showErrors={tried} />
            </section>

            <OrderLinesEditor
              token={token}
              currency="TND"
              lines={lines}
              totals={{ subtotal, discount, fee: shownFee, total }}
              onChangeOffer={changeOffer}
              onRemove={remove}
              onAdd={add}
              onFeeChange={setFee}
            />

            <label className="grid gap-1">
              <span className={addressLabelCls}>{t('orderForm.deliveryNote')}</span>
              <Textarea
                rows={2}
                value={note}
                placeholder={t('orderForm.deliveryNoteHint')}
                onChange={(e) => setNote(e.target.value)}
                dir="auto"
              />
            </label>

            {tried && (missingName || missingPhone || missingLines || missingZone) ? (
              <p role="alert" className="text-[13px] font-medium text-red-600 dark:text-red-400">
                {missingName
                  ? t('orderForm.missingName')
                  : missingPhone
                    ? t('orderForm.missingPhone')
                    : missingLines
                      ? t('orderForm.missingLines')
                      : t('orderForm.missingZone')}
              </p>
            ) : null}
          </div>
          <DialogFooter className="border-t border-neutral-100 px-5 py-3 dark:border-white/10">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={creating}>
              {t('orderForm.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
