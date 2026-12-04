import { useEffect, useMemo, useState } from 'react'
import { Banknote } from 'lucide-react'

import { SupplierCombobox } from '@/components/finance/SupplierCombobox'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  createFinanceSupplierPayment,
  fetchFinancePayables,
  fetchFinanceSuppliers,
  fetchSupplierTab,
  millimesToLabel,
} from '@/lib/finance-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const PAYMENT_METHODS = ['BANK_TRANSFER', 'CASH', 'CHECK', 'CARD', 'OTHER'] as const

type PaymentMethod = (typeof PAYMENT_METHODS)[number]

type OpenPurchase = {
  id: string
  number: string | null
  owedMillimes: number
}

function moneyMillimes(v: unknown): number {
  if (v == null) return 0
  if (typeof v === 'number') return v
  return Number((v as { amountMillimes?: number })?.amountMillimes) || 0
}

export function SupplierPaymentModal({
  open,
  onOpenChange,
  token,
  lockedSupplierId,
  lockedSupplierName,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  token: string
  lockedSupplierId?: string
  lockedSupplierName?: string
  onSaved?: () => void | Promise<void>
}) {
  const { t } = useI18n()
  const [supplierId, setSupplierId] = useState(lockedSupplierId ?? '')
  const [supplierOptions, setSupplierOptions] = useState<Array<{ id: string; name: string }>>([])
  const [amountTnd, setAmountTnd] = useState('')
  const [method, setMethod] = useState<PaymentMethod>('BANK_TRANSFER')
  const [reference, setReference] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [openPurchases, setOpenPurchases] = useState<OpenPurchase[]>([])
  const [allocTnd, setAllocTnd] = useState<Record<string, string>>({})
  const [loadingPurchases, setLoadingPurchases] = useState(false)
  const [busy, setBusy] = useState(false)

  const effectiveSupplierId = lockedSupplierId || supplierId

  useEffect(() => {
    if (!open) return
    setSupplierId(lockedSupplierId ?? '')
    setAmountTnd('')
    setMethod('BANK_TRANSFER')
    setReference('')
    setDate(new Date().toISOString().slice(0, 10))
    setAllocTnd({})
    setOpenPurchases([])
  }, [open, lockedSupplierId])

  useEffect(() => {
    if (!open || lockedSupplierId) return
    void (async () => {
      try {
        const [list, payables] = await Promise.all([
          fetchFinanceSuppliers(token, { status: 'ACTIVE' }),
          fetchFinancePayables(token),
        ])
        const fromList = (Array.isArray(list) ? list : []).map((s) => ({
          id: String((s as { id: string }).id),
          name: String((s as { name: string }).name),
        }))
        const fromPayables = payables.suppliers.map((s) => ({
          id: String(s.id),
          name: String(s.name),
        }))
        const byId = new Map<string, { id: string; name: string }>()
        for (const s of [...fromList, ...fromPayables]) byId.set(s.id, s)
        setSupplierOptions([...byId.values()].sort((a, b) => a.name.localeCompare(b.name)))
      } catch {
        setSupplierOptions([])
      }
    })()
  }, [open, lockedSupplierId, token])

  useEffect(() => {
    if (!open || !effectiveSupplierId) {
      setOpenPurchases([])
      return
    }
    let cancelled = false
    setLoadingPurchases(true)
    void (async () => {
      try {
        const raw = (await fetchSupplierTab(token, effectiveSupplierId, 'purchases', 1, 100)) as {
          items?: Array<Record<string, unknown>>
        }
        if (cancelled) return
        const items = (raw.items ?? [])
          .map((p) => ({
            id: String(p.id),
            number: (p.number as string | null) ?? null,
            owedMillimes: moneyMillimes(p.owed),
          }))
          .filter((p) => p.owedMillimes > 0)
        setOpenPurchases(items)
        setAllocTnd({})
      } catch {
        if (!cancelled) setOpenPurchases([])
      } finally {
        if (!cancelled) setLoadingPurchases(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open, effectiveSupplierId, token])

  const amountMillimes = useMemo(() => {
    const n = Number(amountTnd)
    if (!Number.isFinite(n) || n <= 0) return 0
    return Math.round(n * 1000)
  }, [amountTnd])

  const canSubmit = Boolean(effectiveSupplierId && amountMillimes > 0 && !busy)

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size="md">
        <ModalHeader
          title={t('supplier.payment.title')}
          icon={<Banknote className="size-4 text-neutral-600" />}
          onClose={() => onOpenChange(false)}
        />
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!canSubmit || !effectiveSupplierId) return
            const allocations = openPurchases
              .map((p) => {
                const raw = allocTnd[p.id]?.trim()
                if (!raw) return null
                const millimes = Math.round(Number(raw) * 1000)
                if (!Number.isFinite(millimes) || millimes <= 0) return null
                return { purchaseId: p.id, amountMillimes: Math.min(millimes, p.owedMillimes) }
              })
              .filter((a): a is { purchaseId: string; amountMillimes: number } => a != null)

            setBusy(true)
            try {
              await createFinanceSupplierPayment(token, {
                supplierId: effectiveSupplierId,
                date,
                amountMillimes,
                paymentMethod: method,
                reference: reference.trim() || undefined,
                ...(allocations.length ? { allocations } : {}),
              })
              onOpenChange(false)
              await onSaved?.()
            } finally {
              setBusy(false)
            }
          }}
        >
          <ModalBody className="flex flex-col gap-4">
            <div>
              <ModalFieldLabel>{t('supplier.expense.picker')}</ModalFieldLabel>
              {lockedSupplierId ? (
                <Input
                  className="mt-1 h-9"
                  value={lockedSupplierName ?? lockedSupplierId}
                  disabled
                  readOnly
                />
              ) : (
                <div className="mt-1">
                  <SupplierCombobox
                    value={supplierId}
                    options={supplierOptions}
                    onChange={setSupplierId}
                    noneLabel={t('supplier.choose')}
                    createLabel={t('supplier.expense.createSupplier')}
                  />
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <ModalFieldLabel htmlFor="sup-pay-amount">{t('finance.payables.amount')}</ModalFieldLabel>
                <Input
                  id="sup-pay-amount"
                  className="mt-1 h-9"
                  type="number"
                  step="0.001"
                  min="0"
                  value={amountTnd}
                  onChange={(e) => setAmountTnd(e.target.value)}
                  required
                />
              </div>
              <div>
                <ModalFieldLabel>{t('supplier.payment.method')}</ModalFieldLabel>
                <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                  <SelectTrigger className="mt-1 h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {t(`supplier.payment.method.${m}` as MessageKey)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <ModalFieldLabel htmlFor="sup-pay-ref">{t('finance.payables.reference')}</ModalFieldLabel>
                <Input
                  id="sup-pay-ref"
                  className="mt-1 h-9"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </div>
              <div>
                <ModalFieldLabel>{t('finance.col.date')}</ModalFieldLabel>
                <div className="mt-1">
                  <DatePicker value={date} onChange={setDate} />
                </div>
              </div>
            </div>

            <div>
              <ModalFieldLabel>{t('supplier.payment.allocate')}</ModalFieldLabel>
              <p className="mt-0.5 text-label-sm text-neutral-500">{t('supplier.payment.allocateAuto')}</p>
              {!effectiveSupplierId ? (
                <p className="mt-2 text-body-md text-neutral-500">{t('supplier.choose')}</p>
              ) : loadingPurchases ? (
                <p className="mt-2 text-body-md text-neutral-500">{t('common.loading')}</p>
              ) : openPurchases.length === 0 ? (
                <p className="mt-2 text-body-md text-neutral-500">{t('supplier.payment.noOpenPurchases')}</p>
              ) : (
                <ul className="mt-2 max-h-48 divide-y divide-neutral-100 overflow-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-700">
                  {openPurchases.map((p) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center gap-2 px-3 py-2 text-body-md"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{p.number ?? p.id}</p>
                        <p className={cn('text-body-sm tabular-nums text-neutral-500')}>
                          {t('supplier.payment.owed')}: {millimesToLabel(p.owedMillimes)}
                        </p>
                      </div>
                      <Input
                        className="h-8 w-28"
                        type="number"
                        step="0.001"
                        min="0"
                        placeholder="0"
                        value={allocTnd[p.id] ?? ''}
                        onChange={(e) =>
                          setAllocTnd((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => onOpenChange(false)}
            confirmLabel={busy ? t('common.saving') : t('supplier.payment.submit')}
            confirmType="submit"
            confirmDisabled={!canSubmit}
            confirmLoading={busy}
          />
        </form>
      </ModalContent>
    </Modal>
  )
}

/** Convenience trigger button used on account + payables. */
export function SupplierPaymentButton({
  token,
  lockedSupplierId,
  lockedSupplierName,
  onSaved,
  variant = 'secondary',
  size = 'sm',
  className,
}: {
  token: string
  lockedSupplierId?: string
  lockedSupplierName?: string
  onSaved?: () => void | Promise<void>
  variant?: 'secondary' | 'primary' | 'ghost'
  size?: 'sm' | 'md'
  className?: string
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} onClick={() => setOpen(true)}>
        {t('supplier.action.payment')}
      </Button>
      <SupplierPaymentModal
        open={open}
        onOpenChange={setOpen}
        token={token}
        lockedSupplierId={lockedSupplierId}
        lockedSupplierName={lockedSupplierName}
        onSaved={onSaved}
      />
    </>
  )
}
