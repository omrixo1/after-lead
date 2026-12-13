import { Download } from 'lucide-react'
import { Button, toast } from '@afterlead/ui'

import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { formatHrDate, hrContractKey, millimesToLabel } from '@/lib/hr-format'
import type { HrPayslipLine } from '@/lib/hr-types'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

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
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  line: HrPayslipLine | null
  companyName: string
  periodLabel: string
}) {
  const { t } = useI18n()
  if (!line) return null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent showCloseButton={false} className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <ModalHeader title={t('hr.payslip.title')} onClose={() => onOpenChange(false)} />
        <ModalBody className="space-y-5 overflow-y-auto">
          <div className="rounded-lg border border-surface-border bg-surface-1 p-3">
            <p className="text-body-md font-medium text-content">{companyName}</p>
            <p className="mt-0.5 text-body-sm text-content-secondary">
              {t('hr.payslip.period', { period: periodLabel })}
            </p>
            <div className="mt-3 grid gap-1 text-body-sm">
              <p className="font-medium text-content">{line.employeeName}</p>
              <p className="text-content-secondary">
                {t('hr.payslip.cin')}: {line.profile.cinMasked}
              </p>
              <p className="text-content-secondary">
                {t('hr.payslip.cnss')}: {line.profile.cnssMasked}
              </p>
              <p className="text-content-secondary">
                {t('hr.payslip.job')}: {line.jobTitle} · {t(hrContractKey(line.contractType))}
              </p>
              <p className="text-content-secondary">
                {t('hr.payslip.category')}: {line.profile.category} ·{' '}
                {t('hr.payslip.regime', { hours: line.profile.workRegimeHours })}
              </p>
              <p className="text-content-secondary">
                {t('hr.payslip.entry')}: {formatHrDate(line.startDate)}
              </p>
            </div>
          </div>

          <section>
            <h3 className="mb-1 text-label-sm font-medium uppercase tracking-wide text-content-secondary">
              {t('hr.payslip.earnings')}
            </h3>
            <div className="rounded-lg border border-surface-border px-3 py-1">
              <Row label={t('hr.payslip.base')} value={money(t, line.baseSalaryMillimes)} />
              <Row label={t('hr.payslip.transport')} value={money(t, line.transportMillimes)} />
              {line.presenceMillimes > 0 ? (
                <Row label={t('hr.payslip.presence')} value={money(t, line.presenceMillimes)} />
              ) : null}
              {line.overtimeMillimes > 0 ? (
                <Row label={t('hr.payslip.overtime')} value={money(t, line.overtimeMillimes)} />
              ) : null}
              {line.variablePrimesMillimes > 0 ? (
                <Row
                  label={t('hr.payslip.variablePrimes')}
                  value={money(t, line.variablePrimesMillimes)}
                />
              ) : null}
              {line.exceptionalBonusMillimes > 0 ? (
                <Row
                  label={t('hr.payslip.exceptional')}
                  value={money(t, line.exceptionalBonusMillimes)}
                />
              ) : null}
              <Row label={t('hr.payslip.gross')} value={money(t, line.grossMillimes)} strong />
              <Row label={t('hr.payslip.taxable')} value={money(t, line.taxableMillimes)} />
            </div>
          </section>

          <section>
            <h3 className="mb-1 text-label-sm font-medium uppercase tracking-wide text-content-secondary">
              {t('hr.payslip.deductions')}
            </h3>
            <div className="rounded-lg border border-surface-border px-3 py-1">
              <Row label={t('hr.payslip.cnssEmployee')} value={money(t, line.cnssEmployeeMillimes)} />
              <Row label={t('hr.payslip.irpp')} value={money(t, line.irppMillimes)} />
              <Row label={t('hr.payslip.css')} value={money(t, line.cssMillimes)} />
              {line.advancesMillimes > 0 ? (
                <Row label={t('hr.payslip.advances')} value={money(t, line.advancesMillimes)} />
              ) : null}
              {line.loanRepayMillimes > 0 ? (
                <Row label={t('hr.payslip.loans')} value={money(t, line.loanRepayMillimes)} />
              ) : null}
              {line.unpaidAbsenceMillimes > 0 ? (
                <Row
                  label={t('hr.payslip.unpaidAbsence')}
                  value={money(t, line.unpaidAbsenceMillimes)}
                />
              ) : null}
              <Row
                label={t('hr.payslip.statutoryNet')}
                value={money(t, line.statutoryNetMillimes)}
              />
              <Row label={t('hr.payslip.net')} value={money(t, line.netMillimes)} strong />
            </div>
          </section>

          <section>
            <h3 className="mb-1 text-label-sm font-medium uppercase tracking-wide text-content-secondary">
              {t('hr.payslip.employerCharges')}
            </h3>
            <div className="rounded-lg border border-dashed border-surface-border px-3 py-1">
              <Row label={t('hr.payslip.cnssEmployer')} value={money(t, line.cnssEmployerMillimes)} />
              <Row
                label={t('hr.payslip.accident')}
                value={money(t, line.workplaceAccidentMillimes)}
              />
              <Row label={t('hr.payslip.tfp')} value={money(t, line.tfpMillimes)} />
              <Row label={t('hr.payslip.foprolos')} value={money(t, line.foprolosMillimes)} />
              <Row
                label={t('hr.payslip.employerTotal')}
                value={money(t, line.employerChargesMillimes)}
                strong
              />
            </div>
          </section>

          {line.parameterSnapshot.status === 'PENDING_ACCOUNTANT' ? (
            <p className="text-body-sm text-caution-strong">
              {t('hr.payslip.paramsDisclaimer', { disclaimer: line.parameterSnapshot.disclaimer })}
            </p>
          ) : null}

          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={() => toast.success(t('hr.payroll.phase2Tooltip'))}
          >
            <Download className="size-3.5" aria-hidden />
            {t('hr.payslip.downloadPdf')}
          </Button>
        </ModalBody>
      </SheetContent>
    </Sheet>
  )
}
