import { useEffect, useState } from 'react'
import { ConfirmDialog, Input } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'

const TYPE_CONFIRM_AFTER = 50

export function LeadImportUndoConfirm({
  open,
  campaign,
  count,
  loading,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  campaign: string
  count: number
  loading?: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  const { t } = useI18n()
  const [typed, setTyped] = useState('')
  const needsType = count > TYPE_CONFIRM_AFTER
  const expected = String(count)

  useEffect(() => {
    if (open) setTyped('')
  }, [open, count])

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('leads.undoTitle')}
      description={t('leads.undoBody', { count, campaign })}
      tone="danger"
      confirmLabel={t('leads.deleteUntouched')}
      cancelLabel={t('common.cancel')}
      loading={loading}
      confirmDisabled={needsType && typed.trim() !== expected}
      onConfirm={onConfirm}
    >
      {needsType ? (
        <label className="flex flex-col gap-1 text-body-sm">
          {t('leads.undoTypeCount', { count })}
          <Input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            inputMode="numeric"
            autoComplete="off"
          />
        </label>
      ) : null}
    </ConfirmDialog>
  )
}
