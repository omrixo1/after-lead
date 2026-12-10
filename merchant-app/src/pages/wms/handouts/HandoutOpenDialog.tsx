import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { MoreHorizontal, PackagePlus, X } from 'lucide-react'
import { ImageThumb, TweenNumber, toast } from '@afterlead/ui'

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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
import { splitLineTitle } from '@/lib/variant-display'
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
  type HandoutHolder,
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
  /** Primary line (variant name when distinct). */
  variantLabel: string
  /** Secondary: product · SKU (never repeats line 1). */
  productLine: string
  title: string
  sku: string | null
  imageUrl: string | null
  sources: HandoutSource[] | null
  holders: HandoutHolder[]
  fromLocationId: string | null
  formats: number[]
  counts: Record<number, number>
  /** Units demanded by waiting orders (before stock cap); null = manual add. */
  demanded: number | null
  /** Row is mid-submit. */
  saving?: boolean
}

function rowLabels(args: {
  productTitle: string | null | undefined
  variantTitle: string | null | undefined
  sku: string | null | undefined
  fallback: string
}): { variantLabel: string; productLine: string } {
  const split = splitLineTitle(args.productTitle, args.variantTitle, args.fallback)
  const variantLabel = split.variant || split.product
  const key = (x: string) => x.trim().toLowerCase()
  const parts: string[] = []
  if (split.product && key(split.product) !== key(variantLabel)) parts.push(split.product)
  if (args.sku?.trim()) parts.push(args.sku.trim())
  return { variantLabel, productLine: parts.join(' · ') }
}

/** Cap bag counts so planned units ≤ physical (largest packs first). */
function capCountsToStock(counts: Record<number, number>, physical: number): Record<number, number> {
  let remaining = Math.max(0, physical)
  const sizes = Object.keys(counts)
    .map(Number)
    .filter((s) => s > 0)
    .sort((a, b) => b - a)
  const out: Record<number, number> = {}
  for (const size of sizes) {
    const want = Math.max(0, Math.trunc(counts[size] ?? 0))
    const maxBags = Math.floor(remaining / size)
    const bags = Math.min(want, maxBags)
    out[size] = bags
    remaining -= bags * size
  }
  return out
}

export type HandoutSeedLine = {
  variantId: string
  productId: string
  productTitle?: string | null
  variantTitle?: string | null
  sku?: string | null
  imageUrl?: string | null
  counts: Record<number, number>
  formats: number[]
}

type Props = {
  open: boolean
  onClose: () => void
  warehouses: Array<{ id: string; name: string }>
  defaultWarehouseId: string | null
  topUp?: { id: string; worker: { userId: string; name: string }; warehouseId: string } | null
  /** Prefill product lines (e.g. Confier à… from À emballer). */
  seedLines?: HandoutSeedLine[]
  openHandouts: HandoutListItem[]
  onDone: (h: HandoutDetail) => void
}

const ADD_PACKER = '__add_packer__'

function draftFromHit(hit: VariantSearchHit): Draft {
  const labels = rowLabels({
    productTitle: hit.product.title,
    variantTitle: hit.title,
    sku: hit.sku,
    fallback: hit.sku || hit.id,
  })
  return {
    variantId: hit.id,
    productId: hit.product.id,
    variantLabel: labels.variantLabel,
    productLine: labels.productLine,
    title: hitTitle(hit),
    sku: hit.sku,
    imageUrl: hit.product.imageUrl ?? hit.imageUrl ?? null,
    sources: null,
    holders: [],
    fromLocationId: null,
    formats: [...new Set([1, ...(hit.formats ?? [])])].sort((a, b) => {
      if (a === 1) return 1
      if (b === 1) return -1
      return b - a
    }),
    counts: {},
    demanded: null,
  }
}

export function HandoutOpenDialog(props: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const close = () => {
    if (!busy) props.onClose()
  }
  return (
    <Modal open={props.open} onOpenChange={(v) => !v && close()}>
      <ModalContent size="lg" anchor="top">
        <ModalHeader
          icon={<PackagePlus className="size-4" strokeWidth={2} />}
          title={props.topUp ? t('wmsHandout.open.topUpTitle', { name: props.topUp.worker.name }) : t('wmsHandout.open.title')}
          description={t('wmsHandout.subtitle')}
          onClose={close}
        />
        {props.open ? (
          <OpenBody
            key={`${props.topUp?.id ?? 'new'}:${props.seedLines?.map((s) => s.variantId).join(',') ?? ''}`}
            {...props}
            busy={busy}
            setBusy={setBusy}
          />
        ) : null}
      </ModalContent>
    </Modal>
  )
}

