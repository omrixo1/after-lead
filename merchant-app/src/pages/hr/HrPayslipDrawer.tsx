import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Button, toast } from '@afterlead/ui'

import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { openCashReceiptPdf } from '@/lib/hr-cash-pdf'
import {
  formatHrDate,
  hrContractKey,
  hrPaymentModeKey,
  millimesToLabel,
  parseMillimesInput,
} from '@/lib/hr-format'
import type { HrPaymentMode, HrPayslipLine, PatchHrPayslipInput } from '@/lib/hr-types'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { HrField, HrPayRegimeBadge, hrInputClass } from '@/pages/hr/hr-ui'

function money(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  millimes: number,
) {
  return t('hr.money', { amount: millimesToLabel(millimes) })
}

function Row({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-body-sm">
      <span className={cn(strong ? 'font-medium text-content' : 'text-content-secondary')}>
        {label}
      </span>
      <span className={cn('tabular-nums', strong ? 'font-medium text-content' : 'text-content')}>
        {value}
      </span>
    </div>
  )
}

export function HrPayslipDrawer({
  open,
  onOpenChange,
  line,
  companyName,
  periodLabel,
  editable,
  versionHistory,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  line: HrPayslipLine | null
  companyName: string
  periodLabel: string
  editable?: boolean
  versionHistory?: HrPayslipLine[]
  onSave?: (payslipId: string, patch: PatchHrPayslipInput) => Promise<void>
}) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [viewVersion, setViewVersion] = useState<HrPayslipLine | null>(null)
  const [daysWorked, setDaysWorked] = useState('')
  const [absenceDays, setAbsenceDays] = useState('')
  const [unpaidAbsence, setUnpaidAbsence] = useState('')
  const [overtime, setOvertime] = useState('')
  const [exceptional, setExceptional] = useState('')
  const [variablePrimes, setVariablePrimes] = useState('')
  const [advances, setAdvances] = useState('')
  const [loan, setLoan] = useState('')
  const [paymentMode, setPaymentMode] = useState<HrPaymentMode>('TRANSFER')
  const [invoiceRef, setInvoiceRef] = useState('')
  const [manualLabel, setManualLabel] = useState('')
  const [manualKind, setManualKind] = useState<'GAIN' | 'RETENUE'>('GAIN')
  const [manualAmount, setManualAmount] = useState('')
  const [manualCnss, setManualCnss] = useState(false)
  const [manualTaxable, setManualTaxable] = useState(false)

  useEffect(() => {
    if (!line) return
    setEditing(false)
    setViewVersion(null)
    setDaysWorked(String(line.daysWorked))
    setAbsenceDays(String(line.absenceDays))
    setUnpaidAbsence(millimesToLabel(line.unpaidAbsenceMillimes))
    setOvertime(millimesToLabel(line.overtimeMillimes))
    setExceptional(millimesToLabel(line.exceptionalBonusMillimes))
    setVariablePrimes(millimesToLabel(line.variablePrimesMillimes))
    setAdvances(millimesToLabel(line.advancesMillimes))
    setLoan(millimesToLabel(line.loanRepayMillimes))
    setPaymentMode(line.paymentMode)
    setInvoiceRef(line.invoiceRef ?? '')
    setManualLabel('')
    setManualAmount('')
  }, [line])

  if (!line) return null
  const display = viewVersion ?? line
  const isPrestataire = display.payRegime === 'PRESTATAIRE'
  const showAccountantHint =
    display.payRegime === 'SIVP' || display.payRegime === 'STAGE'

  async function handleSave() {
    if (!onSave || !line) return
    setSaving(true)
    try {
      const patch: PatchHrPayslipInput = {
        daysWorked: Number(daysWorked) || 0,
        absenceDays: Number(absenceDays) || 0,
        unpaidAbsenceMillimes: parseMillimesInput(unpaidAbsence) ?? 0,
        overtimeMillimes: parseMillimesInput(overtime) ?? 0,
        exceptionalBonusMillimes: parseMillimesInput(exceptional) ?? 0,
        variablePrimesMillimes: parseMillimesInput(variablePrimes) ?? 0,
        advancesMillimes: parseMillimesInput(advances) ?? 0,
        loanRepayMillimes: parseMillimesInput(loan) ?? 0,
        paymentMode,
        invoiceRef: invoiceRef.trim() || null,
      }
      if (manualLabel.trim() && manualAmount) {
        patch.manualLine = {
          label: manualLabel.trim(),
          kind: manualKind,
          amountMillimes: parseMillimesInput(manualAmount) ?? 0,
          cnssSubject: manualCnss,
          taxable: manualTaxable,
        }
      }
      await onSave(line.id, patch)
      setEditing(false)
      toast.success(t('hr.payroll.editSaved'))
    } catch {
      toast.error(t('hr.payroll.error'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent showCloseButton={false} className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <ModalHeader title={t('hr.payslip.title')} onClose={() => onOpenChange(false)} />
        <ModalBody className="space-y-5 overflow-y-auto">
          {line.lastRecalc && line.lastRecalc.beforeNet !== line.lastRecalc.afterNet ? (
            <p className="rounded-lg bg-caution-soft px-3 py-2 text-body-sm text-caution-strong">
              {t('hr.payroll.recalcBanner', {
                before: millimesToLabel(line.lastRecalc.beforeNet),
                after: millimesToLabel(line.lastRecalc.afterNet),
              })}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <HrPayRegimeBadge regime={display.payRegime} />
            <span className="inline-flex h-5 items-center rounded-full bg-surface-secondary px-2 text-label-sm text-content-secondary">
              {t(hrPaymentModeKey(display.paymentMode))}
            </span>
            <span className="inline-flex h-5 items-center rounded-full bg-surface-secondary px-2 text-label-sm text-content-secondary">
              {t('hr.payroll.version', { n: display.version })}
            </span>
            {display.excluded ? (
              <span className="inline-flex h-5 items-center rounded-full bg-caution-soft px-2 text-label-sm text-caution-strong">
                {t('hr.payroll.excluded')}
              </span>
            ) : null}
          </div>

          {(versionHistory?.length ?? 0) > 0 ? (
            <div className="flex flex-wrap gap-1">
              <Button
                type="button"
                size="sm"
                variant={viewVersion == null ? 'secondary' : 'outline'}
                onClick={() => setViewVersion(null)}
              >
                {t('hr.payroll.version', { n: line.version })}
              </Button>
              {versionHistory!.map((v) => (
                <Button
                  key={v.id}
                  type="button"
                  size="sm"
                  variant={viewVersion?.id === v.id ? 'secondary' : 'outline'}
                  onClick={() => setViewVersion(v)}
                >
                  {t('hr.payroll.version', { n: v.version })}
                </Button>
              ))}
            </div>
          ) : null}

          <div className="rounded-lg border border-surface-border bg-surface-1 p-3">
            <p className="text-body-md font-medium text-content">{companyName}</p>
            <p className="mt-0.5 text-body-sm text-content-secondary">
              {t('hr.payslip.period', { period: periodLabel })}
            </p>
            <div className="mt-3 grid gap-1 text-body-sm">
              <p className="font-medium text-content">{display.employeeName}</p>
              <p className="text-content-secondary">
                {t('hr.payslip.cin')}: {display.profile.cinMasked}
              </p>
              {!isPrestataire ? (
                <p className="text-content-secondary">
                  {t('hr.payslip.cnss')}: {display.profile.cnssMasked}
                </p>
              ) : null}
              {isPrestataire && display.fiscalId ? (
                <p className="text-content-secondary">
                  {t('hr.payslip.fiscalId')}: {display.fiscalId}
                </p>
              ) : null}
              {isPrestataire && display.invoiceRef ? (
                <p className="text-content-secondary">
                  {t('hr.payslip.invoiceRef')}: {display.invoiceRef}
                </p>
              ) : null}
              <p className="text-content-secondary">
                {t('hr.payslip.job')}: {display.jobTitle} · {t(hrContractKey(display.contractType))}
              </p>
              <p className="text-content-secondary">
                {t('hr.payslip.category')}: {display.profile.category} ·{' '}
                {t('hr.payslip.regime', { hours: display.profile.workRegimeHours })}
              </p>
              <p className="text-content-secondary">
                {t('hr.payslip.entry')}: {formatHrDate(display.startDate)}
              </p>
            </div>
          </div>

          {editable && !viewVersion ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setEditing((v) => !v)}
              >
                {t('hr.payslip.edit')}
              </Button>
              {onSave ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void onSave(line.id, { excluded: !line.excluded }).then(() =>
                      toast.success(t('hr.payroll.editSaved')),
                    )
                  }
                >
                  {line.excluded ? t('hr.payslip.include') : t('hr.payslip.exclude')}
                </Button>
              ) : null}
            </div>
          ) : null}

          {editing && editable && !viewVersion ? (
            <div className="space-y-3 rounded-lg border border-surface-border p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <HrField label={t('hr.payslip.daysWorked')}>
                  <input className={hrInputClass()} value={daysWorked} onChange={(e) => setDaysWorked(e.target.value)} />
                </HrField>
                <HrField label={t('hr.payslip.absences')}>
                  <input className={hrInputClass()} value={absenceDays} onChange={(e) => setAbsenceDays(e.target.value)} />
                </HrField>
                <HrField label={t('hr.payslip.unpaidAbsence')}>
                  <input className={hrInputClass()} value={unpaidAbsence} onChange={(e) => setUnpaidAbsence(e.target.value)} />
                </HrField>
                <HrField label={t('hr.payslip.overtimeHours')}>
                  <input className={hrInputClass()} value={overtime} onChange={(e) => setOvertime(e.target.value)} />
                </HrField>
                <HrField label={t('hr.payslip.exceptional')}>
                  <input className={hrInputClass()} value={exceptional} onChange={(e) => setExceptional(e.target.value)} />
                </HrField>
                <HrField label={t('hr.payslip.variablePrimes')}>
                  <input className={hrInputClass()} value={variablePrimes} onChange={(e) => setVariablePrimes(e.target.value)} />
                </HrField>
                <HrField label={t('hr.payslip.advances')}>
                  <input className={hrInputClass()} value={advances} onChange={(e) => setAdvances(e.target.value)} />
                </HrField>
                <HrField label={t('hr.payslip.loans')}>
                  <input className={hrInputClass()} value={loan} onChange={(e) => setLoan(e.target.value)} />
                </HrField>
                <HrField label={t('hr.payslip.paymentMode')}>
                  <select
                    className={hrInputClass()}
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as HrPaymentMode)}
                  >
                    <option value="TRANSFER">{t('hr.payroll.mode.TRANSFER')}</option>
                    <option value="CASH">{t('hr.payroll.mode.CASH')}</option>
                    <option value="CHEQUE">{t('hr.payroll.mode.CHEQUE')}</option>
                  </select>
                </HrField>
                {isPrestataire ? (
                  <HrField label={t('hr.payslip.invoiceRef')}>
                    <input className={hrInputClass()} value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} />
                  </HrField>
                ) : null}
              </div>
              <p className="text-label-sm font-medium text-content-secondary">{t('hr.payslip.manualLine')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <HrField label={t('hr.payslip.manualLabel')}>
                  <input className={hrInputClass()} value={manualLabel} onChange={(e) => setManualLabel(e.target.value)} />
                </HrField>
                <HrField label={t('hr.payslip.manualKind')}>
                  <select
                    className={hrInputClass()}
                    value={manualKind}
                    onChange={(e) => setManualKind(e.target.value as 'GAIN' | 'RETENUE')}
                  >
                    <option value="GAIN">{t('hr.payslip.manualKind.GAIN')}</option>
                    <option value="RETENUE">{t('hr.payslip.manualKind.RETENUE')}</option>
                  </select>
                </HrField>
                <HrField label={t('hr.payslip.manualAmount')}>
                  <input className={hrInputClass()} value={manualAmount} onChange={(e) => setManualAmount(e.target.value)} />
                </HrField>
                <div className="flex items-end gap-3 pb-1">
                  <label className="flex items-center gap-2 text-body-sm">
                    <input type="checkbox" checked={manualCnss} onChange={(e) => setManualCnss(e.target.checked)} />
                    {t('hr.payslip.cnssSubject')}
                  </label>
                  <label className="flex items-center gap-2 text-body-sm">
                    <input type="checkbox" checked={manualTaxable} onChange={(e) => setManualTaxable(e.target.checked)} />
                    {t('hr.payslip.taxableFlag')}
                  </label>
                </div>
              </div>
              <Button type="button" disabled={saving} onClick={() => void handleSave()}>
                {t('hr.payslip.saveEdit')}
              </Button>
            </div>
          ) : null}

          <section>
            <h3 className="mb-1 text-label-sm font-medium uppercase tracking-wide text-content-secondary">
              {isPrestataire ? t('hr.payslip.honoraires') : t('hr.payslip.earnings')}
            </h3>
            <div className="rounded-lg border border-surface-border px-3 py-1">
              {display.linesJson
                .filter((l) => l.kind === 'GAIN')
                .map((l) => (
                  <Row key={`${l.code}-${l.label}`} label={l.label} value={money(t, l.amount)} />
                ))}
              {!isPrestataire ? (
                <>
                  <Row label={t('hr.payslip.gross')} value={money(t, display.grossMillimes)} strong />
                  <Row label={t('hr.payslip.taxable')} value={money(t, display.taxableMillimes)} />
                </>
              ) : (
                <Row label={t('hr.payslip.gross')} value={money(t, display.grossMillimes)} strong />
              )}
            </div>
          </section>

          <section>
            <h3 className="mb-1 text-label-sm font-medium uppercase tracking-wide text-content-secondary">
              {t('hr.payslip.deductions')}
            </h3>
            <div className="rounded-lg border border-surface-border px-3 py-1">
              {display.linesJson
                .filter((l) => l.kind === 'RETENUE')
                .map((l) => (
                  <Row
                    key={`${l.code}-${l.label}`}
                    label={l.label}
                    value={money(t, Math.abs(l.amount))}
                  />
                ))}
              {!isPrestataire ? (
                <>
                  <Row label={t('hr.payslip.cnssEmployee')} value={money(t, display.cnssEmployeeMillimes)} />
                  <Row label={t('hr.payslip.irpp')} value={money(t, display.irppMillimes)} />
                  <Row label={t('hr.payslip.css')} value={money(t, display.cssMillimes)} />
                </>
              ) : display.feeWithholdingMillimes > 0 ? (
                <Row
                  label={t('hr.payslip.feeWithholding')}
                  value={money(t, display.feeWithholdingMillimes)}
                />
              ) : null}
              {display.advancesMillimes > 0 ? (
                <Row label={t('hr.payslip.advances')} value={money(t, display.advancesMillimes)} />
              ) : null}
              {display.loanRepayMillimes > 0 ? (
                <Row label={t('hr.payslip.loans')} value={money(t, display.loanRepayMillimes)} />
              ) : null}
              <Row label={t('hr.payslip.net')} value={money(t, display.netMillimes)} strong />
            </div>
          </section>

          {!isPrestataire ? (
            <section>
              <h3 className="mb-1 text-label-sm font-medium uppercase tracking-wide text-content-secondary">
                {t('hr.payslip.employerCharges')}
              </h3>
              <div className="rounded-lg border border-dashed border-surface-border px-3 py-1">
                <Row label={t('hr.payslip.cnssEmployer')} value={money(t, display.cnssEmployerMillimes)} />
                <Row
                  label={t('hr.payslip.accident')}
                  value={money(t, display.workplaceAccidentMillimes)}
                />
                <Row label={t('hr.payslip.tfp')} value={money(t, display.tfpMillimes)} />
                <Row label={t('hr.payslip.foprolos')} value={money(t, display.foprolosMillimes)} />
                <Row
                  label={t('hr.payslip.employerTotal')}
                  value={money(t, display.employerChargesMillimes)}
                  strong
                />
              </div>
            </section>
          ) : null}

          {showAccountantHint ? (
            <p className="text-body-sm text-caution-strong">{t('hr.payRegime.accountantHint')}</p>
          ) : null}

          {display.paymentMode === 'CASH' ? (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() =>
                openCashReceiptPdf({
                  title: t('hr.payroll.cashReceipt'),
                  companyName,
                  periodLabel,
                  line: display,
                })
              }
            >
              <Download className="size-3.5" aria-hidden />
              {t('hr.payroll.cashReceipt')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => toast.success(t('hr.payroll.phase2Tooltip'))}
            >
              <Download className="size-3.5" aria-hidden />
              {t('hr.payslip.downloadPdf')}
            </Button>
          )}
        </ModalBody>
      </SheetContent>
    </Sheet>
  )
}
