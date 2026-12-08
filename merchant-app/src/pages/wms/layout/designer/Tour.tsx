import { useState } from 'react'

import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  WizardProgress,
  WizardStep,
} from '@afterlead/ui'

import { useI18n, type MessageKey } from '@/lib/i18n'
import { storageGet, storageSet } from '@/lib/storage'

const STEPS: { title: MessageKey; body: MessageKey }[] = [
  { title: 'wms.layout.tour.select.title', body: 'wms.layout.tour.select.body' },
  { title: 'wms.layout.tour.move.title', body: 'wms.layout.tour.move.body' },
  { title: 'wms.layout.tour.rotate.title', body: 'wms.layout.tour.rotate.body' },
  { title: 'wms.layout.tour.vertex.title', body: 'wms.layout.tour.vertex.body' },
  { title: 'wms.layout.tour.publish.title', body: 'wms.layout.tour.publish.body' },
]

export function shouldShowTour(): boolean {
  try {
    return storageGet('wmsDesignerTour') !== '1'
  } catch {
    return false
  }
}

export function markTourDone() {
  try {
    storageSet('wmsDesignerTour', '1')
  } catch {
    /* ignore */
  }
}

export function DesignerTour({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onOpenChange={(next) => !next && onClose()}>
      <ModalContent
        size="md"
        overlayClassName="z-[60] bg-black/35"
        className="z-[60] border-[var(--settings-border)] bg-[var(--card-bg)] shadow-2xl"
      >
        <TourSteps onClose={onClose} />
      </ModalContent>
    </Modal>
  )
}

function TourSteps({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  const current = STEPS[step]!
  return (
    <>
      <ModalBody className="gap-0 pb-0">
        <WizardProgress
          value={step + 1}
          total={STEPS.length}
          segments
          className="mb-3"
          trackClassName="bg-[var(--settings-hover)]"
          fillClassName="bg-[var(--brand-accent,#f05a28)]"
        />
        <WizardStep stepKey={step} index={step}>
          <p className="text-body-xs text-[var(--settings-nav-group)]">
            {t('wms.layout.wizard.stepOf', { n: step + 1, total: STEPS.length })}
          </p>
          <ModalHeader
            className="border-0 px-0 pb-0 pt-2"
            title={t(current.title)}
            description={t(current.body)}
          />
        </WizardStep>
        <div className="mt-5 flex justify-between gap-2 pb-1">
          <button
            type="button"
            className="text-button text-[var(--settings-body)]"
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
      </ModalBody>
    </>
  )
}