import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { ClipboardCheck } from 'lucide-react'
import { HelpTooltip, ImageThumb, RollingNumber, SkeletonBar, toast } from '@afterlead/ui'
import { TooltipProvider } from '@afterlead/ui/primitives/tooltip'

import { useAuth } from '@/auth/auth-context'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api'
import { formatAppDateTime } from '@/lib/date-format'
import { frenchDe } from '@/lib/french-elision'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { splitLineTitle } from '@/lib/variant-display'
import {
  HANDOUT_GAP_REASONS,
  fetchHandout,
  fetchPackTemplates,
  finishHandout,
  newHandoutMutationId,
  type HandoutDetail,
  type HandoutGapReason,
} from '@/lib/wms-handout-api'

import {
  EMPTY_FINISH_ROW,
  bagsLabel,
  effectiveRow,
  finishSizes,
  heldRemaining,
  matchingMixedTemplates,
  mixedUnitsForVariant,
  reconcileRow,
  type FinishRow,
} from './handout-finish'
import { useHandoutDetail } from './handout-queries'
import { Stepper } from './handout-ui'
import { errText, templateContents } from './handout-utils'
import { timedFinishSave } from './prep-timing'
import { useLocationsOff, useReturnLocations } from './use-return-locations'

export type RetourSeed = {
  worker: { userId: string; name: string }
  warehouse: { id: string; name: string }
  openedAt: string
  totals: { taken: number }
}

export type FinishDraftSnapshot = {
  rows: Record<string, FinishRow>
  mixed: Record<string, number>
  toLocationId: string
  gapReason: HandoutGapReason | ''
  gapNote: string
  chargeGap: boolean
  damageNote: string
}

type Props = {
  open: boolean
  onClose: () => void
  /** Opens immediately; detail loads inside (prefetch on row hover). */
  handoutId: string | null
  /** List-row snapshot for the header while detail loads. */
  seed?: RetourSeed | null
  /** Already-fetched detail (drawer / close-first) — seeds the query cache. */
  initial?: HandoutDetail | null
  /** Restore typed values after a failed optimistic close/save. */
  draftSeed?: FinishDraftSnapshot | null
  /** Prefill error when reopening after a failed optimistic submit. */
  reopenError?: string | null
  onDone: (h: HandoutDetail) => void
  /** Row shows « Clôture… » / « Enregistrement… » while the request runs. */
  onPending?: (handoutId: string, mode: 'close' | 'save') => void
  /** Request failed after the modal closed — reopen with the typed draft. */
  onFail?: (handoutId: string, error: string, draft: FinishDraftSnapshot) => void
  /** Shift over / previous day → Clôturer is primary. */
  overdue?: boolean
}

function productLabels(line: HandoutDetail['lines'][number]) {
  const title = (line.variant?.title || '').trim()
  const sku = line.variant?.sku?.trim() || ''
  const split = splitLineTitle(title, null, sku || line.variantId)
  const variantLabel = split.variant || split.product || title || sku || line.variantId
  const parts: string[] = []
  if (split.product && split.product.toLowerCase() !== variantLabel.toLowerCase()) parts.push(split.product)
  if (sku) parts.push(sku)
  return { variantLabel, productLine: parts.join(' · ') }
}

/**
 * Unified « Retour »: declare bags mid-shift (Enregistrer) or close the handout (Clôturer).
 * Opens immediately with a skeleton; detail loads (or arrives from prefetch) inside.
 */
export function HandoutFinishDialog(props: Props) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal open={props.open && props.handoutId != null} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <ModalContent size="lg" className="sm:!max-w-[860px]">
        {props.open && props.handoutId != null ? (
          <TooltipProvider delayDuration={200}>
            <RetourShell key={props.handoutId} {...props} handoutId={props.handoutId} busy={busy} setBusy={setBusy} />
          </TooltipProvider>
        ) : null}
      </ModalContent>
    </Modal>
  )
}

