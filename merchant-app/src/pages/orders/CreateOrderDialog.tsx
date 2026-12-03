import { useState } from 'react'
import type { ComputedOffer } from '@afterlead/shared'
import { toast } from '@afterlead/ui'
import { ClipboardList } from 'lucide-react'

import { AddressFields } from '@/components/address/AddressFields'
import { addressIssues, EMPTY_ADDRESS, zipInvalid, zoneEditInvalid, type AddressValue } from '@/components/address/address-model'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useManualFeeDefaultQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import { lineDiscountAmount, manualCreateOrderDeliveryFee } from '@/lib/money'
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

  const feeQ = useManualFeeDefaultQuery(token, scope, {
    boutiqueId: storeId || defaultStoreId,
    governorate: address.shippingGov || null,
    delegation: address.shippingCity || null,
  })
  // Regressed in 3e2fe301 (?? 0 while feeQ loads / returns 0). Always fall back to DEFAULT_DELIVERY_FEE_TND.
  const shownFee = manualCreateOrderDeliveryFee({ typedFee: fee, apiFee: feeQ.data?.fee })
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
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size="lg">
        <ModalHeader
          icon={<ClipboardList className="size-4" strokeWidth={2} />}
          title={t('orders.create')}
          description={t('orderForm.desc')}
          onClose={() => onOpenChange(false)}
        />
        <ModalBody>
          {stores.length > 1 ? (
            <div className="max-w-xs">
              <ModalFieldLabel>{t('orderForm.store')}</ModalFieldLabel>
              <Select
                value={storeId || defaultStoreId || stores[0]?.id || ''}
                onValueChange={setStoreId}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {stores.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="space-y-2.5">
            <h3 className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
              {t('orderForm.client')}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="min-w-0">
                <ModalFieldLabel htmlFor="co-name">{t('orderForm.name')}</ModalFieldLabel>
                <Input
                  id="co-name"
                  autoFocus
                  value={name}
                  dir="auto"
                  aria-invalid={(tried && missingName) || undefined}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="min-w-0">
                <ModalFieldLabel htmlFor="co-phone">{t('orderForm.phone1')}</ModalFieldLabel>
                <Input
                  id="co-phone"
                  value={phone}
                  dir="ltr"
                  inputMode="tel"
                  aria-invalid={(tried && missingPhone) || undefined}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="min-w-0">
                <ModalFieldLabel optional optionalLabel={`(${t('address.optional')})`} htmlFor="co-phone2">
                  {t('orderForm.phone2')}
                </ModalFieldLabel>
                <Input id="co-phone2" value={phone2} dir="ltr" inputMode="tel" onChange={(e) => setPhone2(e.target.value)} />
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
              {t('address.title')}
            </h3>
            <AddressFields value={address} onChange={setAddress} requireDelegation showErrors={tried} />
          </div>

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

          <div>
            <ModalFieldLabel optional optionalLabel={`(${t('address.optional')})`} htmlFor="co-note">
              {t('orderForm.deliveryNote')}
            </ModalFieldLabel>
            <Textarea
              id="co-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              dir="auto"
            />
            <p className="mt-1.5 text-[12px] text-neutral-500">{t('orderForm.deliveryNoteHint')}</p>
          </div>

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
        </ModalBody>
        <ModalFooter
          cancelLabel={t('common.cancel')}
          onCancel={() => onOpenChange(false)}
          confirmLabel={t('orderForm.submit')}
          confirmLoading={creating}
          onConfirm={() => void submit()}
        />
      </ModalContent>
    </Modal>
  )
}
