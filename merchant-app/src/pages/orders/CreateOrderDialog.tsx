import { useState } from 'react'
import { canEditCustomerShippingFee, type ComputedOffer } from '@afterlead/shared'
import { toast } from '@afterlead/ui'
import { ClipboardList } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { AddressFields } from '@/components/address/AddressFields'
import { Checkbox } from '@/components/ui/checkbox'
import { addressIssues, EMPTY_ADDRESS, zoneEditInvalid, type AddressValue } from '@/components/address/address-model'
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
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import type { AddProductPick } from '@/pages/orders/AddProductPopover'
import { OrderLinesEditor, type EditorLine } from '@/pages/orders/OrderLinesEditor'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { InternalReleaseForm } from '@/pages/products/InternalReleaseForm'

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
  const { user } = useAuth()
  const { can } = useMyAccess(token)
  const canInternalRelease = can('internal_release.create')
  const canSpecial = user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
  const canEditCustomerFee = canEditCustomerShippingFee(user?.membershipRole)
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
  const [tab, setTab] = useState<'customer' | 'internal'>('customer')
  const [isFree, setIsFree] = useState(false)
  const [freeReason, setFreeReason] = useState('REPLACEMENT')
  const [freeNote, setFreeNote] = useState('')
  const [waiveShipping, setWaiveShipping] = useState(false)
  const [skipConfirm, setSkipConfirm] = useState(false)

  const feeQ = useManualFeeDefaultQuery(token, scope, {
    boutiqueId: storeId || defaultStoreId,
    governorate: address.shippingGov || null,
    delegation: address.shippingCity || null,
  })
  const shownFee = manualCreateOrderDeliveryFee({ typedFee: fee, apiFee: feeQ.data?.fee })
  const catalogSubtotal = lines.reduce((s, l) => s + l.lineTotal, 0)
  const discount = isFree ? 0 : lines.reduce((s, l) => s + (l.discountAmount ?? 0), 0)
  const subtotal = isFree ? 0 : catalogSubtotal
  const feeShown = isFree || waiveShipping ? 0 : shownFee
  const paidTotal = Math.round((catalogSubtotal - (isFree ? 0 : discount) + shownFee) * 1000) / 1000
  const total = isFree ? 0 : Math.round((subtotal - discount + feeShown) * 1000) / 1000
  const displayLines = isFree
    ? lines.map((l) => ({ ...l, discountAmount: l.lineTotal }))
    : lines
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
    setTab('customer')
    setIsFree(false)
    setFreeReason('REPLACEMENT')
    setFreeNote('')
    setWaiveShipping(false)
    setSkipConfirm(false)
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
  const addressInvalid = missingZone || zoneEditInvalid(EMPTY_ADDRESS, address)
  const missingFreeReason = isFree && (!freeReason || (freeReason === 'OTHER' && !freeNote.trim()))

  async function submit() {
    setTried(true)
    if (!token || creating || missingName || missingPhone || missingLines || addressInvalid || missingFreeReason) return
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
        ...(note.trim() ? { deliveryNote: note.trim() } : {}),
        computeTotal: true,
        ...(isFree || waiveShipping ? { shippingFee: 0, customerShippingWaived: true } : fee !== null || feeQ.data ? { shippingFee: shownFee } : {}),
        ...(isFree ? { isFree: true, freeReason, ...(freeReason === 'OTHER' ? { freeReasonNote: freeNote.trim() } : {}) } : {}),
        ...(skipConfirm ? { skipConfirmation: true } : {}),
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
          {canInternalRelease ? (
          <Tabs value={tab} onValueChange={(v) => setTab(v as 'customer' | 'internal')}>
            <TabsList>
              <TabsTrigger value="customer">{t('internalRelease.tab.customer')}</TabsTrigger>
              <TabsTrigger value="internal">{t('internalRelease.tab.internal')}</TabsTrigger>
            </TabsList>
          </Tabs>
          ) : null}
          {canInternalRelease && tab === 'internal' ? (
            <InternalReleaseForm
              token={token}
              onCreated={() => {
                reset()
                onOpenChange(false)
                onCreated()
              }}
            />
          ) : (
          <>
          {stores.length >= 1 ? (
            <div className="max-w-xs">
              <ModalFieldLabel>{t('orderForm.channel')}</ModalFieldLabel>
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
            <h3 className="text-body-md text-content">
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
            <h3 className="text-body-md text-content">
              {t('address.title')}
            </h3>
            <AddressFields
              value={address}
              onChange={setAddress}
              requireDelegation
              showErrors={tried}
              details={false}
              exactAddress
            />
          </div>

          <OrderLinesEditor
            token={token}
            currency="TND"
            lines={displayLines}
            totals={{
              subtotal,
              discount,
              fee: feeShown,
              total,
              ...(isFree ? { struckSubtotal: catalogSubtotal, struckTotal: paidTotal } : {}),
            }}
            onChangeOffer={changeOffer}
            onRemove={remove}
            onAdd={add}
            onFeeChange={!canEditCustomerFee || isFree || waiveShipping ? undefined : setFee}
          />

          <div className="space-y-2.5">
            <h3 className="text-body-md text-content">{t('orderForm.options')}</h3>
            {canSpecial ? (
              <label className="flex items-center gap-2 text-body-md text-content">
                <Checkbox
                  checked={isFree}
                  onCheckedChange={(v) => {
                    const on = v === true
                    setIsFree(on)
                    if (on) setWaiveShipping(true)
                  }}
                />
                {t('orderForm.free')}
              </label>
            ) : null}
            {canSpecial && isFree ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <ModalFieldLabel>{t('orderForm.freeReason')}</ModalFieldLabel>
                  <Select value={freeReason} onValueChange={setFreeReason}>
                    <SelectTrigger className="h-9 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(['REPLACEMENT', 'GIFT', 'OTHER'] as const).map((code) => (
                        <SelectItem key={code} value={code}>
                          {t(
                            code === 'REPLACEMENT'
                              ? 'orderForm.freeReason.REPLACEMENT'
                              : code === 'GIFT'
                                ? 'orderForm.freeReason.GIFT'
                                : 'orderForm.freeReason.OTHER',
                          )}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {freeReason === 'OTHER' ? (
                  <div>
                    <ModalFieldLabel htmlFor="co-free-note">{t('orderForm.freeNote')}</ModalFieldLabel>
                    <Input
                      id="co-free-note"
                      value={freeNote}
                      dir="auto"
                      aria-invalid={(tried && !freeNote.trim()) || undefined}
                      onChange={(e) => setFreeNote(e.target.value)}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
            <label className="flex items-center gap-2 text-body-md text-content">
              <Checkbox
                checked={isFree || waiveShipping}
                disabled={isFree}
                onCheckedChange={(v) => setWaiveShipping(v === true)}
              />
              {t('orderForm.waiveShipping')}
            </label>
            {canSpecial ? (
              <label className="flex items-start gap-2 text-body-md text-content">
                <Checkbox checked={skipConfirm} onCheckedChange={(v) => setSkipConfirm(v === true)} />
                <span>
                  {t('orderForm.skipConfirm')}
                  <span className="mt-0.5 block text-details text-content-secondary">{t('orderForm.skipConfirmHint')}</span>
                </span>
              </label>
            ) : null}
            {tried && missingFreeReason ? (
              <p role="alert" className="text-body-md text-critical-strong">
                {t('orderForm.freeReasonRequired')}
              </p>
            ) : null}
          </div>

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
            <p className="mt-1.5 text-details text-content-secondary">{t('orderForm.deliveryNoteHint')}</p>
          </div>

          {tried && (missingName || missingPhone || missingLines || missingZone) ? (
            <p role="alert" className="text-body-md text-critical-strong">
              {missingName
                ? t('orderForm.missingName')
                : missingPhone
                  ? t('orderForm.missingPhone')
                  : missingLines
                    ? t('orderForm.missingLines')
                    : t('orderForm.missingZone')}
            </p>
          ) : null}
          </>
          )}
        </ModalBody>
        {tab === 'customer' ? (
        <ModalFooter
          cancelLabel={t('common.cancel')}
          onCancel={() => onOpenChange(false)}
          confirmLabel={t('orderForm.submit')}
          confirmLoading={creating}
          onConfirm={() => void submit()}
        />
        ) : null}
      </ModalContent>
    </Modal>
  )
}
