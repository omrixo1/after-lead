import { useState } from 'react'

import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'

type ArrayDialogProps = {
  onConfirm: (opts: { count: number; spacingM: number }) => void
  onClose: () => void
  defaultSpacing?: number
}

export function ArrayDialog({ open, ...props }: ArrayDialogProps & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && props.onClose()}>
      <DialogContent
        overlayClassName="z-[55]"
        className="z-[55] max-w-sm border-[var(--settings-border)] bg-[var(--card-bg)] p-5"
      >
        <ArrayForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

function ArrayForm({ onConfirm, onClose, defaultSpacing = 1.2 }: ArrayDialogProps) {
  const { t } = useI18n()
  const [count, setCount] = useState(3)
  const [spacing, setSpacing] = useState(defaultSpacing)
  return (
    <>
      <DialogTitle className="text-[15px] font-semibold tracking-normal text-[var(--settings-title)]">
        {t('wms.layout.arrayTitle')}
      </DialogTitle>
      <DialogDescription className="mt-1 text-[12px] text-[var(--settings-body)]">{t('wms.layout.arrayBody')}</DialogDescription>
      <label className="mt-4 block text-[12px] text-[var(--settings-body)]">
        {t('wms.layout.copies')}
        <input
          type="number"
          min={1}
          max={40}
          value={count}
          onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
          className="mt-1 h-9 w-full rounded-md border border-[var(--settings-border)] px-2 text-[13px]"
        />
      </label>
      <label className="mt-3 block text-[12px] text-[var(--settings-body)]">
        {t('wms.layout.spacingM')}
        <input
          type="number"
          min={0.5}
          step={0.1}
          value={spacing}
          onChange={(e) => setSpacing(Math.max(0.5, Number(e.target.value) || 0.5))}
          className="mt-1 h-9 w-full rounded-md border border-[var(--settings-border)] px-2 text-[13px]"
        />
      </label>
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t('wms.layout.cancel')}
        </Button>
        <Button type="button" onClick={() => onConfirm({ count, spacingM: spacing })}>
          {t('wms.layout.create')}
        </Button>
      </div>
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
