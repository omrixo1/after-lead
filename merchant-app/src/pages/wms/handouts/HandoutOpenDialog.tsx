import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PackagePlus, X } from 'lucide-react'
import { ImageThumb, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  ConfirmModal,
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useI18n } from '@/lib/i18n'
import type { VariantSearchHit } from '@/lib/inventory-api'
import { createEmployee } from '@/lib/team-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { ApiError } from '@/lib/api'
import {
  addHandoutLines,
  fetchHandout,
  fetchHandoutSources,
  fetchHandoutWorkers,
  fetchHandouts,
  HANDOUT_TAKES_RESERVED,
  openHandout,
  type HandoutDetail,
  type HandoutListItem,
  type HandoutSource,
} from '@/lib/wms-handout-api'
import { cn } from '@/lib/utils'

import { QtyInput } from './handout-ui'
import { looseUnits, plannedUnits, toPlan } from './handout-plan'
import { bagKindLabel, control, errText, hitTitle } from './handout-utils'
import { useLocationsOff } from './use-return-locations'
import { VariantPicker } from './VariantPicker'

type Draft = {
  variantId: string
  title: string
  sku: string | null
  imageUrl: string | null
  qty: number
  sources: HandoutSource[] | null
  fromLocationId: string | null
  /** Pack format sizes of this product (1 = unit, N = pack ×N): ×1 / ×2 / ×3 by default. */
  formats: number[]
  /** Split by format the packer must prepare (bags per size); the remainder stays loose. */
  counts: Record<number, number>
}

/** Morning handout (or top-up): scan / search products, pick the source location, hand them to a worker. */
type Props = {
  open: boolean
  onClose: () => void
  warehouses: Array<{ id: string; name: string }>
  defaultWarehouseId: string | null
  /** Set when completing an existing handout: worker and warehouse are fixed. */
  topUp?: { id: string; worker: { userId: string; name: string }; warehouseId: string } | null
  openHandouts: HandoutListItem[]
  onDone: (h: HandoutDetail) => void
}

export function HandoutOpenDialog(props: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const close = () => {
    if (!busy) props.onClose()
  }
  return (
    <Modal open={props.open} onOpenChange={(v) => !v && close()}>
      <ModalContent size="lg">
        <ModalHeader
          icon={<PackagePlus className="size-4" strokeWidth={2} />}
          title={props.topUp ? t('wmsHandout.open.topUpTitle', { name: props.topUp.worker.name }) : t('wmsHandout.open.title')}
          description={t('wmsHandout.subtitle')}
          onClose={close}
        />
        {props.open ? <OpenBody key={props.topUp?.id ?? 'new'} {...props} busy={busy} setBusy={setBusy} /> : null}
      </ModalContent>
    </Modal>
  )
}

