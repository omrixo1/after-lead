import { useState } from 'react'

import { Dialog, Input, ModalBody, ModalContent, ModalFieldLabel, ModalFooter, ModalHeader } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'

type ArrayDialogProps = {
  onConfirm: (opts: { count: number; spacingM: number }) => void
  onClose: () => void
  defaultSpacing?: number
}

export function ArrayDialog({ open, ...props }: ArrayDialogProps & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && props.onClose()}>
      <ModalContent overlayClassName="z-[55]" className="z-[55] border-[var(--settings-border)] bg-[var(--card-bg)]" size="sm">
        <ArrayForm {...props} />
      </ModalContent>
    </Dialog>
  )
}

function ArrayForm({ onConfirm, onClose, defaultSpacing = 1.2 }: ArrayDialogProps) {
  const { t } = useI18n()
  const [count, setCount] = useState(3)
  const [spacing, setSpacing] = useState(defaultSpacing)
  return (
    <>
      <ModalHeader
        className="[&_[data-slot=dialog-title]]:text-[var(--settings-title)] [&_[data-slot=dialog-description]]:text-[var(--settings-body)]"
        title={t('wms.layout.arrayTitle')}
        description={t('wms.layout.arrayBody')}
        onClose={onClose}
      />
      <ModalBody>
        <div>
          <ModalFieldLabel htmlFor="array-copies">{t('wms.layout.copies')}</ModalFieldLabel>
          <Input
            id="array-copies"
            type="number"
            min={1}
            max={40}
            value={count}
            onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
          />
        </div>
        <div>
          <ModalFieldLabel htmlFor="array-spacing">{t('wms.layout.spacingM')}</ModalFieldLabel>
          <Input
            id="array-spacing"
            type="number"
            min={0.5}
            step={0.1}
            value={spacing}
            onChange={(e) => setSpacing(Math.max(0.5, Number(e.target.value) || 0.5))}
          />
        </div>
      </ModalBody>
      <ModalFooter
        cancelLabel={t('wms.layout.cancel')}
        onCancel={onClose}
        confirmLabel={t('wms.layout.create')}
        onConfirm={() => onConfirm({ count, spacingM: spacing })}
      />
    </>
  )
}

export function nextAisleLetter(letter: string, offset: number): string {
  const base = (letter || 'A').toUpperCase()
  const code = base.charCodeAt(0)
  if (code >= 65 && code <= 90) {
    return String.fromCharCode(65 + ((code - 65 + offset) % 26))
  }
  return `${base}${offset + 1}`
}