function draftFromSeed(seed: HandoutSeedLine): Draft {
  const labels = rowLabels({
    productTitle: seed.productTitle,
    variantTitle: seed.variantTitle,
    sku: seed.sku,
    fallback: seed.sku || seed.variantId,
  })
  const formats = [...new Set([1, ...seed.formats])].sort((a, b) => {
    if (a === 1) return 1
    if (b === 1) return -1
    return b - a
  })
  return {
    variantId: seed.variantId,
    productId: seed.productId,
    variantLabel: labels.variantLabel,
    productLine: labels.productLine,
    title: labels.variantLabel,
    sku: seed.sku ?? null,
    imageUrl: seed.imageUrl ?? null,
    sources: null,
    holders: [],
    fromLocationId: null,
    formats,
    counts: { ...seed.counts },
    demanded: plannedUnits(seed.counts),
  }
}

function OpenBody({
  onClose,
  warehouses,
  defaultWarehouseId,
  topUp,
  seedLines,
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
  const rowRefs = useRef<Record<string, HTMLLIElement | null>>({})
  const [warehouseId, setWarehouseId] = useState<string>(topUp?.warehouseId ?? defaultWarehouseId ?? warehouses[0]?.id ?? '')
  const [workerId, setWorkerId] = useState(topUp?.worker.userId ?? '')
  const [lines, setLines] = useState<Draft[]>(() => (seedLines?.length ? seedLines.map(draftFromSeed) : []))
  const [error, setError] = useState<string | null>(null)
  const [addingPacker, setAddingPacker] = useState(false)
  const [packerName, setPackerName] = useState('')
  const [packerPhone, setPackerPhone] = useState('')
  const [packerBusy, setPackerBusy] = useState(false)
  const [reservedPrompt, setReservedPrompt] = useState<string | null>(null)
  const [fillBusy, setFillBusy] = useState(false)
  const optional = `(${t('address.optional')})`
  const seededRef = useRef(false)

  useEffect(() => {
    if (!token || !warehouseId || !seedLines?.length || seededRef.current) return
    seededRef.current = true
    void Promise.all(
      seedLines.map(async (seed) => {
        const res = await fetchHandoutSources(token, warehouseId, seed.variantId).catch(() => ({
          locations: [] as HandoutSource[],
          holders: [] as HandoutHolder[],
        }))
        const physical = res.locations[0]?.physical ?? 0
        setLines((prev) =>
          prev.map((l) =>
            l.variantId === seed.variantId
              ? {
                  ...l,
                  sources: res.locations,
                  holders: res.holders,
                  fromLocationId: res.locations[0]?.locationId ?? null,
                  counts: capCountsToStock(l.counts, physical),
                }
              : l,
          ),
        )
      }),
    )
  }, [token, warehouseId, seedLines])

  const workersQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'list', 'workers') : ['orders', 'handouts', 'workers', 'off'],
    queryFn: () => fetchHandoutWorkers(token!),
    enabled: Boolean(token && scope && !topUp),
    staleTime: 5 * 60_000,
  })
  const waitingQ = useQuery({
    queryKey: scope
      ? queryKeys.orders.wmsHandouts(scope, 'waiting', warehouseId || 'all')
      : ['orders', 'handouts', 'waiting', 'off'],
    queryFn: () => fetchPrepackWaiting(token!, warehouseId || undefined),
    enabled: Boolean(token && scope && warehouseId),
    staleTime: 30_000,
  })
  const workers = workersQ.data ?? []
  const existing = !topUp && workerId ? openHandouts.find((h) => h.worker.userId === workerId && h.status === 'OPEN') : null

  const waitingProductCount = useMemo(() => {
    const formats = waitingQ.data?.formats ?? []
    const ids = new Set(
      formats.filter((f) => f.variantId && f.bags > 0 && f.unitsPerBag != null).map((f) => f.variantId!),
    )
    return ids.size
  }, [waitingQ.data])

  async function savePacker() {
    if (!token || !packerName.trim()) return
    setPackerBusy(true)
    try {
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
      rowRefs.current[hit.id]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      toast.info(t('wmsHandout.open.alreadyAdded'))
      return
    }
    const draft = draftFromHit(hit)
    setLines((prev) => [...prev, draft])
    const res = await fetchHandoutSources(token, warehouseId, hit.id).catch(() => ({
      locations: [] as HandoutSource[],
      holders: [] as HandoutHolder[],
    }))
    setLines((prev) =>
      prev.map((l) =>
        l.variantId === hit.id
          ? {
              ...l,
              sources: res.locations,
              holders: res.holders,
              fromLocationId: res.locations[0]?.locationId ?? null,
            }
          : l,
      ),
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
      const physical = physicalOf(l)
      if (qty <= 0) {
        if (l.demanded != null && l.demanded > 0 && physical <= 0) {
          const base = t('wmsHandout.open.demandedVsAvail', {
            demanded: l.demanded,
            available: physical,
          })
          if (l.holders.length) {
            const held = l.holders
              .map((h) => t('wmsHandout.gap.with', { n: h.qty, name: h.name }))
              .join(', ')
            return `${base} · ${held} — ${t('wmsHandout.open.closeTheirHandouts')}`
          }
          return base
        }
        return t('wmsHandout.open.needQty')
      }
      if (!locationsOff && !l.fromLocationId) return t('wmsHandout.open.needFrom')
      if (qty > physical) return t('wmsHandout.open.over', { n: physical })
    }
    return undefined
  })()

  async function fillAllFromOrders() {
    if (!token || !warehouseId) return
    setFillBusy(true)
    try {
      const waiting = waitingQ.data ?? (await fetchPrepackWaiting(token, warehouseId))
      const byVariant = new Map<
        string,
        {
          productId: string
          productTitle: string
          variantTitle: string | null
          sku: string | null
          imageUrl: string | null
          title: string
          sizes: Map<number, number>
          formats: number[]
        }
      >()
      for (const f of waiting.formats) {
        if (!f.variantId || f.unitsPerBag == null || f.bags <= 0) continue
        const cur = byVariant.get(f.variantId) ?? {
          productId: f.productId || f.variantId,
          productTitle: f.productTitle || f.productName || f.name,
          variantTitle: f.variantTitle ?? null,
          sku: f.sku ?? null,
          imageUrl: f.imageUrl ?? null,
          title: f.productName || f.name,
          sizes: new Map<number, number>(),
          formats: [1],
        }
        cur.sizes.set(f.unitsPerBag, (cur.sizes.get(f.unitsPerBag) ?? 0) + f.bags)
        if (!cur.formats.includes(f.unitsPerBag)) cur.formats.push(f.unitsPerBag)
        byVariant.set(f.variantId, cur)
      }
      if (!byVariant.size) {
        toast.info(t('wmsHandout.open.fillEmpty'))
        return
      }
      const next = lines.map((l) => ({ ...l, counts: { ...l.counts } }))
      for (const [variantId, info] of byVariant) {
        const formats = [...new Set([1, ...info.formats])].sort((a, b) => {
          if (a === 1) return 1
          if (b === 1) return -1
          return b - a
        })
        const counts: Record<number, number> = {}
        for (const [size, bagsN] of info.sizes) counts[size] = bagsN
        const demanded = plannedUnits(counts)
        const labels = rowLabels({
          productTitle: info.productTitle,
          variantTitle: info.variantTitle,
          sku: info.sku,
          fallback: info.sku || info.title || variantId,
        })
        const existingRow = next.find((l) => l.variantId === variantId)
        if (existingRow) {
          existingRow.counts = { ...existingRow.counts, ...counts }
          existingRow.demanded = demanded
          existingRow.formats = [...new Set([...existingRow.formats, ...formats])].sort((a, b) => {
            if (a === 1) return 1
            if (b === 1) return -1
            return b - a
          })
        } else {
          next.push({
            variantId,
            productId: info.productId,
            variantLabel: labels.variantLabel,
            productLine: labels.productLine,
            title: info.title,
            sku: info.sku,
            imageUrl: info.imageUrl,
            sources: null,
            holders: [],
            fromLocationId: null,
            formats,
            counts,
            demanded,
          })
        }
      }
      setLines(next)
      await Promise.all(
        [...byVariant.keys()].map(async (variantId) => {
          const res = await fetchHandoutSources(token, warehouseId, variantId).catch(() => ({
            locations: [] as HandoutSource[],
            holders: [] as HandoutHolder[],
          }))
          // sources are sorted richest-first; cap to the shelf we will take from.
          const physical = res.locations[0]?.physical ?? 0
          setLines((prev) =>
            prev.map((l) => {
              if (l.variantId !== variantId) return l
              const capped = capCountsToStock(l.counts, physical)
              return {
                ...l,
                sources: res.locations,
                holders: res.holders,
                fromLocationId: res.locations[0]?.locationId ?? l.fromLocationId,
                counts: capped,
              }
            }),
          )
        }),
      )
      toast.success(t('wmsHandout.open.fillDone', { n: byVariant.size }))
    } catch (e) {
      setError(errText(e, t('common.error')))
    } finally {
      setFillBusy(false)
    }
  }

  function setCount(variantId: string, size: number, n: number) {
    setLines((prev) =>
      prev.map((x) =>
        x.variantId === variantId ? { ...x, counts: { ...x.counts, [size]: Math.max(0, n) } } : x,
      ),
    )
  }

  function setLooseQty(variantId: string, n: number) {
    setLines((prev) =>
      prev.map((x) => (x.variantId === variantId ? { ...x, counts: { 1: Math.max(0, n) } } : x)),
    )
  }

  async function submit(allowReserved = false) {
    if (!token) return
    if (!lines.length) {
      setError(t('wmsHandout.open.empty'))
      return
    }
    setBusy(true)
    setLines((prev) => prev.map((l) => ({ ...l, saving: true })))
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
      setLines((prev) => prev.map((l) => ({ ...l, saving: false })))
    }
  }

  const floorWorkers = workers.filter((w) => w.worker)
  const otherWorkers = workers.filter((w) => !w.worker)

  return (
    <>
      <ModalBody>
        {!topUp ? (
          <div className="grid gap-3">
            <div>
              <ModalFieldLabel>{t('wmsHandout.open.worker')}</ModalFieldLabel>
              <Select
                value={addingPacker ? ADD_PACKER : workerId || '__pick__'}
                onValueChange={(v) => {
                  if (v === ADD_PACKER) {
                    setAddingPacker(true)
                    return
                  }
                  setAddingPacker(false)
                  setWorkerId(v === '__pick__' ? '' : v)
                }}
              >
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
                  <SelectItem value={ADD_PACKER}>{t('wmsHandout.open.addPacker')}</SelectItem>
                </SelectContent>
              </Select>
              {addingPacker ? (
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
                    <Button
                      type="button"
                      size="sm"
                      loading={packerBusy}
                      disabled={packerBusy || !packerName.trim()}
                      onClick={() => void savePacker()}
                    >
                      {t('wmsHandout.open.packerSave')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={packerBusy}
                      onClick={() => setAddingPacker(false)}
                    >
                      {t('common.cancel')}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {warehouses.length > 1 ? (
                <Select value={warehouseId} disabled={lines.length > 0} onValueChange={setWarehouseId}>
                  <SelectTrigger className="min-w-[10rem] flex-1" aria-label={t('wmsHandout.open.warehouse')}>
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
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="shrink-0"
                loading={fillBusy}
                disabled={fillBusy || !warehouseId || waitingProductCount === 0}
                onClick={() => void fillAllFromOrders()}
              >
                {t('wmsHandout.open.fillAll', { n: waitingProductCount })}
              </Button>
            </div>
          </div>
        ) : null}
        {existing ? (
          <p className="text-body-md text-sky-800 dark:text-sky-200">
            {t('wmsHandout.open.existing', { name: existing.worker.name })}
          </p>
        ) : null}

        <ul className="grid gap-0">
          <AnimatePresence initial={false}>
            {lines.map((l) => {
              const physical = physicalOf(l)
              const qty = lineQty(l)
              const over = qty > physical
              const packs = hasPackFormats(l.formats)
              const short =
                l.demanded != null && l.demanded > physical
                  ? { demanded: l.demanded, available: physical }
                  : null
              const holderHint =
                short && l.holders.length
                  ? `${l.holders.map((h) => t('wmsHandout.gap.with', { n: h.qty, name: h.name })).join(', ')} — ${t('wmsHandout.open.closeTheirHandouts')}`
                  : null
              return (
                <motion.li
                  key={l.variantId}
                  ref={(el) => {
                    rowRefs.current[l.variantId] = el
                  }}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className={cn(
                    'flex min-h-[52px] items-center gap-2 overflow-hidden border-b border-neutral-100 px-0 py-1 dark:border-white/[0.06]',
                    l.saving && 'opacity-70',
                  )}
                >
                  <ImageThumb src={l.imageUrl ?? undefined} name={l.variantLabel} size={32} />
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {l.variantLabel}
                    </p>
                    <p className="truncate text-body-xs text-neutral-500 dark:text-neutral-400">
                      {l.productLine || null}
                      {l.productLine && l.saving ? ' · ' : null}
                      {l.saving ? t('wmsHandout.open.rowSaving') : null}
                    </p>
                    {short ? (
                      <p className="truncate text-body-xs text-red-600 dark:text-red-400">
                        {t('wmsHandout.open.demandedVsAvail', {
                          demanded: short.demanded,
                          available: short.available,
                        })}
                        {holderHint ? ` · ${holderHint}` : null}
                      </p>
                    ) : null}
                  </div>

                  {packs ? (
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {l.formats.map((size) => (
                        <label key={size} className="flex items-center gap-1 text-body-xs text-neutral-500">
                          <span className="tabular-nums">
                            {size === 1 ? t('wmsHandout.open.looseShort') : t('wmsHandout.plan.size', { n: size })}
                          </span>
                          <QtyInput
                            label={
                              size === 1
                                ? t('wmsHandout.open.looseShort')
                                : t('wmsHandout.plan.size', { n: size })
                            }
                            value={l.counts[size] ?? 0}
                            min={0}
                            className="h-8 w-12"
                            disabled={busy}
                            onChange={(n) => setCount(l.variantId, size, n)}
                          />
                        </label>
                      ))}
                      <span className="text-body-xs tabular-nums text-neutral-500">
                        = {qty} {t('wmsHandout.open.unitsShort')}
                      </span>
                    </div>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="size-8"
                        disabled={busy || (l.counts[1] ?? 0) <= 0}
                        aria-label="−"
                        onClick={() => setLooseQty(l.variantId, (l.counts[1] ?? 0) - 1)}
                      >
                        −
                      </Button>
                      <span className="min-w-[1.5rem] text-center text-sm font-medium tabular-nums">
                        {l.counts[1] ?? 0}
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="size-8"
                        disabled={busy}
                        aria-label="+"
                        onClick={() => setLooseQty(l.variantId, (l.counts[1] ?? 0) + 1)}
                      >
                        +
                      </Button>
                    </div>
                  )}

                  <span
                    className={cn(
                      'shrink-0 text-body-xs tabular-nums',
                      over ? 'text-red-600 dark:text-red-400' : 'text-neutral-500',
                    )}
                  >
                    / {physical} {t('wmsHandout.open.inStock')}
                  </span>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0"
                        aria-label={t('wmsHandout.open.more')}
                        disabled={busy}
                      >
                        <MoreHorizontal className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {!packs && canDefinePacks ? (
                        <DropdownMenuItem asChild>
                          <a
                            href={`/app/products/${encodeURIComponent(l.productId)}?tab=offres`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {t('wmsHandout.open.definePacks')}
                          </a>
                        </DropdownMenuItem>
                      ) : null}
                      {!locationsOff && l.sources && l.sources.length > 1
                        ? l.sources.map((s) => (
                            <DropdownMenuItem
                              key={s.locationId}
                              onSelect={() =>
                                setLines((prev) =>
                                  prev.map((x) =>
                                    x.variantId === l.variantId
                                      ? { ...x, fromLocationId: s.locationId }
                                      : x,
                                  ),
                                )
                              }
                            >
                              {t('wmsHandout.open.source', { code: s.code, n: s.physical })}
                            </DropdownMenuItem>
                          ))
                        : null}
                      <DropdownMenuItem
                        onSelect={() => setLines((prev) => prev.filter((x) => x.variantId !== l.variantId))}
                      >
                        {t('wmsHandout.open.remove')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0"
                    aria-label={t('wmsHandout.open.remove')}
                    disabled={busy}
                    onClick={() => setLines((prev) => prev.filter((x) => x.variantId !== l.variantId))}
                  >
                    <X className="size-4" />
                  </Button>
                </motion.li>
              )
            })}
          </AnimatePresence>
        </ul>

        <VariantPicker
          warehouseId={warehouseId}
          onPick={(h) => void addHit(h)}
          autoFocus={Boolean(topUp)}
          inlineResults
          blockOutOfStock
          hideLabel
          searchLabel={t('wmsHandout.open.addOrScan')}
        />

        {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
      </ModalBody>
      <ModalFooter
        hint={
          lines.length > 0 ? (
            <span className="tabular-nums">
              <TweenNumber value={lines.length} /> {t('wmsHandout.open.productsWord')}
              {' · '}
              <TweenNumber value={units} /> {t('wmsHandout.open.unitsWord')}
              {' · '}
              <TweenNumber value={bags} /> {t('wmsHandout.open.bagsWord')}
            </span>
          ) : undefined
        }
        cancelLabel={t('common.cancel')}
        onCancel={() => {
          if (!busy) onClose()
        }}
        confirmLabel={busy ? t('wmsHandout.open.opening') : t('wmsHandout.open.submit')}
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
