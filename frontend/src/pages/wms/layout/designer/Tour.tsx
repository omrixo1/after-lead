import { useState } from 'react'

import { Button } from '@afterlead/ui'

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

export function DesignerTour({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  const current = STEPS[step]!
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/35 p-6 sm:items-center">
      <div className="w-full max-w-md rounded-2xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-5 shadow-2xl">
        <p className="text-[11px] font-medium text-[var(--settings-nav-group)]">
          {t('wms.layout.wizard.stepOf', { n: step + 1, total: STEPS.length })}
        </p>
        <p className="mt-1 text-[16px] font-semibold text-[var(--settings-title)]">{t(current.title)}</p>
        <p className="mt-2 text-[13px] text-[var(--settings-body)]">{t(current.body)}</p>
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
      </div>
    </div>
  )
}
