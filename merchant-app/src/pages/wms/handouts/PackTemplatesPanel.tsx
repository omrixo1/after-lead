import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Boxes, Plus, Printer, Sparkles, X } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  ImageThumb,
  StatusBadge,
  toast,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { TabBarActions } from '@/components/layout/UrlTabs'
import { TablePageSkeleton } from '@/components/skeletons/page-skeletons'
import { useI18n } from '@/lib/i18n'
import type { VariantSearchHit } from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  createPackTemplate,
  fetchPackTemplates,
  fetchTemplateSuggestions,
  updatePackTemplate,
  type PackTemplate,
  type TemplateSuggestion,
} from '@/lib/wms-handout-api'

import { printTemplateLabels } from './handout-print'
import { ErrorNote, Field, QtyInput } from './handout-ui'
import { bagKindLabel, control, errText, hitTitle, templateContents } from './handout-utils'
import { VariantPicker } from './VariantPicker'

type DraftLine = { variantId: string; title: string; sku: string | null; imageUrl: string | null; qty: number }

/** Modèles de colis prêts: list, best-selling suggestions, create, (de)activate, print labels. */
export function PackTemplatesPanel({ warehouseId }: { warehouseId: string | null }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const [creating, setCreating] = useState<DraftLine[] | null>(null)
  const [labelsFor, setLabelsFor] = useState<PackTemplate | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const listQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'templates', 'all') : ['orders', 'handouts', 'templates', 'off'],
    queryFn: () => fetchPackTemplates(token!, true),
    enabled: Boolean(token && scope),
    staleTime: 30_000,
  })
  const suggestionsQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'suggestions') : ['orders', 'handouts', 'suggestions', 'off'],
    queryFn: () => fetchTemplateSuggestions(token!),
    enabled: Boolean(token && scope),
    staleTime: 5 * 60_000,
  })

  const refresh = () => {
    if (scope) void qc.invalidateQueries({ queryKey: queryKeys.orders.wmsHandouts(scope) })
  }

  async function toggle(tpl: PackTemplate) {
    if (!token) return
    setBusyId(tpl.id)
    try {
      await updatePackTemplate(token, tpl.id, { active: !tpl.active })
      toast.success(t('wmsHandout.tpl.updated'))
      refresh()
    } catch (e) {
      toast.error(errText(e, t('common.error')))
    } finally {
      setBusyId(null)
    }
  }

  function fromSuggestion(s: TemplateSuggestion) {
    setCreating(
      s.lines.map((l) => ({
        variantId: l.variantId,
        title: l.variant?.title ?? l.variantId,
        sku: l.variant?.sku ?? null,
        imageUrl: l.variant?.imageUrl ?? null,
        qty: l.qty,
      })),
    )
  }

  if (listQ.isLoading) return <TablePageSkeleton />
  const templates = listQ.data ?? []
  const suggestions = suggestionsQ.data?.items ?? []

  return (
    <div className="flex flex-col gap-3">
      <TabBarActions fallbackClassName="flex justify-end">
        <Button size="sm" onClick={() => setCreating([])}>
          <Plus className="size-4" />
          {t('wmsHandout.tpl.new')}
        </Button>
      </TabBarActions>

      {suggestions.length > 0 ? (
        <div className="rounded-xl border border-surface-border bg-surface-2 p-3 shadow-card">
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="size-4 text-amber-500" />
            {t('wmsHandout.tpl.suggestions', { days: suggestionsQ.data?.days ?? 30 })}
          </p>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {suggestions.map((s) => (
              <li key={s.name} className="flex items-center gap-2 rounded-lg border border-surface-border px-2.5 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={s.name}>
                    {s.name}
                  </p>
                  <p className="text-xs text-neutral-500">{t('wmsHandout.tpl.suggestion.orders', { n: s.orders })}</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => fromSuggestion(s)}>
                  {t('wmsHandout.tpl.suggestion.create')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {templates.length === 0 ? (
        <EmptyState icon={Boxes} title={t('wmsHandout.tpl.empty.title')} description={t('wmsHandout.tpl.empty.body')} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.tpl.col.code')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.tpl.col.contents')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.tpl.col.stock')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.tpl.col.free')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.tpl.col.status')}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {templates.map((tpl) => {
                const wh = warehouseId ? tpl.stock.byWarehouse.find((s) => s.warehouseId === warehouseId) : null
                const parcels = warehouseId ? wh?.qtyParcels ?? 0 : tpl.stock.parcels
                const free = warehouseId ? wh?.free ?? 0 : tpl.stock.free
                return (
                  <tr key={tpl.id} className={cn('border-t border-neutral-100 dark:border-white/[0.06]', !tpl.active && 'opacity-60')}>
                    <td className="px-3 py-2 font-mono font-semibold">{tpl.code}</td>
                    <td className="px-3 py-2">
                      <p className="font-medium">
                        {bagKindLabel(t, tpl.packQty) ? (
                          <span className="me-1.5 rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-semibold dark:bg-white/10">
                            {bagKindLabel(t, tpl.packQty)}
                          </span>
                        ) : null}
                        {tpl.name}
                      </p>
                      <p className="text-xs text-neutral-500">{templateContents(tpl)}</p>
                    </td>
                    <td className="px-3 py-2 text-end tabular-nums">{parcels}</td>
                    <td className="px-3 py-2 text-end font-medium tabular-nums">{free}</td>
                    <td className="px-3 py-2">
                      <StatusBadge tone={tpl.active ? 'green' : 'slate'}>
                        {tpl.active ? t('wmsHandout.tpl.active') : t('wmsHandout.tpl.inactive')}
                      </StatusBadge>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setLabelsFor(tpl)}>
                          <Printer className="size-4" />
                          {t('wmsHandout.tpl.labels')}
                        </Button>
                        <Button size="sm" variant="secondary" loading={busyId === tpl.id} onClick={() => void toggle(tpl)}>
                          {tpl.active ? t('wmsHandout.tpl.deactivate') : t('wmsHandout.tpl.activate')}
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <TemplateCreateDialog
        initial={creating}
        warehouseId={warehouseId}
        onClose={() => setCreating(null)}
        onCreated={(tpl) => {
          toast.success(t('wmsHandout.tpl.created', { code: tpl.code }))
          refresh()
        }}
      />
      <TemplateLabelsDialog template={labelsFor} onClose={() => setLabelsFor(null)} />
    </div>
  )
}

function TemplateCreateDialog(props: {
  initial: DraftLine[] | null
  warehouseId: string | null
  onClose: () => void
  onCreated: (tpl: PackTemplate) => void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={props.initial != null} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <DialogContent className="max-w-xl bg-surface-2">
        {props.initial != null ? (
          <TemplateCreateDialogBody key="create" {...props} busy={busy} setBusy={setBusy} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function TemplateCreateDialogBody({
  initial,
  warehouseId,
  onClose,
  onCreated,
  busy,
  setBusy,
}: {
  initial: DraftLine[] | null
  warehouseId: string | null
  onClose: () => void
  onCreated: (tpl: PackTemplate) => void
} & { busy: boolean; setBusy: (b: boolean) => void }) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [lines, setLines] = useState<DraftLine[]>(initial ?? [])
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  function add(hit: VariantSearchHit) {
    setLines((prev) =>
      prev.some((l) => l.variantId === hit.id)
        ? prev.map((l) => (l.variantId === hit.id ? { ...l, qty: l.qty + 1 } : l))
        : [
            ...prev,
            { variantId: hit.id, title: hitTitle(hit), sku: hit.sku, imageUrl: hit.imageUrl ?? hit.product.imageUrl ?? null, qty: 1 },
          ],
    )
  }

  async function submit() {
    if (!token || !lines.length) return
    setBusy(true)
    setError(null)
    try {
      const tpl = await createPackTemplate(token, {
        name: name.trim() || null,
        lines: lines.map((l) => ({ variantId: l.variantId, qty: l.qty })),
      })
      onCreated(tpl)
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
      <DialogTitle>{t('wmsHandout.tpl.create.title')}</DialogTitle>
      <DialogDescription>{t('wmsHandout.tpl.create.intro')}</DialogDescription>
    </DialogHeader>
    <div className="flex flex-col gap-3 px-4 pb-4">
      <VariantPicker warehouseId={warehouseId} onPick={add} />
      {lines.length > 0 ? (
        <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
          {lines.map((l) => (
            <li key={l.variantId} className="flex items-center gap-2 px-3 py-2">
              <ImageThumb src={l.imageUrl ?? undefined} name={l.title} size={28} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{l.title}</p>
                {l.sku ? <p className="truncate text-xs text-muted-foreground">{l.sku}</p> : null}
              </div>
              <QtyInput
                label={t('wmsHandout.open.qty')}
                value={l.qty}
                min={1}
                onChange={(n) => setLines((prev) => prev.map((x) => (x.variantId === l.variantId ? { ...x, qty: n } : x)))}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('wmsHandout.open.remove')}
                onClick={() => setLines((prev) => prev.filter((x) => x.variantId !== l.variantId))}
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Field label={t('wmsHandout.tpl.create.name')}>
        <input className={control} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      </Field>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </div>
    <DialogFooter>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        {t('common.cancel')}
      </Button>
      <Button loading={busy} disabled={busy || !lines.length || lines.some((l) => l.qty < 1)} onClick={() => void submit()}>
        {t('wmsHandout.tpl.create.submit')}
      </Button>
    </DialogFooter>
    </>
  )
}

function TemplateLabelsDialog(props: { template: PackTemplate | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={props.template != null} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <DialogContent className="max-w-sm bg-surface-2">
        {props.template != null ? (
          <TemplateLabelsDialogBody key={props.template.id} {...props} busy={busy} setBusy={setBusy} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function TemplateLabelsDialogBody({
  template,
  onClose,
  busy,
  setBusy,
}: { template: PackTemplate | null; onClose: () => void } & { busy: boolean; setBusy: (b: boolean) => void }) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [count, setCount] = useState(Math.max(1, template?.stock.free ?? 1))

  async function print() {
    if (!token || !template) return
    setBusy(true)
    try {
      await printTemplateLabels(token, template.id, template.code, count)
      onClose()
    } catch (e) {
      toast.error(errText(e, t('common.error')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
    <DialogHeader className="px-4 pt-4">
      <DialogTitle>{t('wmsHandout.tpl.labels.title', { code: template?.code ?? '' })}</DialogTitle>
      <DialogDescription>{template?.name}</DialogDescription>
    </DialogHeader>
    <div className="px-4 pb-4">
      <Field label={t('wmsHandout.tpl.labels.count')}>
        <QtyInput label={t('wmsHandout.tpl.labels.count')} value={count} min={1} max={500} onChange={setCount} />
      </Field>
    </div>
    <DialogFooter>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        {t('common.cancel')}
      </Button>
      <Button loading={busy} disabled={busy || count < 1} onClick={() => void print()}>
        <Printer className="size-4" />
        {t('wmsHandout.tpl.labels.print')}
      </Button>
    </DialogFooter>
    </>
  )
}
