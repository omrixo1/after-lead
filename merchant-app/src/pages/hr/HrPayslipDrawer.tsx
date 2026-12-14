import { useEffect, useState, type ReactNode } from 'react'
import { Download, X } from 'lucide-react'
import { Avatar, Button, toast } from '@afterlead/ui'

import { Button as UiButton, IconButton } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useBelow900 } from '@/components/layout/use-breakpoint'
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

const SHEET_POS = 'top-2 bottom-2 end-2 right-2 h-auto max-h-[calc(100%-1rem)]'
const SHEET_SIZE =
  'w-[clamp(640px,62vw,920px)] max-w-none sm:max-w-none max-[899px]:inset-x-2 max-[899px]:right-2 max-[899px]:left-2 max-[899px]:w-auto'
const SHEET_LOOK =
  'rounded-2xl border-0 bg-surface-secondary p-0 data-[state=open]:[animation-duration:280ms] data-[state=closed]:[animation-duration:220ms] dark:bg-surface-secondary'
const SHEET_SHADOW =
  'shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_24px_60px_-12px_rgba(0,0,0,0.35)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_24px_60px_-12px_rgba(0,0,0,0.55)]'
const OVERLAY_CLASS =
  'bg-[rgba(20,20,20,0.28)] backdrop-blur-none supports-backdrop-filter:backdrop-blur-none dark:bg-black/50'
