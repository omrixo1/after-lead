import { useState } from 'react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/lib/i18n'
import { closeHandout, type HandoutDetail } from '@/lib/wms-handout-api'

import { ErrorNote, Field } from './handout-ui'
import { errText } from './handout-utils'

type Props = {
  open: boolean
  onClose: () => void
  handout: HandoutDetail | null
  onDone: (h: HandoutDetail) => void
}

/** Close a handout; units still held are booked as a « perte dotation » and need a note. */
export function HandoutCloseDialog(props: Props) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={props.open} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <DialogContent className="max-w-lg bg-surface-2">
        {props.open && props.handout ? (
          <CloseBody {...props} handout={props.handout} busy={busy} setBusy={setBusy} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function CloseBody({
  onClose,
  handout,
  onDone,
  busy,
  setBusy,
}: Props & { handout: HandoutDetail; busy: boolean; setBusy: (b: boolean) => void }) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const missing = handout.totals.held

  async function submit() {
    if (!token) return
    setBusy(true)
    setError(null)
    try {
      const h = await closeHandout(token, handout.id, note.trim() || null)
      toast.success(t('wmsHandout.close.done'))
      onDone(h)
      onClose()
    } catch (e) {
      setError(errText(e, t('common.error')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <DialogHeader className="px-4 pt-4">
        <DialogTitle>{t('wmsHandout.close.title', { name: handout.worker.name })}</DialogTitle>
        <DialogDescription>{t('wmsHandout.drawer.formula')}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-3 px-4 pb-4">
        {missing > 0 ? (
          <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
            {t('wmsHandout.close.gap', { n: missing })}
          </p>
        ) : (
          <p className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
            {t('wmsHandout.close.ok')}
          </p>
        )}
        <Field label={t('wmsHandout.close.note')}>
          <Textarea
            rows={3}
            value={note}
            maxLength={1000}
            placeholder={t('wmsHandout.close.notePlaceholder')}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        {error ? <ErrorNote>{error}</ErrorNote> : null}
      </div>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button
          variant={missing > 0 ? 'destructive' : 'primary'}
          loading={busy}
          disabled={busy || (missing > 0 && !note.trim())}
          onClick={() => void submit()}
        >
          {t('wmsHandout.close.submit')}
        </Button>
      </DialogFooter>
    </>
  )
}
