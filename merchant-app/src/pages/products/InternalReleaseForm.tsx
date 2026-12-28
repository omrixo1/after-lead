import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { AddressFields } from '@/components/address/AddressFields'
import { addressIssues, EMPTY_ADDRESS, type AddressValue } from '@/components/address/address-model'
import { Button } from '@/components/ui/button'
import { ModalFieldLabel } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useWarehousesQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import {
  createInternalRelease,
  fetchInternalReleaseMembers,
  type InternalRelease,
} from '@/lib/internal-release-api'
import { fetchCarrierAccounts } from '@/lib/shipping-api'
import { useQueryScope } from '@/lib/use-query-scope'
import type { MessageKey } from '@/lib/i18n'
import type { AddProductPick } from '@/pages/orders/AddProductPopover'
import { OrderLinesEditor, type EditorLine } from '@/pages/orders/OrderLinesEditor'

const TYPES = ['UGC', 'AGENCY', 'STAFF', 'SAMPLE', 'OTHER'] as const

function priced(line: EditorLine, units: number): EditorLine {
  return { ...line, quantity: units, lineTotal: units * line.unitPrice, discountPct: 0, discountAmount: 0 }
}

export function InternalReleaseForm({
  token,
  onCreated,
}: {
  token: string | null
  onCreated: (row: InternalRelease) => void
}) {
  const { t } = useI18n()
  const { user } = useAuth()
  const scope = useQueryScope()
  const warehouses = useWarehousesQuery(token, scope)
  const membersQ = useQuery({
    queryKey: scope ? ['internal-releases', scope.tenantId, scope.userId, 'members'] : ['internal-releases', 'members'],
    queryFn: () => fetchInternalReleaseMembers(token!),
    enabled: Boolean(token),
  })
  const carriersQ = useQuery({
    queryKey: scope ? ['config', scope.tenantId, 'carriers-internal'] : ['config', 'carriers-internal'],
    queryFn: () => fetchCarrierAccounts(token!),
    enabled: Boolean(token),
  })

  const [beneficiaryType, setBeneficiaryType] = useState<(typeof TYPES)[number]>('UGC')
  const [beneficiaryName, setBeneficiaryName] = useState('')
  const [phone, setPhone] = useState('')
  const [organisation, setOrganisation] = useState('')
  const [requestedByUserId, setRequestedByUserId] = useState(user?.id ?? '')
  const [reason, setReason] = useState('')
  const [campaign, setCampaign] = useState('')
  const [handoverMode, setHandoverMode] = useState<'PICKUP' | 'CARRIER'>('PICKUP')
  const [kind, setKind] = useState<'GIFT' | 'LOAN'>('GIFT')
  const [returnDueAt, setReturnDueAt] = useState('')
  const [note, setNote] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [carrierAccountId, setCarrierAccountId] = useState('')
  const [deliveryCost, setDeliveryCost] = useState('7')
  const [address, setAddress] = useState<AddressValue>(EMPTY_ADDRESS)
  const [lines, setLines] = useState<EditorLine[]>([])
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)

  const warehouseRows = warehouses.data ?? []
  const defaultWh = warehouseId || warehouseRows.find((w) => w.isDefault)?.id || warehouseRows[0]?.id || ''

  const missing =
    !beneficiaryName.trim() || !phone.trim() || !reason.trim() || lines.length === 0 || lines.some((l) => !l.variantId)
  const missingLoan = kind === 'LOAN' && !returnDueAt
  const zone = addressIssues(address, { requireDelegation: true })
  const missingAddress = handoverMode === 'CARRIER' && (zone.governorate || zone.delegation || !address.shippingAddress.trim())

  const totals = useMemo(
    () => ({
      subtotal: 0,
      discount: 0,
      fee: 0,
      total: 0,
    }),
    [],
  )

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
    setLines((cur) => [...cur, priced(base, pick.units)])
  }

  async function save(submit: boolean) {
    setTried(true)
    if (!token || saving || missing || missingLoan || missingAddress) return
    setSaving(true)
    try {
      const created = await createInternalRelease(token, {
        beneficiaryType,
        beneficiaryName: beneficiaryName.trim(),
        beneficiaryPhone: phone.trim(),
        organisation: organisation.trim() || undefined,
        requestedByUserId: requestedByUserId || undefined,
        reason: reason.trim(),
        campaign: campaign.trim() || undefined,
        handoverMode,
        kind,
        returnDueAt: kind === 'LOAN' ? returnDueAt : undefined,
        note: note.trim() || undefined,
        warehouseId: defaultWh || undefined,
        carrierAccountId: handoverMode === 'CARRIER' ? carrierAccountId || undefined : undefined,
        shippingGov: handoverMode === 'CARRIER' ? address.shippingGov : undefined,
        shippingCity: handoverMode === 'CARRIER' ? address.shippingCity : undefined,
        shippingAddress: handoverMode === 'CARRIER' ? address.shippingAddress : undefined,
        deliveryCost: handoverMode === 'CARRIER' ? Number(deliveryCost) || 7 : 0,
        lines: lines.map((l) => ({ variantId: l.variantId!, quantity: l.quantity })),
        submit,
      })
      toast.success(t('internalRelease.created', { number: created.number }))
      onCreated(created)
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t('common.error'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <ModalFieldLabel>{t('internalRelease.beneficiaryType')}</ModalFieldLabel>
          <Select value={beneficiaryType} onValueChange={(v) => setBeneficiaryType(v as (typeof TYPES)[number])}>
            <SelectTrigger className="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPES.map((code) => (
                <SelectItem key={code} value={code}>
                  {t(`internalRelease.beneficiary.${code}` as MessageKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <ModalFieldLabel htmlFor="ir-name">{t('internalRelease.beneficiaryName')}</ModalFieldLabel>
          <Input id="ir-name" value={beneficiaryName} dir="auto" onChange={(e) => setBeneficiaryName(e.target.value)} />
        </div>
        <div>
          <ModalFieldLabel htmlFor="ir-phone">{t('internalRelease.phone')}</ModalFieldLabel>
          <Input id="ir-phone" value={phone} dir="ltr" inputMode="tel" onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div>
          <ModalFieldLabel htmlFor="ir-org" optional optionalLabel={`(${t('address.optional')})`}>
            {t('internalRelease.organisation')}
          </ModalFieldLabel>
          <Input id="ir-org" value={organisation} dir="auto" onChange={(e) => setOrganisation(e.target.value)} />
        </div>
        <div>
          <ModalFieldLabel>{t('internalRelease.requestedBy')}</ModalFieldLabel>
          <Select value={requestedByUserId || user?.id || ''} onValueChange={setRequestedByUserId}>
            <SelectTrigger className="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(membersQ.data?.items ?? [{ userId: user?.id ?? '', name: user?.fullName || user?.email || '' }]).map((m) => (
                <SelectItem key={m.userId} value={m.userId}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <ModalFieldLabel htmlFor="ir-reason">{t('internalRelease.reason')}</ModalFieldLabel>
          <Input id="ir-reason" value={reason} dir="auto" onChange={(e) => setReason(e.target.value)} />
        </div>
        <div>
          <ModalFieldLabel htmlFor="ir-campaign" optional optionalLabel={`(${t('address.optional')})`}>
            {t('internalRelease.campaign')}
          </ModalFieldLabel>
          <Input id="ir-campaign" value={campaign} dir="auto" onChange={(e) => setCampaign(e.target.value)} />
        </div>
        <div>
          <ModalFieldLabel>{t('internalRelease.warehouse')}</ModalFieldLabel>
          <Select value={defaultWh} onValueChange={setWarehouseId}>
            <SelectTrigger className="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {warehouseRows.map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <ModalFieldLabel>{t('internalRelease.handover')}</ModalFieldLabel>
          <Select value={handoverMode} onValueChange={(v) => setHandoverMode(v as 'PICKUP' | 'CARRIER')}>
            <SelectTrigger className="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="PICKUP">{t('internalRelease.handover.PICKUP')}</SelectItem>
              <SelectItem value="CARRIER">{t('internalRelease.handover.CARRIER')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <ModalFieldLabel>{t('internalRelease.kind')}</ModalFieldLabel>
          <Select value={kind} onValueChange={(v) => setKind(v as 'GIFT' | 'LOAN')}>
            <SelectTrigger className="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="GIFT">{t('internalRelease.kind.GIFT')}</SelectItem>
              <SelectItem value="LOAN">{t('internalRelease.kind.LOAN')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {kind === 'LOAN' ? (
          <div>
            <ModalFieldLabel htmlFor="ir-due">{t('internalRelease.returnDue')}</ModalFieldLabel>
            <Input id="ir-due" type="date" value={returnDueAt} onChange={(e) => setReturnDueAt(e.target.value)} />
          </div>
        ) : null}
      </div>

      {handoverMode === 'CARRIER' ? (
        <div className="space-y-3">
          <AddressFields value={address} onChange={setAddress} requireDelegation showErrors={tried} details={false} exactAddress />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <ModalFieldLabel>{t('internalRelease.carrier')}</ModalFieldLabel>
              <Select value={carrierAccountId} onValueChange={setCarrierAccountId}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(carriersQ.data?.items ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <ModalFieldLabel htmlFor="ir-fee">{t('internalRelease.deliveryCost')}</ModalFieldLabel>
              <Input id="ir-fee" value={deliveryCost} dir="ltr" inputMode="decimal" onChange={(e) => setDeliveryCost(e.target.value)} />
            </div>
          </div>
        </div>
      ) : null}

      <OrderLinesEditor
        token={token}
        currency="TND"
        lines={lines}
        totals={totals}
        onChangeOffer={(_i, offer) =>
          setLines((cur) => cur.map((l, i) => (i === _i ? priced(l, offer.units) : l)))
        }
        onRemove={(index) => setLines((cur) => cur.filter((_, i) => i !== index))}
        onAdd={add}
      />

      <div>
        <ModalFieldLabel htmlFor="ir-note" optional optionalLabel={`(${t('address.optional')})`}>
          {t('internalRelease.note')}
        </ModalFieldLabel>
        <Textarea id="ir-note" rows={2} value={note} dir="auto" onChange={(e) => setNote(e.target.value)} />
      </div>

      {tried && (missing || missingLoan || missingAddress) ? (
        <p role="alert" className="text-body-md text-critical-strong">
          {missing ? t('internalRelease.missing') : missingLoan ? t('internalRelease.missingLoan') : t('internalRelease.missingAddress')}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" disabled={saving} onClick={() => void save(false)}>
          {t('internalRelease.saveDraft')}
        </Button>
        <Button type="button" disabled={saving} onClick={() => void save(true)}>
          {t('internalRelease.submit')}
        </Button>
      </div>
    </div>
  )
}