const MOBILE_SHEET =
  'inset-x-0 bottom-0 top-2 h-auto max-h-[calc(100%-0.5rem)] w-full max-w-none rounded-t-2xl rounded-b-none border-0'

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

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-surface-border-subtle bg-card p-3 shadow-card">
      <h3 className="mb-1 text-label-sm font-medium uppercase tracking-wide text-content-secondary">
        {title}
      </h3>
      {children}
    </section>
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
  onMarkPaid,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  line: HrPayslipLine | null
  companyName: string
  periodLabel: string
  editable?: boolean
  versionHistory?: HrPayslipLine[]
  onSave?: (payslipId: string, patch: PatchHrPayslipInput) => Promise<void>
  onMarkPaid?: (
    payslipId: string,
    input: { paidAt: string; paymentMode: HrPaymentMode; chequeNumber?: string | null },
  ) => Promise<void> | void
}) {
  const { t } = useI18n()
  const narrow = useBelow900()
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [paying, setPaying] = useState(false)
  const [payFormOpen, setPayFormOpen] = useState(false)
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
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10))
  const [payMode, setPayMode] = useState<HrPaymentMode>('TRANSFER')
  const [chequeNumber, setChequeNumber] = useState('')

  useEffect(() => {
    if (!line) return
    setEditing(false)
    setPayFormOpen(false)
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
    setPayMode(line.paymentMode)
    setInvoiceRef(line.invoiceRef ?? '')
    setChequeNumber(line.chequeNumber ?? '')
    setPaidAt(new Date().toISOString().slice(0, 10))
    setManualLabel('')
    setManualAmount('')
  }, [line])

  if (!line) return null
  const display = viewVersion ?? line
  const isPrestataire = display.payRegime === 'PRESTATAIRE'
  const showAccountantHint = display.payRegime === 'CIVP' || display.payRegime === 'STAGE'
  const gains = display.linesJson.filter((l) => l.kind === 'GAIN')
  const retenues = display.linesJson.filter((l) => l.kind === 'RETENUE')
  const patronales = display.linesJson.filter((l) => l.kind === 'PATRONAL')
  const readOnly = Boolean(viewVersion) || !editable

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

  function downloadPdf() {
    if (display.paymentMode === 'CASH') {
      openCashReceiptPdf({
        title: t('hr.payroll.cashReceipt'),
        companyName,
        periodLabel,
        line: display,
      })
      return
    }
    toast.success(t('hr.payroll.phase2Tooltip'))
  }

  async function confirmMarkPaid() {
    if (!onMarkPaid || !line) return
    if (payMode === 'CHEQUE' && !chequeNumber.trim()) {
      toast.error(t('hr.payroll.chequeNumber'))
      return
    }
    setPaying(true)
    try {
      await onMarkPaid(line.id, {
        paidAt: new Date(paidAt).toISOString(),
        paymentMode: payMode,
        chequeNumber: payMode === 'CHEQUE' ? chequeNumber.trim() : null,
      })
      setPayFormOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('hr.payroll.error'))
    } finally {
      setPaying(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={narrow ? 'bottom' : 'right'}
        showCloseButton={false}
        overlayClassName={OVERLAY_CLASS}
        className={cn(
          'flex flex-col gap-0 overflow-hidden',
          narrow ? MOBILE_SHEET : cn(SHEET_POS, SHEET_SIZE),
          SHEET_LOOK,
          SHEET_SHADOW,
        )}
      >
        <header className="shrink-0 border-b border-surface-border-subtle bg-card px-4 pb-3 pt-3.5 sm:px-6">
          <div className="flex items-start gap-2.5">
            <Avatar name={display.employeeName} size="lg" className="!size-10 [&_*]:!size-10" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {/* typography-ignore — order-drawer sheet title size (20 px semibold) */}
                <h2 className="text-[20px] font-semibold tracking-tight text-content">
                  {display.employeeName}
                </h2>
                <HrPayRegimeBadge regime={display.payRegime} />
                <span className="inline-flex h-[22px] items-center rounded-md bg-surface-secondary px-2 text-body-xs font-medium text-content-secondary">
                  {t(hrPaymentModeKey(display.paymentMode))}
                </span>
                <span className="inline-flex h-[22px] items-center rounded-md bg-surface-secondary px-2 text-body-xs font-medium text-content-secondary">
                  {t('hr.payroll.version', { n: display.version })}
                </span>
                {display.excluded ? (
                  <span className="inline-flex h-[22px] items-center rounded-md bg-caution-soft px-2 text-body-xs font-medium text-caution-strong">
                    {t('hr.payroll.excluded')}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-body-sm text-content-secondary">
                {companyName} · {t('hr.payslip.period', { period: periodLabel })}
              </p>
            </div>
            <IconButton
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-[30px] rounded-lg"
              icon={<X className="size-4" />}
              label={t('common.close')}
              onClick={() => onOpenChange(false)}
            />
          </div>

          {(versionHistory?.length ?? 0) > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1">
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
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6">
          {line.lastRecalc && line.lastRecalc.beforeNet !== line.lastRecalc.afterNet ? (
            <p className="rounded-xl bg-caution-soft px-3 py-2 text-body-sm text-caution-strong">
              {t('hr.payroll.recalcBanner', {
                before: millimesToLabel(line.lastRecalc.beforeNet),
                after: millimesToLabel(line.lastRecalc.afterNet),
              })}
            </p>
          ) : null}

          <Card title={t('hr.payslip.title')}>
            <div className="grid gap-1 text-body-sm">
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
          </Card>

          {editing && !readOnly ? (
            <Card title={t('hr.payslip.edit')}>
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
              <p className="mt-3 text-label-sm font-medium text-content-secondary">
                {t('hr.payslip.manualLine')}
              </p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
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
              <div className="mt-3">
                <UiButton type="button" className="rounded-full" disabled={saving} onClick={() => void handleSave()}>
                  {t('hr.payslip.saveEdit')}
                </UiButton>
              </div>
            </Card>
          ) : null}

          <Card title={isPrestataire ? t('hr.payslip.honoraires') : t('hr.payslip.earnings')}>
            {gains.map((l) => (
              <Row key={l.code} label={l.label} value={money(t, l.amount)} />
            ))}
            <Row label={t('hr.payslip.gross')} value={money(t, display.grossMillimes)} strong />
            {!isPrestataire ? (
              <Row label={t('hr.payslip.taxable')} value={money(t, display.taxableMillimes)} />
            ) : null}
          </Card>

          <Card title={t('hr.payslip.deductions')}>
            {retenues.map((l) => (
              <Row key={l.code} label={l.label} value={money(t, Math.abs(l.amount))} />
            ))}
            <Row label={t('hr.payslip.net')} value={money(t, display.netMillimes)} strong />
          </Card>

          {patronales.length > 0 ? (
            <Card title={t('hr.payslip.employerCharges')}>
              {patronales.map((l) => (
                <Row key={l.code} label={l.label} value={money(t, l.amount)} />
              ))}
              <Row
                label={t('hr.payslip.employerTotal')}
                value={money(t, display.employerChargesMillimes)}
                strong
              />
            </Card>
          ) : null}

          {showAccountantHint ? (
            <p className="text-body-sm text-caution-strong">{t('hr.payRegime.accountantHint')}</p>
          ) : null}
        </div>

        {payFormOpen && onMarkPaid && line.status !== 'PAID' && !line.excluded ? (
          <div className="shrink-0 space-y-3 border-t border-surface-border-subtle bg-card px-4 py-3 sm:px-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <HrField label={t('hr.payroll.paidDate')}>
                <input
                  type="date"
                  className={hrInputClass()}
                  value={paidAt}
                  onChange={(e) => setPaidAt(e.target.value)}
                />
              </HrField>
              <HrField label={t('hr.payroll.paymentMode')}>
                <select
                  className={hrInputClass()}
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as HrPaymentMode)}
                >
                  <option value="TRANSFER">{t('hr.payroll.mode.TRANSFER')}</option>
                  <option value="CASH">{t('hr.payroll.mode.CASH')}</option>
                  <option value="CHEQUE">{t('hr.payroll.mode.CHEQUE')}</option>
                </select>
              </HrField>
              {payMode === 'CHEQUE' ? (
                <HrField label={t('hr.payroll.chequeNumber')} className="sm:col-span-2">
                  <input
                    className={hrInputClass()}
                    value={chequeNumber}
                    onChange={(e) => setChequeNumber(e.target.value)}
                  />
                </HrField>
              ) : null}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <UiButton
                type="button"
                variant="secondary"
                className="rounded-full"
                onClick={() => setPayFormOpen(false)}
              >
                {t('hr.payroll.cancel')}
              </UiButton>
              <UiButton
                type="button"
                className="rounded-full"
                disabled={paying}
                onClick={() => void confirmMarkPaid()}
              >
                {t('hr.payroll.action.payPerson')}
              </UiButton>
            </div>
          </div>
        ) : null}

        <footer className="flex h-auto min-h-14 shrink-0 flex-wrap items-center gap-2 border-t border-surface-border-subtle bg-card px-4 py-3 sm:px-6">
          {!readOnly ? (
            <UiButton
              type="button"
              variant="secondary"
              className="rounded-full"
              onClick={() => setEditing((v) => !v)}
            >
              {t('hr.payslip.edit')}
            </UiButton>
          ) : null}
          {!readOnly && onSave ? (
            <UiButton
              type="button"
              variant="secondary"
              className="rounded-full"
              onClick={() =>
                void onSave(line.id, { excluded: !line.excluded }).then(() =>
                  toast.success(t('hr.payroll.editSaved')),
                )
              }
            >
              {line.excluded ? t('hr.payslip.include') : t('hr.payslip.exclude')}
            </UiButton>
          ) : null}
          <div className="flex-1" />
          <UiButton type="button" variant="secondary" className="rounded-full" onClick={downloadPdf}>
            <Download className="size-3.5" aria-hidden />
            {t('hr.payslip.downloadPdf')}
          </UiButton>
          {onMarkPaid && line.status !== 'PAID' && !line.excluded ? (
            <UiButton
              type="button"
              className="rounded-full"
              onClick={() => setPayFormOpen(true)}
            >
              {t('hr.payroll.action.payPerson')}
            </UiButton>
          ) : null}
        </footer>
      </SheetContent>
    </Sheet>
  )
}
