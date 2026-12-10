import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, CircleAlert, ClipboardCheck, Printer } from 'lucide-react'
import { ImageThumb, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import {
  Dropzone,
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
  type DropzoneValue,
} from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api'
import { frenchDe } from '@/lib/french-elision'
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
import { QtyInput } from './handout-ui'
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
    <Modal open={props.open && props.handout != null} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <ModalContent size="lg">
        {props.open && props.handout != null ? (
          <FinishBody key={props.handout.id} {...props} handout={props.handout} busy={busy} setBusy={setBusy} />
        ) : null}
      </ModalContent>
    </Modal>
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
  const [photoDrafts, setPhotoDrafts] = useState<Record<string, DropzoneValue | null>>({})
  const [toLocationId, setToLocationId] = useState('')
  const [gapReason, setGapReason] = useState<HandoutGapReason | ''>('')
  const [gapNote, setGapNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [closed, setClosed] = useState<HandoutDetail | null>(null)
  // One id per dialog: a retry after a timeout replays the same booking instead of doing it twice.
  const mutationId = useRef(newHandoutMutationId())
  const optional = `(${t('address.optional')})`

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

  async function onPhoto(variantId: string, file: File) {
    if (!token) return
    if (!PHOTO_TYPES.includes(file.type) || file.size > PHOTO_MAX) {
      setPhotoDrafts((prev) => ({ ...prev, [variantId]: null }))
      toast.error(t('wmsHandout.return.photoTooBig'))
      return
    }
    patch(variantId, { uploading: true })
    try {
      const res = await uploadHandoutPhoto(token, { mimeType: file.type, contentBase64: await fileToBase64(file) })
      patch(variantId, { photo: { key: res.key, mimeType: res.mimeType }, uploading: false })
    } catch (e) {
      setPhotoDrafts((prev) => ({ ...prev, [variantId]: null }))
      patch(variantId, { uploading: false })
      toast.error(errText(e, t('common.error')))
    }
  }

  function onDropPhoto(variantId: string, next: DropzoneValue | null) {
    setPhotoDrafts((prev) => ({ ...prev, [variantId]: next }))
    if (!next) {
      patch(variantId, { photo: null })
      return
    }
    if (next.kind !== 'file') {
      setPhotoDrafts((prev) => ({ ...prev, [variantId]: null }))
      toast.error(t('wmsHandout.return.photoFile'))
      return
    }
    void onPhoto(variantId, next.file)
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

  const close = () => {
    if (!busy) onClose()
  }

  if (closed) {
    return (
      <>
        <ModalHeader
          icon={<Printer className="size-4" strokeWidth={2} />}
          title={t('wmsHandout.finish.doneTitle', {
            name: handout.worker.name,
            ofName: frenchDe(handout.worker.name),
          })}
          description={handout.warehouse.name}
          onClose={onClose}
        />
        <ModalBody>
          <p>
            {t('wmsHandout.finish.doneBody', {
              bags: closed.totals.prepacked,
              good: closed.totals.returnedGood,
              damaged: closed.totals.returnedDamaged,
              missing: closed.totals.lost,
            })}
          </p>
        </ModalBody>
        <ModalFooter
          cancelLabel={t('common.close')}
          onCancel={onClose}
          confirmLabel={t('wmsHandout.finish.print')}
          onConfirm={() => void printHandoutSlip(t, closed, locale, !locationsOff)}
        />
      </>
    )
  }

  return (
    <>
      <ModalHeader
        tone={missing > 0 ? 'danger' : 'default'}
        icon={<ClipboardCheck className="size-4" strokeWidth={2} />}
        title={t('wmsHandout.finish.title', { name: handout.worker.name })}
        description={handout.warehouse.name}
        onClose={close}
      />
      <ModalBody>
        <p className="text-body-md text-neutral-500">{t('wmsHandout.finish.intro')}</p>
        {lines.length === 0 ? (
          <p className="text-sm text-emerald-800 dark:text-emerald-200">{t('wmsHandout.finish.nothingLeft')}</p>
        ) : null}
        <ul className="grid gap-2">
          {view.map(({ l, r, sizes, rec }) => (
            <li key={l.variantId} className="grid gap-2 rounded-[10px] border border-neutral-200 p-3 dark:border-[#222227]">
              <div className="flex items-center gap-2">
                <ImageThumb src={l.variant?.imageUrl ?? undefined} name={l.variant?.title ?? ''} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.variant?.title ?? l.variantId}</p>
                  <p className="text-body-sm text-neutral-500">
                    {t('wmsHandout.finish.sorti', { taken: l.taken, done: rec.alreadyDone })}
                  </p>
                </div>
                <Recon gap={rec.gap} />
              </div>
              <div className="grid gap-3">
                <div>
                  <span className="text-label">{t('wmsHandout.finish.bags')}</span>
                  <div className="mt-1.5 flex flex-wrap gap-4">
                    {sizes.map((size) => {
                      const planned = l.plan?.find((p) => p.size === size)?.bags ?? 0
                      const made = r.bags[size] ?? 0
                      const kind = bagKindLabel(t, size) ?? ''
                      return (
                        <div key={size} className="grid gap-1">
                          <ModalFieldLabel>{kind}</ModalFieldLabel>
                          <QtyInput
                            label={`${l.variant?.title ?? ''} · ${kind}`}
                            value={made}
                            invalid={rec.extra > 0}
                            onChange={(n) => setBag(l.variantId, size, n)}
                          />
                          {planned > 0 ? (
                            <p className="text-body-sm tabular-nums text-neutral-500">
                              {t('wmsHandout.finish.planSummary', { planned, made })}
                            </p>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-4">
                  <div>
                    <ModalFieldLabel>{t('wmsHandout.finish.loose')}</ModalFieldLabel>
                    <QtyInput
                      label={t('wmsHandout.finish.loose')}
                      value={r.good}
                      invalid={rec.extra > 0}
                      onChange={(n) => patch(l.variantId, { good: n, goodTouched: true })}
                    />
                  </div>
                  <div>
                    <ModalFieldLabel>{t('wmsHandout.finish.damaged')}</ModalFieldLabel>
                    <QtyInput
                      label={t('wmsHandout.finish.damaged')}
                      value={r.damaged}
                      invalid={rec.extra > 0}
                      onChange={(n) => patch(l.variantId, { damaged: n })}
                    />
                  </div>
                </div>
              </div>
              {r.damaged > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <ModalFieldLabel>{t('wmsHandout.return.reason')}</ModalFieldLabel>
                    <Select
                      value={r.reason || '__none__'}
                      onValueChange={(v) => {
                        if (v !== '__none__') patch(l.variantId, { reason: v as HandoutDamageReason })
                      }}
                    >
                      <SelectTrigger
                        aria-label={t('wmsHandout.return.reason')}
                        className={cn('w-full', !r.reason && 'border-amber-400')}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__" disabled>
                          {t('wmsHandout.return.reason')}
                        </SelectItem>
                        {HANDOUT_DAMAGE_REASONS.map((k) => (
                          <SelectItem key={k} value={k}>
                            {t(`wmsHandout.reason.${k}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <ModalFieldLabel optional optionalLabel={optional}>
                      {t('wmsHandout.return.note')}
                    </ModalFieldLabel>
                    <input
                      className={control}
                      aria-label={t('wmsHandout.return.note')}
                      value={r.note}
                      maxLength={500}
                      onChange={(e) => patch(l.variantId, { note: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <ModalFieldLabel optional optionalLabel={optional}>
                      {t('wmsHandout.return.photo')}
                    </ModalFieldLabel>
                    <Dropzone
                      value={photoDrafts[l.variantId] ?? null}
                      onChange={(next) => onDropPhoto(l.variantId, next)}
                      accept={PHOTO_TYPES.join(',')}
                      maxBytes={PHOTO_MAX}
                      disabled={r.uploading}
                      title={r.photo ? t('wmsHandout.return.photoDone') : t('wmsHandout.return.photoAdd')}
                      hint={t('wmsHandout.return.photoTooBig')}
                      pasteUrlLabel={t('wmsHandout.return.photo')}
                    />
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>

        {!locationsOff && view.some((v) => v.r.good > 0) ? (
          <div className="max-w-xs">
            <ModalFieldLabel>{t('wmsHandout.return.to')}</ModalFieldLabel>
            <Select value={toLocationId || '__default__'} onValueChange={(v) => setToLocationId(v === '__default__' ? '' : v)}>
              <SelectTrigger className="w-full" aria-label={t('wmsHandout.return.to')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__default__">{t('wmsHandout.return.defaultLocation')}</SelectItem>
                {locations
                  .filter((x) => !x.isDefault)
                  .map((x) => (
                    <SelectItem key={x.id} value={x.id}>
                      {x.code}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {extra > 0 ? <ModalFieldHelp error>{t('wmsHandout.finish.extraBlock', { n: extra })}</ModalFieldHelp> : null}
        {missing > 0 ? (
          <div className="grid gap-2" aria-label={t('wmsHandout.finish.gap.title')}>
            <p className="text-sm font-medium text-red-700 dark:text-red-300">
              {t('wmsHandout.finish.gap.title', { n: missing })}
            </p>
            <div>
              <ModalFieldLabel>{t('wmsHandout.finish.gap.reason')}</ModalFieldLabel>
              <Select
                value={gapReason || '__none__'}
                onValueChange={(v) => {
                  if (v !== '__none__') setGapReason(v as HandoutGapReason)
                }}
              >
                <SelectTrigger
                  aria-label={t('wmsHandout.finish.gap.reason')}
                  className={cn('w-full', !gapReason && 'border-amber-400')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" disabled>
                    {t('wmsHandout.finish.gap.reason')}
                  </SelectItem>
                  {HANDOUT_GAP_REASONS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {t(`wmsHandout.finish.gap.${k}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <ModalFieldLabel optional={gapReason !== 'OTHER'} optionalLabel={optional} htmlFor="handout-gap-note">
                {t('wmsHandout.return.note')}
              </ModalFieldLabel>
              <Textarea
                id="handout-gap-note"
                rows={2}
                value={gapNote}
                maxLength={900}
                aria-label={t('wmsHandout.finish.gap.note')}
                placeholder={gapReason === 'OTHER' ? t('wmsHandout.finish.gap.noteRequired') : t('wmsHandout.finish.gap.note')}
                onChange={(e) => setGapNote(e.target.value)}
              />
            </div>
            <ModalFieldHelp>{t('wmsHandout.finish.gap.hint')}</ModalFieldHelp>
          </div>
        ) : null}
        {missingDamageReason ? <ModalFieldHelp error>{t('wmsHandout.return.reasonRequired')}</ModalFieldHelp> : null}
        {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
      </ModalBody>
      <ModalFooter
        cancelLabel={t('common.cancel')}
        onCancel={close}
        confirmLabel={t('wmsHandout.finish.submit')}
        confirmTone={missing > 0 ? 'danger' : 'default'}
        confirmDisabled={busy || blocked}
        confirmLoading={busy}
        onConfirm={() => void submit()}
      />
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
    <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400">
      <CircleAlert className="size-3.5" />
      {gap > 0 ? t('wmsHandout.finish.gapMissing', { n: gap }) : t('wmsHandout.finish.gapExtra', { n: -gap })}
    </span>
  )
}