function OpenBody({
  onClose,
  warehouses,
  defaultWarehouseId,
  topUp,
  openHandouts,
  onDone,
  busy,
  setBusy,
}: Props & { busy: boolean; setBusy: (b: boolean) => void }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const locationsOff = useLocationsOff()
  const [warehouseId, setWarehouseId] = useState<string>(topUp?.warehouseId ?? defaultWarehouseId ?? warehouses[0]?.id ?? '')
  const [workerId, setWorkerId] = useState(topUp?.worker.userId ?? '')
  const [lines, setLines] = useState<Draft[]>([])
  const [error, setError] = useState<string | null>(null)
  const [addingPacker, setAddingPacker] = useState(false)
  const [packerName, setPackerName] = useState('')
  const [packerPhone, setPackerPhone] = useState('')
  const [packerBusy, setPackerBusy] = useState(false)
  const [reservedPrompt, setReservedPrompt] = useState<string | null>(null)
  const optional = `(${t('address.optional')})`

  const workersQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'list', 'workers') : ['orders', 'handouts', 'workers', 'off'],
    queryFn: () => fetchHandoutWorkers(token!),
    enabled: Boolean(token && scope && !topUp),
    staleTime: 5 * 60_000,
  })
  const workers = workersQ.data ?? []
  const existing = !topUp && workerId ? openHandouts.find((h) => h.worker.userId === workerId && h.status === 'OPEN') : null

  async function savePacker() {
    if (!token || !packerName.trim()) return
    setPackerBusy(true)
    try {
      // Same endpoint as Réglages › « Ajouter un employé » (no password = floor preparateur without app access).
      const w = await createEmployee(token, {
        fullName: packerName.trim(),
        role: 'PREPARATEUR',
        ...(packerPhone.trim() ? { phone: packerPhone.trim() } : {}),
      })
      await workersQ.refetch()
      setWorkerId(w.userId)
      setPackerName('')
      setPackerPhone('')
      setAddingPacker(false)
      toast.success(t('wmsHandout.open.packerAdded', { name: w.name }))
    } catch (e) {
      setError(errText(e, t('common.error')))
    } finally {
      setPackerBusy(false)
    }
  }

  async function addHit(hit: VariantSearchHit) {
    if (!token || !warehouseId) return
    if (lines.some((l) => l.variantId === hit.id)) {
      setLines((prev) => prev.map((l) => (l.variantId === hit.id ? { ...l, qty: l.qty + 1 } : l)))
      return
    }
    const draft: Draft = {
      variantId: hit.id,
      title: hitTitle(hit),
      sku: hit.sku,
      imageUrl: hit.imageUrl ?? hit.product.imageUrl ?? null,
      qty: 1,
      sources: null,
      fromLocationId: null,
      formats: [...new Set([1, ...(hit.formats ?? [])])].sort((a, b) => a - b),
      counts: {},
    }
    setLines((prev) => [...prev, draft])
    const sources = await fetchHandoutSources(token, warehouseId, hit.id).catch(() => [] as HandoutSource[])
    setLines((prev) =>
      prev.map((l) => (l.variantId === hit.id ? { ...l, sources, fromLocationId: sources[0]?.locationId ?? null } : l)),
    )
  }

  const physicalOf = (l: Draft) => l.sources?.find((s) => s.locationId === l.fromLocationId)?.physical ?? 0
  const units = useMemo(() => lines.reduce((n, l) => n + l.qty, 0), [lines])
  const invalid = lines.some(
    (l) => l.qty <= 0 || !l.fromLocationId || l.qty > physicalOf(l) || looseUnits(l.qty, l.counts) < 0,
  )

  async function submit(allowReserved = false) {
    if (!token) return
    if (!lines.length) {
      setError(t('wmsHandout.open.empty'))
      return
    }
    setBusy(true)
    setError(null)
    const payload = lines.map((l) => ({
      variantId: l.variantId,
      qty: l.qty,
      fromLocationId: l.fromLocationId,
      packPlan: toPlan(l.counts),
    }))
    try {
      const h = topUp
        ? await addHandoutLines(token, topUp.id, payload, { allowReserved })
        : await openHandout(token, { warehouseId, workerUserId: workerId, lines: payload, allowReserved })
      toast.success(t('wmsHandout.open.done', { n: units, name: h.worker.name }))
      onDone(h)
      onClose()
    } catch (e) {
      if (e instanceof ApiError && e.code === HANDOUT_TAKES_RESERVED) {
        setReservedPrompt(errText(e, t('wmsHandout.reserved.title')))
        return
      }
      if (e instanceof ApiError && (e.code === 'TIMEOUT' || e.code === 'NETWORK')) {
        try {
          if (topUp) {
            const fresh = await fetchHandout(token, topUp.id)
            onDone(fresh)
            toast.success(t('wmsHandout.open.done', { n: units, name: fresh.worker.name }))
            onClose()
            return
          } else {
            const list = await fetchHandouts(token, { warehouseId })
            const found = list.items.find(
              (row) => row.status === 'OPEN' && row.worker.userId === workerId && row.totals.taken > 0,
            )
            if (found) {
              const fresh = await fetchHandout(token, found.id)
              toast.success(t('wmsHandout.open.done', { n: fresh.totals.taken, name: fresh.worker.name }))
              onDone(fresh)
              onClose()
              return
            }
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

  const floorWorkers = workers.filter((w) => w.worker)
  const otherWorkers = workers.filter((w) => !w.worker)

  return (
    <>
      <ModalBody>
        {!topUp ? (
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <ModalFieldLabel>{t('wmsHandout.open.worker')}</ModalFieldLabel>
              <Select value={workerId || '__pick__'} onValueChange={(v) => setWorkerId(v === '__pick__' ? '' : v)}>
                <SelectTrigger className="w-full" aria-label={t('wmsHandout.open.worker')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__pick__">{t('wmsHandout.open.pickWorker')}</SelectItem>
                  {floorWorkers.length > 0 ? (
                    <SelectGroup>
                      <SelectLabel>{t('wmsHandout.open.worker')}</SelectLabel>
                      {floorWorkers.map((w) => (
                        <SelectItem key={w.userId} value={w.userId}>
                          {w.phone ? `${w.name} · ${w.phone}` : w.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ) : null}
                  {otherWorkers.length > 0 ? (
                    <SelectGroup>
                      <SelectLabel>{t('wmsHandout.open.otherMembers')}</SelectLabel>
                      {otherWorkers.map((w) => (
                        <SelectItem key={w.userId} value={w.userId}>
                          {w.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ) : null}
                </SelectContent>
              </Select>
              {!addingPacker ? (
                <button
                  type="button"
                  className="mt-1.5 text-[13px] font-medium text-sky-700 hover:underline dark:text-sky-300"
                  onClick={() => setAddingPacker(true)}
                >
                  {t('wmsHandout.open.addPacker')}
                </button>
              ) : (
                <div className="mt-3 grid gap-3">
                  <div>
                    <ModalFieldLabel htmlFor="handout-packer-name">{t('wmsHandout.open.packerName')}</ModalFieldLabel>
                    <input
                      id="handout-packer-name"
                      className={control}
                      value={packerName}
                      onChange={(e) => setPackerName(e.target.value)}
                    />
                  </div>
                  <div>
                    <ModalFieldLabel htmlFor="handout-packer-phone" optional optionalLabel={optional}>
                      {t('wmsHandout.open.packerPhone')}
                    </ModalFieldLabel>
                    <input
                      id="handout-packer-phone"
                      className={control}
                      value={packerPhone}
                      onChange={(e) => setPackerPhone(e.target.value)}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" loading={packerBusy} disabled={packerBusy || !packerName.trim()} onClick={() => void savePacker()}>
                      {t('wmsHandout.open.packerSave')}
                    </Button>
                    <Button type="button" size="sm" variant="secondary" disabled={packerBusy} onClick={() => setAddingPacker(false)}>
                      {t('common.cancel')}
                    </Button>
                  </div>
                </div>
              )}
            </div>
            {warehouses.length > 1 ? (
              <div>
                <ModalFieldLabel>{t('wmsHandout.open.warehouse')}</ModalFieldLabel>
                <Select value={warehouseId} disabled={lines.length > 0} onValueChange={setWarehouseId}>
                  <SelectTrigger className="w-full" aria-label={t('wmsHandout.open.warehouse')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>
        ) : null}
        {existing ? (
          <p className="text-[13px] text-sky-800 dark:text-sky-200">
            {t('wmsHandout.open.existing', { name: existing.worker.name })}
          </p>
        ) : null}

        <VariantPicker
          warehouseId={warehouseId}
          onPick={(h) => void addHit(h)}
          autoFocus={Boolean(topUp)}
          inlineResults
          blockOutOfStock
        />

        {lines.length > 0 ? (
          <ul className="grid gap-2">
            {lines.map((l) => {
              const physical = physicalOf(l)
              const over = l.fromLocationId != null && l.qty > physical
              return (
                <li key={l.variantId} className="grid gap-2 rounded-[10px] border border-neutral-200 p-3 dark:border-[#222227]">
                  <div className="flex items-center gap-2">
                    <ImageThumb src={l.imageUrl ?? undefined} name={l.title} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{l.title}</p>
                      {l.sku ? <p className="truncate text-[12px] text-neutral-500">{l.sku}</p> : null}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('wmsHandout.open.remove')}
                      onClick={() => setLines((prev) => prev.filter((x) => x.variantId !== l.variantId))}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                    {locationsOff ? (
                      <p className="text-[13px] tabular-nums text-neutral-500">
                        {l.sources && !l.sources.length
                          ? t('wmsHandout.open.noSource')
                          : t('wmsHandout.open.stockOnly', { n: physical })}
                      </p>
                    ) : (
                      <div>
                        <ModalFieldLabel>{t('wmsHandout.open.from')}</ModalFieldLabel>
                        <Select
                          value={l.fromLocationId ?? '__none__'}
                          disabled={!l.sources?.length}
                          onValueChange={(v) =>
                            setLines((prev) =>
                              prev.map((x) => (x.variantId === l.variantId ? { ...x, fromLocationId: v === '__none__' ? null : v } : x)),
                            )
                          }
                        >
                          <SelectTrigger className="w-full" aria-label={t('wmsHandout.open.from')}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {l.sources && !l.sources.length ? (
                              <SelectItem value="__none__">{t('wmsHandout.open.noSource')}</SelectItem>
                            ) : null}
                            {!l.fromLocationId && l.sources?.length ? (
                              <SelectItem value="__none__" disabled>
                                {t('wmsHandout.open.from')}
                              </SelectItem>
                            ) : null}
                            {(l.sources ?? []).map((s) => (
                              <SelectItem key={s.locationId} value={s.locationId}>
                                {t('wmsHandout.open.source', { code: s.code, n: s.physical })}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    <div>
                      <ModalFieldLabel>{t('wmsHandout.open.qty')}</ModalFieldLabel>
                      <QtyInput
                        label={t('wmsHandout.open.qty')}
                        value={l.qty}
                        min={1}
                        max={physical || undefined}
                        invalid={over}
                        onChange={(n) =>
                          setLines((prev) => prev.map((x) => (x.variantId === l.variantId ? { ...x, qty: n } : x)))
                        }
                      />
                    </div>
                  </div>
                  {over ? (
                    <ModalFieldHelp error>{t('wmsHandout.open.over', { n: physical })}</ModalFieldHelp>
                  ) : null}
                  {l.formats.length > 1 ? (
                    <SplitRow
                      line={l}
                      onChange={(size, bags) =>
                        setLines((prev) =>
                          prev.map((x) =>
                            x.variantId === l.variantId ? { ...x, counts: { ...x.counts, [size]: bags } } : x,
                          ),
                        )
                      }
                    />
                  ) : null}
                </li>
              )
            })}
          </ul>
        ) : null}
        {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
      </ModalBody>
      <ModalFooter
        cancelLabel={t('common.cancel')}
        onCancel={() => {
          if (!busy) onClose()
        }}
        confirmLabel={t('wmsHandout.open.submit', { n: units })}
        confirmDisabled={busy || !lines.length || invalid || (!topUp && (!workerId || !warehouseId))}
        confirmLoading={busy}
        onConfirm={() => void submit()}
      />
      <ConfirmModal
        open={reservedPrompt != null}
        onOpenChange={(v) => !v && setReservedPrompt(null)}
        tone="default"
        title={t('wmsHandout.reserved.title')}
        confirmLabel={t('wmsHandout.reserved.confirm')}
        cancelLabel={t('common.cancel')}
        loading={busy}
        onConfirm={() => {
          setReservedPrompt(null)
          void submit(true)
        }}
        body={reservedPrompt ? <p>{reservedPrompt}</p> : null}
      />
    </>
  )
}

/** « Unité: __  ×2: __  ×3: __ » with a live check: units = 1·a + 2·b + 3·c, the rest stays loose. */
function SplitRow({ line, onChange }: { line: Draft; onChange: (size: number, bags: number) => void }) {
  const { t } = useI18n()
  const used = plannedUnits(line.counts)
  const loose = looseUnits(line.qty, line.counts)
  return (
    <div className="grid gap-2" role="group" aria-label={t('wmsHandout.plan.title')}>
      <span className="text-[13px] font-medium">{t('wmsHandout.plan.bagsLabel')}</span>
      <div className="flex flex-wrap items-end gap-3">
        {line.formats.map((size) => {
          const name = bagKindLabel(t, size) ?? ''
          return (
            <div key={size}>
              <ModalFieldLabel>{size === 1 ? name : t('wmsHandout.plan.size', { n: size })}</ModalFieldLabel>
              <QtyInput
                label={t('wmsHandout.plan.formatInput', { format: name })}
                value={line.counts[size] ?? 0}
                min={0}
                invalid={loose < 0}
                className="w-16"
                onChange={(n) => onChange(size, n)}
              />
            </div>
          )
        })}
      </div>
      <p className="text-[12px] text-neutral-500">{t('wmsHandout.plan.optional')}</p>
      <p
        className={cn('text-[12px] tabular-nums', loose < 0 ? 'text-red-600 dark:text-red-400' : 'text-neutral-500')}
        aria-live="polite"
      >
        {loose < 0
          ? t('wmsHandout.plan.over', { n: -loose })
          : used > 0
            ? `${t('wmsHandout.plan.sum', { used, qty: line.qty })} · ${t('wmsHandout.plan.loose', { n: loose })}`
            : t('wmsHandout.plan.loose', { n: loose })}
      </p>
    </div>
  )
}
