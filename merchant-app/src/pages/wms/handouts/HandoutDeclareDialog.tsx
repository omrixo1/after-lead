import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PackagePlus, Printer } from 'lucide-react'
import { Button, toast } from '@afterlead/ui'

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
import { QtyInput } from './handout-ui'
import { bagKindLabel, errText, makeableTemplates, templateContents } from './handout-utils'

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
    <Modal open={props.open} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <ModalContent size="md">
        {props.open && props.handout ? (
          <DeclareBody {...props} handout={props.handout} busy={busy} setBusy={setBusy} />
        ) : null}
      </ModalContent>
    </Modal>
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
  const usedOf = (variantId: string) =>
    rows.reduce((s, r) => {
      if (r.kitLines) {
        const line = r.kitLines.find((l) => l.variantId === variantId)
        return s + (line ? line.qty * countOf(r) : 0)
      }
      return r.variantId === variantId ? s + r.size * countOf(r) : s
    }, 0)
  const unitsOver = (variantId: string) => usedOf(variantId) - (handout.lines.find((l) => l.variantId === variantId)?.held ?? 0)
  const planBags = rows.reduce((s, r) => s + countOf(r), 0)
  const planOverLine = handout.lines.find((l) => unitsOver(l.variantId) > 0)
  const planOver = planOverLine
    ? { title: planOverLine.variant?.title ?? planOverLine.variantId, variantId: planOverLine.variantId }
    : null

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
      toast.success(t('wmsHandout.declare.done', { parcels, name: res.label.name }))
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
                name: selected.name,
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

  const close = () => {
    if (!busy) onClose()
  }

  return (
    <>
      <ModalHeader
        icon={label ? <Printer className="size-4" strokeWidth={2} /> : <PackagePlus className="size-4" strokeWidth={2} />}
        title={label ? t('wmsHandout.declare.labels') : t('wmsHandout.declare.title')}
        description={label ? t('wmsHandout.declare.labelsHint') : handout.worker.name}
        onClose={close}
      />
      <ModalBody>
        {label ? (
          <>
            <p className="text-sm font-medium">{label.name}</p>
            <div>
              <ModalFieldLabel>{t('wmsHandout.declare.labelsCount')}</ModalFieldLabel>
              <QtyInput
                label={t('wmsHandout.declare.labelsCount')}
                value={label.count}
                min={1}
                max={500}
                onChange={(n) => setLabel({ ...label, count: n })}
              />
            </div>
          </>
        ) : (
          <>
            {rows.length > 0 ? (
              <div className="grid gap-2" aria-label={t('wmsHandout.declare.planTitle')}>
                <div>
                  <h3 className="text-heading-md">{t('wmsHandout.declare.planTitle')}</h3>
                  <p className="text-details text-neutral-500">{t('wmsHandout.declare.planHint')}</p>
                </div>
                <ul className="grid gap-2">
                  {rows.map((r) => (
                    <li key={r.key} className="grid gap-1.5 rounded-[10px] border border-neutral-200 p-3 dark:border-[#222227]">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate">
                          {r.kitLines
                            ? `${r.title} · ${r.kitLines.map((l) => `${l.qty} ${l.title}`).join(' + ')}`
                            : (
                              <>
                                {r.title} · <span className="font-medium">{bagKindLabel(t, r.size)}</span>
                              </>
                            )}
                        </span>
                        <span className="text-body-sm text-neutral-500">{t('wmsHandout.declare.planTarget', { n: r.target })}</span>
                      </div>
                      <QtyInput
                        label={r.kitLines ? r.title : `${r.title} · ${bagKindLabel(t, r.size) ?? ''}`}
                        value={countOf(r)}
                        min={0}
                        invalid={r.kitLines ? r.kitLines.some((l) => unitsOver(l.variantId) > 0) : unitsOver(r.variantId) > 0}
                        onChange={(n) => setActual((prev) => ({ ...prev, [r.key]: n }))}
                      />
                    </li>
                  ))}
                </ul>
                {planOver ? (
                  <ModalFieldHelp error>
                    {t('wmsHandout.declare.planOver', { title: planOver.title, n: unitsOver(planOver.variantId) })}
                  </ModalFieldHelp>
                ) : null}
                <Button loading={busy} disabled={busy || planBags <= 0 || Boolean(planOver)} onClick={() => void submitPlan()}>
                  {t('wmsHandout.declare.planSubmit', { n: planBags })}
                </Button>
              </div>
            ) : null}
            {rows.length > 0 && options.length > 0 ? (
              <h3 className="text-body-md">{t('wmsHandout.declare.planOther')}</h3>
            ) : null}
            {templatesQ.isLoading ? null : options.length === 0 ? (
              rows.length > 0 ? null : <p className="text-sm text-neutral-500">{t('wmsHandout.declare.none')}</p>
            ) : (
              <>
                <div>
                  <ModalFieldLabel>{t('wmsHandout.declare.template')}</ModalFieldLabel>
                  <Select
                    value={selected?.id}
                    onValueChange={(v) => {
                      setTemplateId(v)
                      setParcels(1)
                    }}
                  >
                    <SelectTrigger className="w-full" aria-label={t('wmsHandout.declare.template')}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {options.map((o) => (
                        <SelectItem key={o.id} value={o.id}>
                          {[bagKindLabel(t, o.packQty), o.name].filter(Boolean).join(' · ')}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selected ? (
                    <ModalFieldHelp>
                      {templateContents(selected)}
                      {selected.packQty != null && selected.packQty > 1
                        ? ` · ${t('wmsHandout.declare.consumes', { n: selected.packQty })}`
                        : ''}
                    </ModalFieldHelp>
                  ) : null}
                </div>
                <div>
                  <ModalFieldLabel>{t('wmsHandout.declare.parcels')}</ModalFieldLabel>
                  <QtyInput
                    label={t('wmsHandout.declare.parcels')}
                    value={parcels}
                    min={1}
                    max={selected?.maxParcels}
                    invalid={selected != null && parcels > selected.maxParcels}
                    onChange={setParcels}
                  />
                  {selected ? <ModalFieldHelp>{t('wmsHandout.declare.max', { n: selected.maxParcels })}</ModalFieldHelp> : null}
                </div>
              </>
            )}
          </>
        )}
        {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
      </ModalBody>
      {label ? (
        <ModalFooter
          cancelLabel={t('wmsHandout.declare.skipLabels')}
          onCancel={close}
          confirmLabel={t('wmsHandout.declare.printLabels', { n: label.count })}
          confirmDisabled={busy || label.count < 1}
          confirmLoading={busy}
          onConfirm={() => void print()}
        />
      ) : (
        <ModalFooter
          cancelLabel={t('common.cancel')}
          onCancel={close}
          confirmLabel={t('wmsHandout.declare.submit')}
          confirmDisabled={busy || !selected || parcels < 1 || parcels > (selected?.maxParcels ?? 0)}
          confirmLoading={busy}
          onConfirm={() => void submit()}
        />
      )}
    </>
  )
}
