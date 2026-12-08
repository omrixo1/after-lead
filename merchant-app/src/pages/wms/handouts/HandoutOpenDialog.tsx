import { useMemo, useRef, useState } from 'react'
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
  fetchPrepackWaiting,
  HANDOUT_TAKES_RESERVED,
  openHandout,
  type HandoutDetail,
  type HandoutListItem,
  type HandoutSource,
} from '@/lib/wms-handout-api'
import { cn } from '@/lib/utils'

import { QtyInput } from './handout-ui'
import { bagCount, hasPackFormats, plannedUnits, toPlan } from './handout-plan'
import { control, errText, hitTitle } from './handout-utils'
import { useLocationsOff } from './use-return-locations'
import { VariantPicker } from './VariantPicker'

type Draft = {
  variantId: string
  productId: string
  title: string
  sku: string | null
  imageUrl: string | null
  sources: HandoutSource[] | null
  fromLocationId: string | null
  /** Pack format sizes of this product (1 = unit, N = pack ×N). Always includes 1 for loose. */
  formats: number[]
  /** Bags per format the packer must prepare (size 1 = loose units). */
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
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const locationsOff = useLocationsOff()
  const canDefinePacks = user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
  const cardRefs = useRef<Record<string, HTMLLIElement | null>>({})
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
      cardRefs.current[hit.id]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      toast.info(t('wmsHandout.open.alreadyAdded'))
      return
    }
    const draft: Draft = {
      variantId: hit.id,
      productId: hit.product.id,
      title: hitTitle(hit),
      sku: hit.sku,
      imageUrl: hit.imageUrl ?? hit.product.imageUrl ?? null,
      sources: null,
      fromLocationId: null,
      // Packs largest-first, loose ×1 last (« Sacs de 3 », « Sacs de 2 », « Unités en vrac »).
      formats: [...new Set([1, ...(hit.formats ?? [])])].sort((a, b) => {
        if (a === 1) return 1
        if (b === 1) return -1
        return b - a
      }),
      counts: {},
    }
    setLines((prev) => [...prev, draft])
    const sources = await fetchHandoutSources(token, warehouseId, hit.id).catch(() => [] as HandoutSource[])
    setLines((prev) =>
      prev.map((l) => (l.variantId === hit.id ? { ...l, sources, fromLocationId: sources[0]?.locationId ?? null } : l)),
    )
  }

  const physicalOf = (l: Draft) => l.sources?.find((s) => s.locationId === l.fromLocationId)?.physical ?? 0
  const lineQty = (l: Draft) => plannedUnits(l.counts)
  const units = useMemo(() => lines.reduce((n, l) => n + plannedUnits(l.counts), 0), [lines])
  const bags = useMemo(() => lines.reduce((n, l) => n + bagCount(l.counts), 0), [lines])
  const invalid = lines.some((l) => {
    const qty = lineQty(l)
    if (qty <= 0) return true
    if (!locationsOff && !l.fromLocationId) return true
    return qty > physicalOf(l)
  })
  const disabledReason = (() => {
    if (busy) return undefined
    if (!topUp && !workerId) return t('wmsHandout.open.pickWorker')
    if (!topUp && !warehouseId) return t('wmsHandout.open.warehouse')
    if (!lines.length) return t('wmsHandout.open.empty')
    for (const l of lines) {
      const qty = lineQty(l)
      if (qty <= 0) return t('wmsHandout.open.needQty')
      if (!locationsOff && !l.fromLocationId) return t('wmsHandout.open.needFrom')
      if (qty > physicalOf(l)) return t('wmsHandout.open.over', { n: physicalOf(l) })
    }
    return undefined
  })()

  async function fillFromOrders(variantId: string) {
    if (!token || !warehouseId) return
    const waiting = await fetchPrepackWaiting(token, warehouseId).catch(() => null)
    if (!waiting) return
    const rows = waiting.formats.filter((f) => f.variantId === variantId && f.unitsPerBag != null)
    setLines((prev) =>
      prev.map((l) => {
        if (l.variantId !== variantId) return l
        const counts = { ...l.counts }
        for (const size of l.formats) {
          const row = rows.find((r) => r.unitsPerBag === size)
          if (row && row.bags > 0) counts[size] = row.bags
        }
        return { ...l, counts }
      }),
    )
  }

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
      qty: lineQty(l),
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
                  className="mt-1.5 text-button text-sky-700 hover:underline dark:text-sky-300"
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
          <p className="text-body-md text-sky-800 dark:text-sky-200">
            {t('wmsHandout.open.existing', { name: existing.worker.name })}
          </p>
        ) : null}

        {lines.length > 0 ? (
          <ul className="grid gap-2">
            {lines.map((l) => {
              const physical = physicalOf(l)
              const qty = lineQty(l)
              const over = qty > physical
              const packs = hasPackFormats(l.formats)
              return (
                <li
                  key={l.variantId}
                  ref={(el) => {
                    cardRefs.current[l.variantId] = el
                  }}
                  className="grid gap-2 rounded-[10px] border border-neutral-200 p-3 dark:border-[#222227]"
                >
                  <div className="flex items-center gap-2">
                    <ImageThumb src={l.imageUrl ?? undefined} name={l.title} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{l.title}</p>
                      {l.sku ? <p className="truncate text-body-sm text-neutral-500">{l.sku}</p> : null}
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
                  {!locationsOff ? (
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
                  ) : null}
                  {!packs ? (
                    <p className="text-body-sm text-neutral-500">
                      {t('wmsHandout.open.noPackFormats')}
                      {canDefinePacks ? (
                        <>
                          {' · '}
                          <a
                            href={`/app/products/${encodeURIComponent(l.productId)}?tab=offres`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-sky-700 underline-offset-2 hover:underline dark:text-sky-300"
                          >
                            {t('offers.definePacks')}
                          </a>
                        </>
                      ) : null}
                    </p>
                  ) : (
                    <button
                      type="button"
                      className="w-fit text-button text-sky-700 hover:underline dark:text-sky-300"
                      onClick={() => void fillFromOrders(l.variantId)}
                    >
                      {t('wmsHandout.open.fillFromOrders')}
                    </button>
                  )}
                  <div className="flex flex-wrap items-end gap-3" role="group" aria-label={t('wmsHandout.plan.title')}>
                    {l.formats.map((size) => {
                      const formatLabel =
                        size === 1 ? t('wmsHandout.open.looseUnits') : t('wmsHandout.open.bagsOf', { n: size })
                      return (
                        <div key={size}>
                          <ModalFieldLabel>{formatLabel}</ModalFieldLabel>
                          <QtyInput
                            label={formatLabel}
                            value={l.counts[size] ?? 0}
                            min={0}
                            className="w-16"
                            onChange={(n) =>
                              setLines((prev) =>
                                prev.map((x) =>
                                  x.variantId === l.variantId ? { ...x, counts: { ...x.counts, [size]: n } } : x,
                                ),
                              )
                            }
                          />
                        </div>
                      )
                    })}
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p
                      className={cn('text-body-md font-medium tabular-nums', over && 'text-red-600 dark:text-red-400')}
                      aria-live="polite"
                    >
                      {t('wmsHandout.open.unitsToHand', { n: qty })}
                    </p>
                    <p className={cn('text-body-sm tabular-nums text-neutral-500', over && 'text-red-600 dark:text-red-400')}>
                      {l.sources && !l.sources.length
                        ? t('wmsHandout.open.noSource')
                        : t('wmsHandout.open.stockOnly', { n: physical })}
                    </p>
                  </div>
                  {over ? <ModalFieldHelp error>{t('wmsHandout.open.over', { n: physical })}</ModalFieldHelp> : null}
                </li>
              )
            })}
          </ul>
        ) : null}

        <VariantPicker
          warehouseId={warehouseId}
          onPick={(h) => void addHit(h)}
          autoFocus={Boolean(topUp)}
          inlineResults
          blockOutOfStock
          label={lines.length > 0 ? t('wmsHandout.open.addAnother') : t('wmsHandout.open.search')}
        />

        {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
      </ModalBody>
      <ModalFooter
        hint={
          lines.length > 0
            ? t('wmsHandout.open.totals', { products: lines.length, units, bags })
            : undefined
        }
        cancelLabel={t('common.cancel')}
        onCancel={() => {
          if (!busy) onClose()
        }}
        confirmLabel={busy ? t('wmsHandout.open.opening') : t('wmsHandout.open.submit', { n: units })}
        confirmDisabled={busy || !lines.length || invalid || (!topUp && (!workerId || !warehouseId))}
        confirmDisabledReason={disabledReason}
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

