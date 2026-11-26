import { useState } from 'react'
import { Camera, Check } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ImageThumb,
  toast,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  HANDOUT_DAMAGE_REASONS,
  fileToBase64,
  returnHandoutLines,
  uploadHandoutPhoto,
  type HandoutDamageReason,
  type HandoutDetail,
} from '@/lib/wms-handout-api'

import { ErrorNote, Field, QtyInput } from './handout-ui'
import { control, errText } from './handout-utils'
import { useLocationsOff, useReturnLocations } from './use-return-locations'

type Row = {
  good: number
  /** The agent typed « Bon » himself: stop deriving it from « Endommagé ». */
  goodTouched: boolean
  damaged: number
  reason: HandoutDamageReason | ''
  note: string
  photo: { key: string; mimeType: string } | null
  uploading: boolean
}

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PHOTO_MAX = 5 * 1024 * 1024
const EMPTY: Row = { good: 0, goodTouched: false, damaged: 0, reason: '', note: '', photo: null, uploading: false }

/** Evening return: good units back on a shelf, damaged ones to Endommagé (reason, note, photo). */
export function HandoutReturnDialog(props: {
  open: boolean
  onClose: () => void
  handout: HandoutDetail | null
  onDone: (h: HandoutDetail) => void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={props.open && props.handout != null} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <DialogContent className="max-w-3xl bg-surface-2">
        {props.open && props.handout != null ? (
          <HandoutReturnDialogBody key={props.handout.id} {...props} busy={busy} setBusy={setBusy} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function HandoutReturnDialogBody({
  open,
  onClose,
  handout,
  onDone,
  busy,
  setBusy,
}: {
  open: boolean
  onClose: () => void
  handout: HandoutDetail | null
  onDone: (h: HandoutDetail) => void
} & { busy: boolean; setBusy: (b: boolean) => void }) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [toLocationId, setToLocationId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const locationsOff = useLocationsOff()
  const { locations } = useReturnLocations(handout?.warehouse.id, open && !locationsOff)
  const lines = (handout?.lines ?? []).filter((l) => l.held > 0)

  // Evening flow: bags declared → what is still with the packer is pre-filled as « Bon » (adjust only the exceptions).
  const held = (id: string) => lines.find((l) => l.variantId === id)?.held ?? 0
  const defaultRow = (id: string): Row => ({ ...EMPTY, good: held(id) })
  const row = (id: string) => rows[id] ?? defaultRow(id)
  const patch = (id: string, p: Partial<Row>) => setRows((prev) => ({ ...prev, [id]: { ...(prev[id] ?? defaultRow(id)), ...p } }))
  const setDamaged = (id: string, n: number) => {
    const cur = row(id)
    patch(id, { damaged: n, ...(cur.goodTouched ? {} : { good: Math.max(0, held(id) - n) }) })
  }

  async function onPhoto(variantId: string, file: File | undefined) {
    if (!token || !file) return
    if (!PHOTO_TYPES.includes(file.type) || file.size > PHOTO_MAX) {
      toast.error(t('wmsHandout.return.photoTooBig'))
      return
    }
    patch(variantId, { uploading: true })
    try {
      const res = await uploadHandoutPhoto(token, { mimeType: file.type, contentBase64: await fileToBase64(file) })
      patch(variantId, { photo: { key: res.key, mimeType: res.mimeType }, uploading: false })
    } catch (e) {
      patch(variantId, { uploading: false })
      toast.error(errText(e, t('common.error')))
    }
  }

  const over = lines.some((l) => row(l.variantId).good + row(l.variantId).damaged > l.held)
  const missingReason = lines.some((l) => row(l.variantId).damaged > 0 && !row(l.variantId).reason)
  const any = lines.some((l) => row(l.variantId).good + row(l.variantId).damaged > 0)

  async function submit() {
    if (!token || !handout) return
    if (!any) {
      setError(t('wmsHandout.return.nothing'))
      return
    }
    if (missingReason) {
      setError(t('wmsHandout.return.reasonRequired'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const h = await returnHandoutLines(
        token,
        handout.id,
        lines
          .map((l) => ({ l, r: row(l.variantId) }))
          .filter(({ r }) => r.good + r.damaged > 0)
          .map(({ l, r }) => ({
            variantId: l.variantId,
            good: r.good,
            damaged: r.damaged,
            toLocationId: locationsOff ? null : toLocationId || null,
            damageReason: r.damaged > 0 ? (r.reason as HandoutDamageReason) : null,
            note: r.note.trim() || null,
            photoKey: r.damaged > 0 ? r.photo?.key ?? null : null,
            photoMimeType: r.damaged > 0 ? r.photo?.mimeType ?? null : null,
          })),
      )
      toast.success(t('wmsHandout.return.done'))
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
      <DialogTitle>{t('wmsHandout.return.title', { name: handout?.worker.name ?? '' })}</DialogTitle>
      <DialogDescription>{t('wmsHandout.return.intro')}</DialogDescription>
    </DialogHeader>
    <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-4">
      <div className="flex flex-wrap items-end gap-3">
        {locationsOff ? null : (
        <Field label={t('wmsHandout.return.to')} className="min-w-[14rem] flex-1">
          <select className={control} value={toLocationId} onChange={(e) => setToLocationId(e.target.value)}>
            <option value="">{t('wmsHandout.return.defaultLocation')}</option>
            {locations
              .filter((l) => !l.isDefault)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code}
                </option>
              ))}
          </select>
        </Field>
        )}
        <Button
          variant="secondary"
          onClick={() =>
            setRows(Object.fromEntries(lines.map((l) => [l.variantId, { ...row(l.variantId), good: l.held, goodTouched: false, damaged: 0 }])))
          }
        >
          {t('wmsHandout.return.allGood')}
        </Button>
      </div>
      <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
        {lines.map((l) => {
          const r = row(l.variantId)
          const tooMany = r.good + r.damaged > l.held
          return (
            <li key={l.variantId} className="flex flex-col gap-2 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <ImageThumb src={l.variant?.imageUrl ?? undefined} name={l.variant?.title ?? ''} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.variant?.title ?? l.variantId}</p>
                  <p className="flex gap-1 text-xs text-muted-foreground">
                    <span>{t('wmsHandout.col.held')}</span>
                    <span className="font-medium tabular-nums">{l.held}</span>
                  </p>
                </div>
                <label className="flex items-center gap-1.5 text-xs">
                  {t('wmsHandout.return.good')}
                  <QtyInput label={t('wmsHandout.return.good')} value={r.good} max={l.held} invalid={tooMany} onChange={(n) => patch(l.variantId, { good: n, goodTouched: true })} />
                </label>
                <label className="flex items-center gap-1.5 text-xs">
                  {t('wmsHandout.return.damaged')}
                  <QtyInput label={t('wmsHandout.return.damaged')} value={r.damaged} max={l.held} invalid={tooMany} onChange={(n) => setDamaged(l.variantId, n)} />
                </label>
              </div>
              {tooMany ? <p className="text-xs text-red-600 dark:text-red-400">{t('wmsHandout.return.over', { n: l.held })}</p> : null}
              {r.damaged > 0 ? (
                <div className="flex flex-wrap items-center gap-2 rounded-md bg-red-50/60 p-2 dark:bg-red-950/20">
                  <select
                    aria-label={t('wmsHandout.return.reason')}
                    className={cn(control, 'w-auto min-w-[10rem]', !r.reason && 'border-amber-400')}
                    value={r.reason}
                    onChange={(e) => patch(l.variantId, { reason: e.target.value as HandoutDamageReason })}
                  >
                    <option value="">{t('wmsHandout.return.reason')}</option>
                    {HANDOUT_DAMAGE_REASONS.map((k) => (
                      <option key={k} value={k}>
                        {t(`wmsHandout.reason.${k}`)}
                      </option>
                    ))}
                  </select>
                  <input
                    className={cn(control, 'min-w-[10rem] flex-1')}
                    placeholder={t('wmsHandout.return.note')}
                    aria-label={t('wmsHandout.return.note')}
                    value={r.note}
                    maxLength={500}
                    onChange={(e) => patch(l.variantId, { note: e.target.value })}
                  />
                  <Button variant="secondary" size="sm" asChild disabled={r.uploading}>
                    <label className="cursor-pointer">
                      {r.photo ? <Check className="size-4" /> : <Camera className="size-4" />}
                      {r.photo ? t('wmsHandout.return.photoDone') : t('wmsHandout.return.photoAdd')}
                      <input
                        type="file"
                        accept={PHOTO_TYPES.join(',')}
                        capture="environment"
                        className="sr-only"
                        onChange={(e) => void onPhoto(l.variantId, e.target.files?.[0])}
                      />
                    </label>
                  </Button>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </div>
    <DialogFooter>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        {t('common.cancel')}
      </Button>
      <Button loading={busy} disabled={busy || !any || over} onClick={() => void submit()}>
        {t('wmsHandout.return.submit')}
      </Button>
    </DialogFooter>
    </>
  )
}
