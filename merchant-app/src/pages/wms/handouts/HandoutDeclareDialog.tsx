import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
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
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { ApiError } from '@/lib/api'
import {
  declareParcels,
  fetchHandout,
  fetchPackTemplates,
  type HandoutDetail,
} from '@/lib/wms-handout-api'

import { declareRows, type DeclareRow } from './handout-plan'
import { printTemplateLabels } from './handout-print'
import { ErrorNote, Field, QtyInput } from './handout-ui'
import { bagKindLabel, control, errText, makeableTemplates, templateContents } from './handout-utils'

type Props = {
  open: boolean
  onClose: () => void
  handout: HandoutDetail | null
  onDone: (h: HandoutDetail) => void
  /** PARCEL_ONLY Emballage: declare packed stock only — no template/order labels. */
  noLabels?: boolean
}

/** Declare pre-packed parcels made from a handout, then print one template label per parcel. */
export function HandoutDeclareDialog(props: Props) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={props.open} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <DialogContent className="max-w-lg bg-surface-2">
        {props.open && props.handout ? (
          <DeclareBody {...props} handout={props.handout} busy={busy} setBusy={setBusy} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function DeclareBody({
  onClose,
  handout,
  onDone,
  busy,
  setBusy,
  noLabels = false,
}: Props & { handout: HandoutDetail; busy: boolean; setBusy: (b: boolean) => void }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const [templateId, setTemplateId] = useState('')
  const [parcels, setParcels] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [label, setLabel] = useState<{ templateId: string; code: string; name: string; count: number } | null>(null)

  const templatesQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'templates', 'active') : ['orders', 'handouts', 'templates', 'off'],
    queryFn: () => fetchPackTemplates(token!),
    enabled: Boolean(token && scope),
    staleTime: 60_000,
  })
  const options = useMemo(
    () => makeableTemplates(templatesQ.data ?? [], handout),
    [templatesQ.data, handout],
  )
  const selected = options.find((o) => o.id === templateId) ?? options[0] ?? null
  // Manager's targets per format, pre-filled with what is left to prepare; the packer adjusts the real counts.
  const rows = useMemo(() => declareRows(handout, templatesQ.data ?? []), [handout, templatesQ.data])
  const [actual, setActual] = useState<Record<string, number>>({})
  const countOf = (r: DeclareRow) => actual[r.key] ?? r.target
  const unitsOver = (variantId: string) =>
    rows.filter((r) => r.variantId === variantId).reduce((s, r) => s + r.size * countOf(r), 0) -
    (handout.lines.find((l) => l.variantId === variantId)?.held ?? 0)
  const planBags = rows.reduce((s, r) => s + countOf(r), 0)
  const planOver = rows.find((r) => unitsOver(r.variantId) > 0)

  async function submitPlan() {
    if (!token) return
    setBusy(true)
    setError(null)
    let last: HandoutDetail = handout
    let declared = 0
    try {
      for (const r of rows) {
        const n = countOf(r)
        if (n <= 0) continue
        const res = await declareParcels(token, handout.id, { templateId: r.templateId, parcels: n })
        last = res.handout
        declared += n
      }
      toast.success(t('wmsHandout.declare.planDone', { n: declared }))
      onDone(last)
      setActual({})
      if (noLabels) onClose()
    } catch (e) {
      // Some rows may already be booked: refresh, then show the error (never retry blindly).
      if (declared > 0) onDone(last)
      setError(errText(e, t('common.error')))
    } finally {
      setBusy(false)
    }
  }

  async function submit() {
    if (!token || !selected) return
    setBusy(true)
    setError(null)
    const beforePrepacked = handout.totals.prepacked
    try {
      const res = await declareParcels(token, handout.id, { templateId: selected.id, parcels })
      toast.success(t('wmsHandout.declare.done', { parcels, code: res.label.code }))
      onDone(res.handout)
      if (noLabels) {
        onClose()
        return
      }
      setLabel({ templateId: selected.id, code: res.label.code, name: res.label.name, count: res.label.parcels })
    } catch (e) {
      // Timeout/network after a slow write: never tell the user to retry blindly — re-fetch.
      if (e instanceof ApiError && (e.code === 'TIMEOUT' || e.code === 'NETWORK')) {
        try {
          const fresh = await fetchHandout(token, handout.id)
          onDone(fresh)
          if (fresh.totals.prepacked > beforePrepacked) {
            toast.success(
              t('wmsHandout.declare.done', {
                parcels: fresh.totals.prepacked - beforePrepacked,
                code: selected.code,
              }),
            )
            if (noLabels) onClose()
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

  async function print() {
    if (!token || !label) return
    setBusy(true)
    try {
      await printTemplateLabels(token, label.templateId, label.code, label.count)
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
      <DialogTitle>{label ? t('wmsHandout.declare.labels') : t('wmsHandout.declare.title')}</DialogTitle>
      <DialogDescription>{label ? t('wmsHandout.declare.labelsHint') : handout.worker.name}</DialogDescription>
    </DialogHeader>
    <div className="flex flex-col gap-3 px-4 pb-4">
      {label ? (
        <>
          <p className="text-sm">
            <span className="font-mono font-semibold">{label.code}</span> — {label.name}
          </p>
          <Field label={t('wmsHandout.tpl.labels.count')}>
            <QtyInput
              label={t('wmsHandout.tpl.labels.count')}
              value={label.count}
              min={1}
              max={500}
              onChange={(n) => setLabel({ ...label, count: n })}
            />
          </Field>
        </>
      ) : (
        <>
        {rows.length > 0 ? (
        <section className="flex flex-col gap-2 rounded-lg border border-surface-border p-3" aria-label={t('wmsHandout.declare.planTitle')}>
          <div>
            <h3 className="text-sm font-semibold">{t('wmsHandout.declare.planTitle')}</h3>
            <p className="text-xs text-muted-foreground">{t('wmsHandout.declare.planHint')}</p>
          </div>
          <ul className="flex flex-col gap-1.5">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {r.title} · <span className="font-medium">{bagKindLabel(t, r.size)}</span>
                </span>
                <span className="text-xs text-muted-foreground">{t('wmsHandout.declare.planTarget', { n: r.target })}</span>
                <QtyInput
                  label={`${r.title} · ${bagKindLabel(t, r.size) ?? ''}`}
                  value={countOf(r)}
                  min={0}
                  invalid={unitsOver(r.variantId) > 0}
                  onChange={(n) => setActual((prev) => ({ ...prev, [r.key]: n }))}
                />
              </li>
            ))}
          </ul>
          {planOver ? (
            <p className="text-xs text-red-600 dark:text-red-400">
              {t('wmsHandout.declare.planOver', { title: planOver.title, n: unitsOver(planOver.variantId) })}
            </p>
          ) : null}
          <Button loading={busy} disabled={busy || planBags <= 0 || Boolean(planOver)} onClick={() => void submitPlan()}>
            {t('wmsHandout.declare.planSubmit', { n: planBags })}
          </Button>
        </section>
        ) : null}
        {rows.length > 0 && options.length > 0 ? (
          <h3 className="text-sm font-semibold">{t('wmsHandout.declare.planOther')}</h3>
        ) : null}
        {templatesQ.isLoading ? null : options.length === 0 ? (
          rows.length > 0 ? null :
        <p className="text-sm text-muted-foreground">{t('wmsHandout.declare.none')}</p>
      ) : (
        <>
          <Field label={t('wmsHandout.declare.template')}>
            <select
              className={control}
              value={selected?.id ?? ''}
              onChange={(e) => {
                setTemplateId(e.target.value)
                setParcels(1)
              }}
            >
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {[bagKindLabel(t, o.packQty), o.name].filter(Boolean).join(' · ')} — {o.code}
                </option>
              ))}
            </select>
          </Field>
          {selected ? (
            <p className="text-xs text-muted-foreground">
              {templateContents(selected)}
              {selected.packQty != null && selected.packQty > 1
                ? ` · ${t('wmsHandout.declare.consumes', { n: selected.packQty })}`
                : ''}
            </p>
          ) : null}
          <Field
            label={t('wmsHandout.declare.parcels')}
            hint={selected ? t('wmsHandout.declare.max', { n: selected.maxParcels }) : undefined}
          >
            <QtyInput
              label={t('wmsHandout.declare.parcels')}
              value={parcels}
              min={1}
              max={selected?.maxParcels}
              invalid={selected != null && parcels > selected.maxParcels}
              onChange={setParcels}
            />
          </Field>
        </>
        )}
        </>
      )}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </div>
    <DialogFooter>
      {label ? (
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('wmsHandout.declare.skipLabels')}
          </Button>
          <Button loading={busy} disabled={busy || label.count < 1} onClick={() => void print()}>
            <Printer className="size-4" />
            {t('wmsHandout.declare.printLabels', { n: label.count })}
          </Button>
        </>
      ) : (
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={busy}
            disabled={busy || !selected || parcels < 1 || parcels > (selected?.maxParcels ?? 0)}
            onClick={() => void submit()}
          >
            {t('wmsHandout.declare.submit')}
          </Button>
        </>
      )}
    </DialogFooter>
    </>
  )
}
