import { useEffect, useId, useState } from 'react'
import { Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from '@afterlead/ui'

import { DatePicker } from '@/components/ui/date-picker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useI18n } from '@/lib/i18n'
import { tunisToday } from '@/lib/tunis-day'

export type CodCollectResult = {
  amount: number
  reference: string
  date: string
  method: 'cash' | 'transfer' | 'other'
}

export function CodCollectDialog({
  open,
  defaultAmount,
  busy,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  defaultAmount: number
  busy?: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (result: CodCollectResult) => void
}) {
  const { t } = useI18n()
  const amountId = useId()
  const refId = useId()
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [date, setDate] = useState(tunisToday())
  const [method, setMethod] = useState<CodCollectResult['method']>('cash')
  const [tried, setTried] = useState(false)

  useEffect(() => {
    if (!open) return
    setAmount(defaultAmount > 0 ? String(defaultAmount) : '')
    setReference('')
    setDate(tunisToday())
    setMethod('cash')
    setTried(false)
  }, [open, defaultAmount])

  const parsed = Number(String(amount).replace(',', '.'))
  const amountBad = !Number.isFinite(parsed) || parsed <= 0
  const refBad = !reference.trim()
  const dateBad = !date.trim()

  function submit() {
    setTried(true)
    if (amountBad || refBad || dateBad || busy) return
    onConfirm({ amount: parsed, reference: reference.trim(), date, method })
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size="sm">
        <ModalHeader title={t('ordersUi.codTitle')} onClose={() => onOpenChange(false)} />
        <ModalBody className="space-y-3">
          <div>
            <label htmlFor={amountId} className="mb-1.5 block text-label">
              {t('ordersUi.codAmount')}
            </label>
            <Input
              id={amountId}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              data-testid="cod-amount"
              aria-invalid={tried && amountBad}
            />
            {tried && amountBad ? (
              <p className="mt-1 text-body-sm text-critical-strong">{t('ordersUi.codAmountInvalid')}</p>
            ) : null}
          </div>
          <div>
            <label htmlFor={refId} className="mb-1.5 block text-label">
              {t('ordersUi.codReference')}
            </label>
            <Input
              id={refId}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              data-testid="cod-reference"
              aria-invalid={tried && refBad}
            />
            {tried && refBad ? (
              <p className="mt-1 text-body-sm text-critical-strong">{t('ordersUi.codReferenceRequired')}</p>
            ) : null}
          </div>
          <div>
            <p className="mb-1.5 text-label">{t('ordersUi.codDate')}</p>
            <DatePicker value={date} onChange={setDate} />
            {tried && dateBad ? (
              <p className="mt-1 text-body-sm text-critical-strong">{t('ordersUi.codDateRequired')}</p>
            ) : null}
          </div>
          <div>
            <p className="mb-1.5 text-label">{t('ordersUi.codMethod')}</p>
            <Select value={method} onValueChange={(v) => setMethod(v as CodCollectResult['method'])}>
              <SelectTrigger className="h-9 w-full" data-testid="cod-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">{t('ordersUi.codMethod.cash')}</SelectItem>
                <SelectItem value="transfer">{t('ordersUi.codMethod.transfer')}</SelectItem>
                <SelectItem value="other">{t('ordersUi.codMethod.other')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </ModalBody>
        <ModalFooter
          cancelLabel={t('common.cancel')}
          onCancel={() => onOpenChange(false)}
          confirmLabel={t('ordersUi.codTitle')}
          confirmLoading={busy}
          onConfirm={submit}
        />
      </ModalContent>
    </Modal>
  )
}
