import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Camera, Check, CircleAlert, Printer } from 'lucide-react'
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
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  HANDOUT_DAMAGE_REASONS,
  HANDOUT_GAP_REASONS,
  fetchHandout,
  fetchPackTemplates,
  fileToBase64,
  finishHandout,
  newHandoutMutationId,
  uploadHandoutPhoto,
  type HandoutDamageReason,
  type HandoutDetail,
  type HandoutGapReason,
} from '@/lib/wms-handout-api'

import {
  EMPTY_FINISH_ROW,
  effectiveRow,
  finishSizes,
  reconcileRow,
  type FinishRow,
} from './handout-finish'
import { printHandoutSlip } from './handout-print'
import { ErrorNote, Field, QtyInput } from './handout-ui'
import { bagKindLabel, control, errText } from './handout-utils'
import { useLocationsOff, useReturnLocations } from './use-return-locations'

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PHOTO_MAX = 5 * 1024 * 1024

type Props = {
  open: boolean
  onClose: () => void
  handout: HandoutDetail | null
  onDone: (h: HandoutDetail) => void
}

/**
 * « Fin de journée »: the packer hands back packed bags, loose good units and damaged units at once.
 * One confirmation books everything and closes the dotation; a gap needs a reason.
 */
export function HandoutFinishDialog(props: Props) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={props.open && props.handout != null} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <DialogContent className="max-w-3xl bg-surface-2">
        {props.open && props.handout != null ? (
          <FinishBody key={props.handout.id} {...props} handout={props.handout} busy={busy} setBusy={setBusy} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function FinishBody({
  open,
  onClose,
  handout,
  onDone,
  busy,
  setBusy,
}: Props & { handout: HandoutDetail; busy: boolean; setBusy: (b: boolean) => void }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t, locale } = useI18n()
  const locationsOff = useLocationsOff()
  const { locations } = useReturnLocations(handout.warehouse.id, open && !locationsOff)
  const [rows, setRows] = useState<Record<string, FinishRow>>({})
  const [toLocationId, setToLocationId] = useState('')
  const [gapReason, setGapReason] = useState<HandoutGapReason | ''>('')
  const [gapNote, setGapNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [closed, setClosed] = useState<HandoutDetail | null>(null)
  // One id per dialog: a retry after a timeout replays the same booking instead of doing it twice.
  const mutationId = useRef(newHandoutMutationId())

  const templatesQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'templates', 'active') : ['orders', 'handouts', 'templates', 'off'],
    queryFn: () => fetchPackTemplates(token!),
    enabled: Boolean(token && scope),
    staleTime: 60_000,
  })
  const templates = templatesQ.data ?? []
  const lines = handout.lines.filter((l) => l.held > 0)

  const view = lines.map((l) => {
    const r = effectiveRow(l, rows[l.variantId])
    return { l, r, sizes: finishSizes(l, templates), rec: reconcileRow(l, r) }
  })
  const missing = view.reduce((n, v) => n + v.rec.missing, 0)
  const extra = view.reduce((n, v) => n + v.rec.extra, 0)
  const missingDamageReason = view.some((v) => v.r.damaged > 0 && !v.r.reason)
  const uploading = view.some((v) => v.r.uploading)
  const needsGapReason = missing > 0 && !gapReason
  const needsGapNote = missing > 0 && gapReason === 'OTHER' && !gapNote.trim()
  const blocked = extra > 0 || missingDamageReason || uploading || needsGapReason || needsGapNote

  const patch = (id: string, p: Partial<FinishRow>) =>
    setRows((prev) => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY_FINISH_ROW), ...p } }))
  const setBag = (id: string, size: number, n: number) => {
    const line = lines.find((x) => x.variantId === id)
    const cur = line ? effectiveRow(line, rows[id]).bags : {}
    patch(id, { bags: { ...cur, [size]: n }, bagsTouched: true })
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

  function succeed(h: HandoutDetail) {
    toast.success(t('wmsHandout.finish.done'))
    onDone(h)
    setClosed(h)
  }

  async function submit() {
    if (!token || blocked) return
    setBusy(true)
    setError(null)
    try {
      const h = await finishHandout(token, handout.id, {
        lines: view.map(({ l, r }) => ({
          variantId: l.variantId,
          bags: Object.entries(r.bags)
            .map(([size, count]) => ({ size: Number(size), count }))
            .filter((b) => b.count > 0),
          good: r.good,
          damaged: r.damaged,
          damageReason: r.damaged > 0 ? (r.reason as HandoutDamageReason) : null,
          note: r.damaged > 0 ? r.note.trim() || null : null,
          photoKey: r.damaged > 0 ? (r.photo?.key ?? null) : null,
          photoMimeType: r.damaged > 0 ? (r.photo?.mimeType ?? null) : null,
        })),
        toLocationId: locationsOff ? null : toLocationId || null,
        gapReason: missing > 0 ? (gapReason as HandoutGapReason) : null,
        gapNote: missing > 0 ? gapNote.trim() || null : null,
        clientMutationId: mutationId.current,
      })
      succeed(h)
    } catch (e) {
      // Timeout/network after a slow write: check what the server did; retrying replays the same booking.
      if (e instanceof ApiError && (e.code === 'TIMEOUT' || e.code === 'NETWORK')) {
        try {
          const fresh = await fetchHandout(token, handout.id)
          if (fresh.status === 'CLOSED') {
            succeed(fresh)
            return
          }
          setError(t('wmsHandout.mutate.unconfirmed'))
          return
        } catch {
          /* fall through */
        }
      }
      setError(errText(e, t('common.error')))
    } finally {
      setBusy(false)
    }
  }

  if (closed) {
    return (
      <>
        <DialogHeader className="px-4 pt-4">
          <DialogTitle>{t('wmsHandout.finish.doneTitle', { name: handout.worker.name })}</DialogTitle>
          <DialogDescription>
            {t('wmsHandout.finish.doneBody', {
              bags: closed.totals.prepacked,
              good: closed.totals.returnedGood,
              damaged: closed.totals.returnedDamaged,
              missing: closed.totals.lost,
            })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
          <Button onClick={() => void printHandoutSlip(t, closed, locale, !locationsOff)}>
            <Printer className="size-4" />
            {t('wmsHandout.finish.print')}
          </Button>
        </DialogFooter>
      </>
    )
  }

  return (
    <>
      <DialogHeader className="px-4 pt-4">
        <DialogTitle>{t('wmsHandout.finish.title', { name: handout.worker.name })}</DialogTitle>
        <DialogDescription>{t('wmsHandout.finish.intro')}</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-4">
        {lines.length === 0 ? (
          <p className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
            {t('wmsHandout.finish.nothingLeft')}
          </p>
        ) : null}
        <ul className="divide-y divide-surface-border rounded-lg border border-surface-border empty:hidden">
          {view.map(({ l, r, sizes, rec }) => (
            <li key={l.variantId} className="flex flex-col gap-2 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <ImageThumb src={l.variant?.imageUrl ?? undefined} name={l.variant?.title ?? ''} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.variant?.title ?? l.variantId}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('wmsHandout.finish.sorti', { taken: l.taken, done: rec.alreadyDone })}
                  </p>
                </div>
                <Recon gap={rec.gap} />
              </div>
              <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                <fieldset className="flex flex-col gap-1">
                  <legend className="mb-1 text-xs font-medium text-muted-foreground">{t('wmsHandout.finish.bags')}</legend>
                  <div className="flex flex-wrap gap-3">
                    {sizes.map((size) => (
                      <label key={size} className="flex flex-col gap-1 text-xs">
                        <span>{bagKindLabel(t, size)}</span>
                        <QtyInput
                          label={`${l.variant?.title ?? ''} · ${bagKindLabel(t, size) ?? ''}`}
                          value={r.bags[size] ?? 0}
                          invalid={rec.extra > 0}
                          onChange={(n) => setBag(l.variantId, size, n)}
                        />
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="flex flex-col gap-1 text-xs">
                  <span>{t('wmsHandout.finish.loose')}</span>
                  <QtyInput
                    label={t('wmsHandout.finish.loose')}
                    value={r.good}
                    invalid={rec.extra > 0}
                    onChange={(n) => patch(l.variantId, { good: n, goodTouched: true })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span>{t('wmsHandout.finish.damaged')}</span>
                  <QtyInput
                    label={t('wmsHandout.finish.damaged')}
                    value={r.damaged}
                    invalid={rec.extra > 0}
                    onChange={(n) => patch(l.variantId, { damaged: n })}
                  />
                </label>
              </div>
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
          ))}
        </ul>

        {!locationsOff && view.some((v) => v.r.good > 0) ? (
          <Field label={t('wmsHandout.return.to')} className="max-w-xs">
            <select className={control} value={toLocationId} onChange={(e) => setToLocationId(e.target.value)}>
              <option value="">{t('wmsHandout.return.defaultLocation')}</option>
              {locations
                .filter((x) => !x.isDefault)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.code}
                  </option>
                ))}
            </select>
          </Field>
        ) : null}

        {extra > 0 ? <ErrorNote>{t('wmsHandout.finish.extraBlock', { n: extra })}</ErrorNote> : null}
        {missing > 0 ? (
          <section
            aria-label={t('wmsHandout.finish.gap.title')}
            className="flex flex-col gap-2 rounded-lg border border-red-300 bg-red-50/60 p-3 dark:border-red-900/60 dark:bg-red-950/20"
          >
            <p className="text-sm font-medium text-red-700 dark:text-red-300">
              {t('wmsHandout.finish.gap.title', { n: missing })}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={t('wmsHandout.finish.gap.reason')}
                className={cn(control, 'w-auto min-w-[12rem]', !gapReason && 'border-amber-400')}
                value={gapReason}
                onChange={(e) => setGapReason(e.target.value as HandoutGapReason | '')}
              >
                <option value="">{t('wmsHandout.finish.gap.reason')}</option>
                {HANDOUT_GAP_REASONS.map((k) => (
                  <option key={k} value={k}>
                    {t(`wmsHandout.finish.gap.${k}`)}
                  </option>
                ))}
              </select>
            </div>
            <Textarea
              rows={2}
              value={gapNote}
              maxLength={900}
              aria-label={t('wmsHandout.finish.gap.note')}
              placeholder={gapReason === 'OTHER' ? t('wmsHandout.finish.gap.noteRequired') : t('wmsHandout.finish.gap.note')}
              onChange={(e) => setGapNote(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t('wmsHandout.finish.gap.hint')}</p>
          </section>
        ) : null}
        {missingDamageReason ? <ErrorNote>{t('wmsHandout.return.reasonRequired')}</ErrorNote> : null}
        {error ? <ErrorNote>{error}</ErrorNote> : null}
      </div>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button
          variant={missing > 0 ? 'destructive' : 'primary'}
          loading={busy}
          disabled={busy || blocked}
          onClick={() => void submit()}
        >
          {t('wmsHandout.finish.submit')}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Live reconciliation of one product, in units. */
function Recon({ gap }: { gap: number }) {
  const { t } = useI18n()
  if (gap === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
        <Check className="size-3.5" />
        {t('wmsHandout.finish.reconciled')}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
      <CircleAlert className="size-3.5" />
      {gap > 0 ? t('wmsHandout.finish.gapMissing', { n: gap }) : t('wmsHandout.finish.gapExtra', { n: -gap })}
    </span>
  )
}
