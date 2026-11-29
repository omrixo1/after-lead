import { useState } from 'react'

import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, WizardProgress, WizardStep } from '@afterlead/ui'

import { useI18n, type MessageKey } from '@/lib/i18n'

const STEPS: { title: MessageKey; body: MessageKey }[] = [
  { title: 'wms.layout.tour.select.title', body: 'wms.layout.tour.select.body' },
  { title: 'wms.layout.tour.move.title', body: 'wms.layout.tour.move.body' },
  { title: 'wms.layout.tour.rotate.title', body: 'wms.layout.tour.rotate.body' },
  { title: 'wms.layout.tour.vertex.title', body: 'wms.layout.tour.vertex.body' },
  { title: 'wms.layout.tour.publish.title', body: 'wms.layout.tour.publish.body' },
]

const KEY = 'wms-designer-tour-v1'

export function shouldShowTour(): boolean {
  try {
    return localStorage.getItem(KEY) !== '1'
  } catch {
    return false
  }
}

export function markTourDone() {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    /* ignore */
  }
}

export function DesignerTour({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        overlayClassName="z-[60] bg-black/35"
        className="z-[60] max-w-md border-[var(--settings-border)] bg-[var(--card-bg)] p-5 shadow-2xl"
      >
        <TourSteps onClose={onClose} />
      </DialogContent>
    </Dialog>
  )
}

function TourSteps({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  const current = STEPS[step]!
  return (
    <>
      <WizardProgress
        value={step + 1}
        total={STEPS.length}
        segments
        className="mb-3"
        trackClassName="bg-[var(--settings-hover)]"
        fillClassName="bg-[var(--brand-accent,#f05a28)]"
      />
      <WizardStep stepKey={step} index={step}>
        <p className="text-[11px] font-medium text-[var(--settings-nav-group)]">
          {t('wms.layout.wizard.stepOf', { n: step + 1, total: STEPS.length })}
        </p>
        <DialogTitle className="mt-1 text-[16px] font-semibold tracking-normal text-[var(--settings-title)]">
          {t(current.title)}
        </DialogTitle>
        <DialogDescription className="mt-2 text-[13px] text-[var(--settings-body)]">{t(current.body)}</DialogDescription>
      </WizardStep>
      <div className="mt-5 flex justify-between gap-2">
        <button
          type="button"
          className="text-[12px] text-[var(--settings-body)]"
          onClick={() => {
            markTourDone()
            onClose()
          }}
        >
          {t('wms.layout.tour.skip')}
        </button>
        <div className="flex gap-2">
          {step > 0 ? (
            <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
              {t('wms.layout.tour.back')}
            </Button>
          ) : null}
          {step < STEPS.length - 1 ? (
            <Button type="button" onClick={() => setStep(step + 1)}>
              {t('wms.layout.tour.next')}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => {
                markTourDone()
                onClose()
              }}
            >
              {t('wms.layout.tour.start')}
            </Button>
          )}
        </div>
      </div>
    </>
  )
}