function RetourShell({
  handoutId,
  seed,
  initial,
  draftSeed,
  reopenError,
  onClose,
  onDone,
  onPending,
  onFail,
  overdue = false,
  busy,
  setBusy,
}: Props & { handoutId: string; busy: boolean; setBusy: (b: boolean) => void }) {
  const { t } = useI18n()
  const detailQ = useHandoutDetail(handoutId, { initialData: initial ?? null })
  const handout = detailQ.data
  const titleName = handout?.worker.name ?? seed?.worker.name ?? ''
  const openedAt = handout?.openedAt ?? seed?.openedAt
  const taken = handout?.totals.taken ?? seed?.totals.taken ?? 0

  if (detailQ.isError && !handout) {
    return (
      <>
        <ModalHeader
          tone="danger"
          icon={<ClipboardCheck className="size-4" strokeWidth={2} />}
          title={t('wmsHandout.retour.title', { name: titleName, ofName: frenchDe(titleName || '…') })}
          onClose={onClose}
        />
        <ModalBody>
          <ModalFieldHelp error>{errText(detailQ.error, t('common.error'))}</ModalFieldHelp>
        </ModalBody>
        <ModalFooter cancelLabel={t('common.close')} onCancel={onClose} />
      </>
    )
  }

  if (!handout) {
    return (
      <>
        <ModalHeader
          tone={overdue ? 'danger' : 'default'}
          icon={<ClipboardCheck className="size-4" strokeWidth={2} />}
          title={
            <span className="inline-flex items-center gap-1.5">
              <span>{t('wmsHandout.retour.title', { name: titleName, ofName: frenchDe(titleName || '…') })}</span>
              <HelpTooltip text={t('wmsHandout.retour.intro')} />
            </span>
          }
          description={
            openedAt
              ? t('wmsHandout.retour.subtitle', { when: formatAppDateTime(openedAt), taken })
              : undefined
          }
          onClose={onClose}
        />
        <ModalBody className="gap-3">
          <RetourTableSkeleton />
        </ModalBody>
        <ModalFooter
          cancelLabel={t('common.cancel')}
          onCancel={onClose}
          confirmLabel={t('wmsHandout.retour.save')}
          confirmDisabled
        />
      </>
    )
  }

  return (
    <RetourBody
      handout={handout}
      draftSeed={draftSeed}
      reopenError={reopenError}
      onClose={onClose}
      onDone={onDone}
      onPending={onPending}
      onFail={onFail}
      overdue={overdue}
      busy={busy}
      setBusy={setBusy}
    />
  )
}

function RetourTableSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-surface-border">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
          <tr className="border-b border-surface-border bg-surface-2/80">
            {Array.from({ length: 7 }).map((_, i) => (
              <th key={i} className="px-2 py-2">
                <SkeletonBar width={i === 0 ? '40%' : '60%'} className="h-3" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 4 }).map((_, i) => (
            <tr key={i} className="h-[52px] border-t border-neutral-100 dark:border-white/[0.06]">
              <td className="px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <SkeletonBar width={32} className="h-8 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <SkeletonBar width="70%" className="h-3" />
                    <SkeletonBar width="40%" className="h-2.5" />
                  </div>
                </div>
              </td>
              {Array.from({ length: 6 }).map((__, j) => (
                <td key={j} className="px-2 py-1.5">
                  <SkeletonBar width="50%" className="ms-auto h-3" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function RetourBody({
  handout,
  draftSeed,
  reopenError,
  onClose,
  onDone,
  onPending,
  onFail,
  overdue = false,
  busy,
  setBusy,
}: {
  handout: HandoutDetail
  draftSeed?: FinishDraftSnapshot | null
  reopenError?: string | null
  onClose: () => void
  onDone: (h: HandoutDetail) => void
  onPending?: (handoutId: string, mode: 'close' | 'save') => void
  onFail?: (handoutId: string, error: string, draft: FinishDraftSnapshot) => void
  overdue?: boolean
  busy: boolean
  setBusy: (b: boolean) => void
}) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const locationsOff = useLocationsOff()
  const { locations } = useReturnLocations(handout.warehouse.id, !locationsOff)
  const [rows, setRows] = useState<Record<string, FinishRow>>(() => draftSeed?.rows ?? {})
  const [mixed, setMixed] = useState<Record<string, number>>(() => draftSeed?.mixed ?? {})
  const [toLocationId, setToLocationId] = useState(() => draftSeed?.toLocationId ?? '')
  const [gapReason, setGapReason] = useState<HandoutGapReason | ''>(() => draftSeed?.gapReason ?? '')
  const [gapNote, setGapNote] = useState(() => draftSeed?.gapNote ?? '')
  const [chargeGap, setChargeGap] = useState(() => draftSeed?.chargeGap ?? false)
  const [damageNote, setDamageNote] = useState(() => draftSeed?.damageNote ?? '')
  const [error, setError] = useState<string | null>(() => reopenError ?? null)
  const mutationId = useRef(newHandoutMutationId())
  const focusedStepper = useRef(false)

  // First stepper once the table is painted (shared Modal skips header « ? »).
  useEffect(() => {
    if (focusedStepper.current) return
    const input = document.querySelector<HTMLInputElement>('input[data-autofocus="stepper"]:not([disabled])')
    if (!input) return
    focusedStepper.current = true
    input.focus()
    input.select()
  }, [handout.id])

  const templatesQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'templates', 'active') : ['orders', 'handouts', 'templates', 'off'],
    queryFn: () => fetchPackTemplates(token!),
    enabled: Boolean(token && scope),
    staleTime: 60_000,
  })
  const templates = templatesQ.data ?? []
  const mixedOptions = matchingMixedTemplates(templates, handout)
  const lines = handout.lines.filter((l) => l.taken > 0)

  const view = lines.map((l) => {
    const r = effectiveRow(l, rows[l.variantId])
    const mixedU = mixedUnitsForVariant(mixed, mixedOptions, l.variantId)
    const left = heldRemaining(l, r, mixedU)
    const rec = reconcileRow(l, r, mixedU)
    return { l, r, sizes: finishSizes(l, templates), mixedU, left, rec, labels: productLabels(l) }
  })

  const bagsNow = view.reduce((n, v) => n + Object.values(v.r.bags).reduce((s, x) => s + (x || 0), 0), 0)
  const mixedBagsNow = Object.values(mixed).reduce((s, n) => s + (n || 0), 0)
  const bagsDeclared = bagsNow + mixedBagsNow
  const goodNow = view.reduce((n, v) => n + v.r.good, 0)
  const damagedNow = view.reduce((n, v) => n + v.r.damaged, 0)
  const stillHeld = view.reduce((n, v) => n + Math.max(0, v.left), 0)
  const extra = view.reduce((n, v) => n + Math.max(0, -v.left), 0)
  const anyNegative = view.some((v) => v.left < 0)

  const needsGapForClose = stillHeld > 0
  const needsGapReason = needsGapForClose && !gapReason
  const needsGapNote = needsGapForClose && gapReason === 'OTHER' && !gapNote.trim()
  const hasAnyEntry = bagsDeclared > 0 || goodNow > 0 || damagedNow > 0

  const saveBlocked = anyNegative || extra > 0 || !hasAnyEntry
  const closeBlocked = anyNegative || extra > 0 || needsGapReason || needsGapNote

  const saveDisabledReason = (() => {
    if (busy) return undefined
    if (anyNegative || extra > 0) return t('wmsHandout.retour.fixExtra')
    if (!hasAnyEntry) return t('wmsHandout.retour.needEntry')
    return undefined
  })()

  const closeDisabledReason = (() => {
    if (busy) return undefined
    if (anyNegative || extra > 0) return t('wmsHandout.retour.fixExtra')
    if (needsGapReason) return t('wmsHandout.finish.needGapReason')
    if (needsGapNote) return t('wmsHandout.finish.needGapNote')
    return undefined
  })()

  const patch = (id: string, p: Partial<FinishRow>) =>
    setRows((prev) => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY_FINISH_ROW), ...p } }))
  const setBag = (id: string, size: number, n: number) => {
    const line = lines.find((x) => x.variantId === id)
    const cur = line ? effectiveRow(line, rows[id]).bags : {}
    patch(id, { bags: { ...cur, [size]: n }, bagsTouched: true })
  }

  function restGood(variantId: string) {
    const v = view.find((x) => x.l.variantId === variantId)
    if (!v) return
    const leftIfZeroGood = v.l.held - Object.entries(v.r.bags).reduce((s, [sz, c]) => s + Number(sz) * (c || 0), 0) - v.r.damaged - v.mixedU
    patch(variantId, { good: Math.max(0, leftIfZeroGood) })
  }

  function restGoodAll() {
    for (const v of view) {
      const leftIfZeroGood =
        v.l.held -
        Object.entries(v.r.bags).reduce((s, [sz, c]) => s + Number(sz) * (c || 0), 0) -
        v.r.damaged -
        v.mixedU
      if (leftIfZeroGood > 0) patch(v.l.variantId, { good: leftIfZeroGood })
    }
  }

  async function submit(doClose: boolean) {
    if (!token) return
    if (doClose ? closeBlocked : saveBlocked) return
    const draft: FinishDraftSnapshot = {
      rows,
      mixed,
      toLocationId,
      gapReason,
      gapNote,
      chargeGap,
      damageNote,
    }
    const lines = view.map(({ l, r }) => ({
      variantId: l.variantId,
      bags: Object.entries(r.bags)
        .map(([size, count]) => ({ size: Number(size), count }))
        .filter((b) => b.count > 0),
      good: r.good,
      damaged: r.damaged,
      damageReason: r.damaged > 0 ? ('OTHER' as const) : null,
      note: r.damaged > 0 ? damageNote.trim() || r.note.trim() || null : null,
      photoKey: null,
      photoMimeType: null,
    }))
    setBusy(true)
    setError(null)
    onPending?.(handout.id, doClose ? 'close' : 'save')
    // Optimistic: close the modal immediately; the row shows Clôture… / Enregistrement…
    onClose()
    try {
      const h = await timedFinishSave(
        () =>
          finishHandout(token, handout.id, {
            lines,
            mixedBags: mixedOptions
              .map((tpl) => ({ templateId: tpl.id, parcels: mixed[tpl.id] ?? 0 }))
              .filter((m) => m.parcels > 0),
            toLocationId: locationsOff ? null : toLocationId || null,
            gapReason: doClose && needsGapForClose ? (gapReason as HandoutGapReason) : null,
            gapNote: doClose && needsGapForClose ? gapNote.trim() || null : null,
            chargeGapToWorker: doClose && needsGapForClose ? chargeGap : null,
            close: doClose,
            clientMutationId: mutationId.current,
          }),
        doClose ? 'close' : 'save',
      )
      mutationId.current = newHandoutMutationId()
      toast.success(doClose ? t('wmsHandout.finish.done') : t('wmsHandout.retour.saved'))
      onDone(h)
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'TIMEOUT' || e.code === 'NETWORK')) {
        try {
          const fresh = await fetchHandout(token, handout.id)
          if (doClose && fresh.status === 'CLOSED') {
            toast.success(t('wmsHandout.finish.done'))
            onDone(fresh)
            return
          }
          if (
            !doClose &&
            (fresh.totals.prepacked > handout.totals.prepacked ||
              fresh.totals.returnedGood > handout.totals.returnedGood)
          ) {
            toast.success(t('wmsHandout.retour.saved'))
            onDone(fresh)
            return
          }
          onFail?.(handout.id, t('wmsHandout.mutate.unconfirmed'), draft)
          return
        } catch {
          /* fall through */
        }
      }
      onFail?.(handout.id, errText(e, t('common.error')), draft)
    } finally {
      setBusy(false)
    }
  }

  const close = () => {
    if (!busy) onClose()
  }

  const titleName = handout.worker.name
  const headerTitle = t('wmsHandout.retour.title', {
    name: titleName,
    ofName: frenchDe(titleName),
  })

  return (
    <>
      <ModalHeader
        tone={overdue ? 'danger' : 'default'}
        icon={<ClipboardCheck className="size-4" strokeWidth={2} />}
        title={
          <span className="inline-flex items-center gap-1.5">
            <span>{headerTitle}</span>
            <HelpTooltip text={t('wmsHandout.retour.intro')} />
          </span>
        }
        description={t('wmsHandout.retour.subtitle', {
          when: formatAppDateTime(handout.openedAt),
          taken: handout.totals.taken,
        })}
        onClose={close}
      />
      <ModalBody className="gap-3">
        {lines.length === 0 ? (
          <p className="text-body-md text-emerald-800 dark:text-emerald-200">{t('wmsHandout.finish.nothingLeft')}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-surface-border">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
                <tr className="border-b border-surface-border bg-surface-2/80">
                  <th className="px-2 py-2 text-start font-medium">{t('wmsHandout.finish.col.product')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('wmsHandout.finish.sorti')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('wmsHandout.retour.already')}</th>
                  <th className="px-2 py-2 text-start font-medium">{t('wmsHandout.retour.bagsNow')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('wmsHandout.finish.loose')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('wmsHandout.finish.damaged')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('wmsHandout.retour.held')}</th>
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {view.map(({ l, r, sizes, left, labels }, i) => {
                    const plannedOf = (size: number) => l.plan?.find((p) => p.size === size)?.bags ?? 0
                    const alreadyBags = (l.plan ?? []).reduce((s, p) => s + p.done, 0)
                    return (
                      <motion.tr
                        key={l.variantId}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16, delay: Math.min(i * 0.03, 0.18) }}
                        className="h-[52px] border-t border-neutral-100 dark:border-white/[0.06]"
                      >
                        <td className="px-2 py-1.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <ImageThumb src={l.variant?.imageUrl ?? undefined} name={labels.variantLabel} size={32} />
                            <div className="min-w-0 leading-tight">
                              <p className="truncate text-sm font-medium">{labels.variantLabel}</p>
                              {labels.productLine ? (
                                <p className="truncate text-body-xs text-muted-foreground">{labels.productLine}</p>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-end tabular-nums text-muted-foreground">{l.taken}</td>
                        <td className="px-2 py-1.5 text-end tabular-nums text-muted-foreground">
                          {alreadyBags > 0 ? alreadyBags : l.prepacked}
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {sizes.map((size) => {
                              const planned = plannedOf(size)
                              return (
                                <label key={size} className="flex items-center gap-1 text-body-xs text-muted-foreground">
                                  <span className="tabular-nums">{t('wmsHandout.plan.size', { n: size })}</span>
                                  <Stepper
                                    label={`${labels.variantLabel} x${size}`}
                                    title={planned > 0 ? t('wmsHandout.finish.planTip', { n: planned }) : undefined}
                                    value={r.bags[size] ?? 0}
                                    invalid={left < 0}
                                    disabled={busy || l.held <= 0}
                                    onChange={(n) => setBag(l.variantId, size, n)}
                                  />
                                </label>
                              )
                            })}
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-end">
                          <div className="inline-flex flex-col items-end gap-0.5">
                            <Stepper
                              label={t('wmsHandout.finish.loose')}
                              value={r.good}
                              invalid={left < 0}
                              disabled={busy || l.held <= 0}
                              onChange={(n) => patch(l.variantId, { good: n })}
                            />
                            {left > 0 ? (
                              <button
                                type="button"
                                className="max-w-[9rem] text-end text-body-xs leading-tight text-primary underline-offset-2 hover:underline"
                                disabled={busy}
                                onClick={() => restGood(l.variantId)}
                              >
                                {t('wmsHandout.retour.restGood')}
                              </button>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-end">
                          <Stepper
                            label={t('wmsHandout.finish.damaged')}
                            value={r.damaged}
                            invalid={left < 0}
                            disabled={busy || l.held <= 0}
                            onChange={(n) => patch(l.variantId, { damaged: n })}
                          />
                        </td>
                        <td className="px-2 py-1.5 text-end">
                          <HeldCell value={left} />
                        </td>
                      </motion.tr>
                    )
                  })}
                  {mixedOptions.map((tpl, i) => (
                    <motion.tr
                      key={tpl.id}
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16, delay: Math.min((view.length + i) * 0.03, 0.2) }}
                      className="h-[52px] border-t border-neutral-100 dark:border-white/[0.06]"
                    >
                      <td className="px-2 py-1.5" colSpan={3}>
                        <div className="min-w-0 leading-tight">
                          <p className="truncate text-sm font-medium">{t('wmsHandout.retour.mixed')}</p>
                          <p className="truncate text-body-xs text-muted-foreground">
                            {tpl.name} · {templateContents(tpl)}
                          </p>
                        </div>
                      </td>
                      <td className="px-2 py-1.5">
                        <Stepper
                          label={t('wmsHandout.retour.mixed')}
                          value={mixed[tpl.id] ?? 0}
                          max={tpl.maxParcels}
                          invalid={anyNegative}
                          disabled={busy}
                          onChange={(n) => setMixed((prev) => ({ ...prev, [tpl.id]: n }))}
                        />
                      </td>
                      <td className="px-2 py-1.5" colSpan={3} />
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        )}

        {!locationsOff && goodNow > 0 ? (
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

        {anyNegative ? <ModalFieldHelp error>{t('wmsHandout.retour.fixExtra')}</ModalFieldHelp> : null}

        <AnimatePresence initial={false}>
          {needsGapForClose ? (
            <motion.div
              key="gap"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
            >
              <div className="grid gap-2 rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 dark:border-amber-900/40 dark:bg-amber-950/20">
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
                <label className="flex items-center gap-2 text-body-sm">
                  <input
                    type="checkbox"
                    className="size-4 rounded border-surface-border"
                    checked={chargeGap}
                    onChange={(e) => setChargeGap(e.target.checked)}
                  />
                  {t('wmsHandout.finish.gap.charge')}
                </label>
                {gapReason === 'OTHER' ? (
                  <div>
                    <ModalFieldLabel htmlFor="handout-gap-note">{t('wmsHandout.finish.gap.noteRequired')}</ModalFieldLabel>
                    <Textarea
                      id="handout-gap-note"
                      rows={2}
                      value={gapNote}
                      maxLength={900}
                      onChange={(e) => setGapNote(e.target.value)}
                    />
                  </div>
                ) : null}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {damagedNow > 0 ? (
          <div>
            <ModalFieldLabel htmlFor="handout-damage-note" optional optionalLabel={`(${t('address.optional')})`}>
              {t('wmsHandout.finish.damageNote')}
            </ModalFieldLabel>
            <Textarea
              id="handout-damage-note"
              rows={2}
              value={damageNote}
              maxLength={500}
              onChange={(e) => setDamageNote(e.target.value)}
            />
          </div>
        ) : null}

        {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
      </ModalBody>
      <ModalFooter
        hint={
          <span className="flex flex-col gap-0.5">
            <FooterSummary
              bags={bagsDeclared}
              good={goodNow}
              damaged={damagedNow}
              held={stillHeld}
              name={titleName}
            />
            {stillHeld > 0 ? (
              <button
                type="button"
                className="self-start text-body-xs text-primary underline-offset-2 hover:underline"
                disabled={busy}
                onClick={restGoodAll}
              >
                {t('wmsHandout.retour.restGoodAll')}
              </button>
            ) : null}
          </span>
        }
        cancelLabel={t('common.cancel')}
        onCancel={close}
        secondaryLabel={t('wmsHandout.retour.save')}
        onSecondary={() => void submit(false)}
        secondaryDisabled={busy || saveBlocked || lines.length === 0}
        secondaryDisabledReason={saveDisabledReason}
        secondaryLoading={busy}
        confirmLabel={t('wmsHandout.retour.close')}
        onConfirm={() => void submit(true)}
        confirmDisabled={busy || closeBlocked || lines.length === 0}
        confirmDisabledReason={closeDisabledReason}
        confirmLoading={busy}
        confirmTone="default"
      />
    </>
  )
}

function HeldCell({ value }: { value: number }) {
  const ok = value === 0
  const over = value < 0
  return (
    <motion.span
      key={value}
      initial={{ opacity: 0.55 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      className={cn(
        'inline-block text-body-sm font-medium tabular-nums',
        ok
          ? 'text-emerald-700 dark:text-emerald-300'
          : over
            ? 'text-red-600 dark:text-red-400'
            : 'text-amber-700 dark:text-amber-300',
      )}
    >
      <RollingNumber value={String(value)} />
    </motion.span>
  )
}

function FooterSummary({
  bags,
  good,
  damaged,
  held,
  name,
}: {
  bags: number
  good: number
  damaged: number
  held: number
  name: string
}) {
  const { t } = useI18n()
  return (
    <motion.span
      key={`${bags}-${good}-${damaged}-${held}`}
      initial={{ opacity: 0.55 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      className={cn(
        'text-body-sm tabular-nums',
        held === 0 ? 'text-emerald-700 dark:text-emerald-300' : held < 0 ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground',
      )}
    >
      {t('wmsHandout.retour.footer', {
        bags: bagsLabel(t, bags),
        good,
        damaged,
        held,
        name,
      })}
    </motion.span>
  )
}
