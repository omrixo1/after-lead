import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  Info,
  MoreHorizontal,
  Package,
  PackagePlus,
  Search,
  X,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Checkbox,
  EmptyState,
  ImageThumb,
  Input,
  SegmentedControl,
  SkeletonBar,
  TweenNumber,
  skeletonRootClass,
  toast,
} from '@afterlead/ui'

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
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatAppDateShort, formatAppDateTime, formatAppTime } from '@/lib/date-format'
import { frenchDe } from '@/lib/french-elision'
import { useI18n } from '@/lib/i18n'
import { displayProductTitle } from '@/lib/variant-display'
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
  fetchOverdueHandouts,
  fetchPrepackWaiting,
  HANDOUT_TAKES_RESERVED,
  openHandout,
  type HandoutDetail,
  type HandoutHolder,
  type HandoutListItem,
  type HandoutSource,
  type PrepackWaiting,
} from '@/lib/wms-handout-api'
import { cn } from '@/lib/utils'

import { HandoutFinishDialog } from './HandoutFinishDialog'
import { Stepper } from './handout-ui'
import { bagCount, hasPackFormats, plannedUnits, toPlan } from './handout-plan'
import { bagKindLabel, control, errText, hitTitle } from './handout-utils'
import { useLocationsOff } from './use-return-locations'
import { VariantPicker } from './VariantPicker'

type ContentMode = 'orders' | 'scan' | 'last'

type Draft = {
  variantId: string
  productId: string
  variantLabel: string
  productLine: string
  title: string
  sku: string | null
  imageUrl: string | null
  sources: HandoutSource[] | null
  holders: HandoutHolder[]
  fromLocationId: string | null
  formats: number[]
  counts: Record<number, number>
  demanded: number | null
  included: boolean
  ordersCovered: number | null
  oldestConfirmedAt: string | null
  /** Extra loose units to assemble planned kits (on top of single-product bags). */
  kitUnits?: number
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

function firstName(full: string) {
  return full.trim().split(/\s+/)[0] || full
}

function productSummary(h: HandoutDetail) {
  return h.lines
    .filter((l) => l.taken > 0)
    .slice(0, 3)
    .map((l) => `${l.variant?.title || l.variant?.sku || '—'} ×${l.taken}`)
    .join(', ')
}

function sortFormats(formats: number[]) {
  return [...new Set([1, ...formats])].sort((a, b) => {
    if (a === 1) return 1
    if (b === 1) return -1
    return b - a
  })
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
  /** Open the handout drawer (Voir). */
  onSeeHandout?: (id: string) => void
  /** After closing an overdue handout from this modal. */
  onHandoutClosed?: (h: HandoutDetail) => void
}

const WORKER_SEARCH_MIN = 6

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
    formats: sortFormats(hit.formats ?? []),
    counts: {},
    demanded: null,
    included: true,
    ordersCovered: null,
    oldestConfirmedAt: null,
  }
}

function draftFromSeed(seed: HandoutSeedLine): Draft {
  const labels = rowLabels({
    productTitle: seed.productTitle,
    variantTitle: seed.variantTitle,
    sku: seed.sku,
    fallback: seed.sku || seed.variantId,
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
    formats: sortFormats(seed.formats),
    counts: { ...seed.counts },
    demanded: plannedUnits(seed.counts),
    included: true,
    ordersCovered: null,
    oldestConfirmedAt: null,
  }
}

type WaitingDrafts = {
  drafts: Draft[]
  packPlanMixed: Array<{ templateId: string; parcels: number }>
  kits: Array<{ templateId: string; name: string; parcels: number; composition: string }>
  unconfigured: Array<{ variantId: string | null; name: string; bags: number }>
}

function draftsFromWaiting(waiting: PrepackWaiting): WaitingDrafts {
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
      orders: number
      oldest: string | null
      kitUnits: number
    }
  >()
  const packPlanMixed: Array<{ templateId: string; parcels: number }> = []
  const kits: WaitingDrafts['kits'] = []
  const unconfigured: WaitingDrafts['unconfigured'] = []
  const bumpOldest = (cur: { oldest: string | null }, at: string | null) => {
    if (!at) return
    if (!cur.oldest || Date.parse(at) < Date.parse(cur.oldest)) cur.oldest = at
  }
  const ensure = (
    variantId: string,
    seed: {
      productId: string
      productTitle: string
      variantTitle: string | null
      sku: string | null
      imageUrl: string | null
      title: string
    },
  ) => {
    const cur = byVariant.get(variantId) ?? {
      ...seed,
      sizes: new Map<number, number>(),
      formats: [1] as number[],
      orders: 0,
      oldest: null as string | null,
      kitUnits: 0,
    }
    byVariant.set(variantId, cur)
    return cur
  }
  for (const f of waiting.formats) {
    if (f.kind === 'unconfigured' || (!f.templateId && f.kind !== 'single' && f.kind !== 'kit' && !f.variantId)) {
      unconfigured.push({ variantId: f.kitVariantId ?? null, name: f.name, bags: f.bags })
      continue
    }
    if ((f.kind === 'kit' || (f.lines && f.lines.length > 1)) && f.templateId && f.bags > 0) {
      packPlanMixed.push({ templateId: f.templateId, parcels: f.bags })
      const composition = (f.lines ?? [])
        .map((l) => `${l.qty} ${displayProductTitle(l.variant?.productTitle, l.variant?.variantTitle ?? l.variant?.title, l.variantId)}`)
        .join(' + ')
      kits.push({ templateId: f.templateId, name: f.name, parcels: f.bags, composition })
      for (const l of f.lines ?? []) {
        const label = l.variant
        const cur = ensure(l.variantId, {
          productId: label?.productId || l.variantId,
          productTitle: label?.productTitle || label?.title || l.variantId,
          variantTitle: label?.variantTitle ?? null,
          sku: label?.sku ?? null,
          imageUrl: label?.imageUrl ?? null,
          title: label?.title || l.variantId,
        })
        cur.kitUnits += l.qty * f.bags
        cur.orders = Math.max(cur.orders, f.orders)
        bumpOldest(cur, f.oldestConfirmedAt)
      }
      continue
    }
    if (!f.variantId || f.unitsPerBag == null || f.bags <= 0) continue
    const cur = ensure(f.variantId, {
      productId: f.productId || f.variantId,
      productTitle: f.productTitle || f.productName || f.name,
      variantTitle: f.variantTitle ?? null,
      sku: f.sku ?? null,
      imageUrl: f.imageUrl ?? null,
      title: f.productName || f.name,
    })
    cur.sizes.set(f.unitsPerBag, (cur.sizes.get(f.unitsPerBag) ?? 0) + f.bags)
    if (!cur.formats.includes(f.unitsPerBag)) cur.formats.push(f.unitsPerBag)
    cur.orders = Math.max(cur.orders, f.orders)
    bumpOldest(cur, f.oldestConfirmedAt)
  }
  const drafts = [...byVariant.entries()].map(([variantId, info]) => {
    const counts: Record<number, number> = {}
    for (const [size, bagsN] of info.sizes) counts[size] = bagsN
    const labels = rowLabels({
      productTitle: info.productTitle,
      variantTitle: info.variantTitle,
      sku: info.sku,
      fallback: info.sku || info.title || variantId,
    })
    return {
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
      formats: sortFormats(info.formats),
      counts,
      kitUnits: info.kitUnits || undefined,
      demanded: plannedUnits(counts) + info.kitUnits,
      included: true,
      ordersCovered: info.orders || null,
      oldestConfirmedAt: info.oldest,
    } satisfies Draft
  })
  return { drafts, packPlanMixed, kits, unconfigured }
}

function draftsFromHandout(h: HandoutDetail): Draft[] {
  return h.lines
    .filter((l) => l.taken > 0 || (l.plan ?? []).some((p) => p.bags > 0))
    .map((l) => {
      const counts: Record<number, number> = {}
      const formats: number[] = []
      for (const p of l.plan ?? []) {
        if (p.bags > 0) {
          counts[p.size] = p.bags
          formats.push(p.size)
        }
      }
      if (!formats.length && l.taken > 0) {
        counts[1] = l.taken
        formats.push(1)
      }
      const labels = rowLabels({
        productTitle: l.variant?.title,
        variantTitle: l.variant?.title,
        sku: l.variant?.sku,
        fallback: l.variantId,
      })
      return {
        variantId: l.variantId,
        productId: l.variantId,
        variantLabel: labels.variantLabel,
        productLine: labels.productLine || (l.variant?.sku ?? ''),
        title: l.variant?.title || l.variantId,
        sku: l.variant?.sku ?? null,
        imageUrl: l.variant?.imageUrl ?? null,
        sources: null,
        holders: [],
        fromLocationId: null,
        formats: sortFormats(formats),
        counts,
        demanded: plannedUnits(counts),
        included: true,
        ordersCovered: null,
        oldestConfirmedAt: null,
      } satisfies Draft
    })
}

/** Entrepôt › Nouvelle / Compléter dotation. */
export function HandoutOpenDialog(props: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const requestCloseRef = useRef<() => void>(() => {
    if (!busy) props.onClose()
  })

  return (
    <Modal
      open={props.open}
      onOpenChange={(v) => {
        if (!v) requestCloseRef.current()
      }}
    >
      <ModalContent
        size="lg"
        onEscapeKeyDown={(e) => {
          e.preventDefault()
          requestCloseRef.current()
        }}
      >
        {props.open ? (
          <OpenShell
            key={`${props.topUp?.id ?? 'new'}:${props.seedLines?.map((s) => s.variantId).join(',') ?? ''}`}
            {...props}
            busy={busy}
            setBusy={setBusy}
            onClose={() => {
              if (!busy) props.onClose()
            }}
            registerRequestClose={(fn) => {
              requestCloseRef.current = fn
            }}
          />
        ) : (
          <ModalHeader
            icon={<PackagePlus className="size-4" strokeWidth={2} />}
            title={t('wmsHandout.open.title')}
            description={t('wmsHandout.open.subtitle')}
            titleSize="display"
            onClose={() => {
              if (!busy) props.onClose()
            }}
          />
        )}
      </ModalContent>
    </Modal>
  )
}

function OpenShell({
  onClose,
  warehouses,
  defaultWarehouseId,
  topUp,
  seedLines,
  openHandouts,
  onDone,
  onSeeHandout,
  onHandoutClosed,
  busy,
  setBusy,
  registerRequestClose,
}: Props & {
  busy: boolean
  setBusy: (b: boolean) => void
  onClose: () => void
  registerRequestClose: (fn: () => void) => void
}) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const locationsOff = useLocationsOff()
  const canDefinePacks = user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
  const rowRefs = useRef<Record<string, HTMLLIElement | null>>({})
  const [warehouseId, setWarehouseId] = useState<string>(
    topUp?.warehouseId ?? defaultWarehouseId ?? warehouses[0]?.id ?? '',
  )
  const [workerId, setWorkerId] = useState(topUp?.worker.userId ?? '')
  const [lines, setLines] = useState<Draft[]>(() => (seedLines?.length ? seedLines.map(draftFromSeed) : []))
  const [packPlanMixed, setPackPlanMixed] = useState<Array<{ templateId: string; parcels: number }>>([])
  const [kitHints, setKitHints] = useState<WaitingDrafts['kits']>([])
  const [unconfigured, setUnconfigured] = useState<WaitingDrafts['unconfigured']>([])
  const [kitConfigureLink, setKitConfigureLink] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [addingPacker, setAddingPacker] = useState(false)
  const [packerName, setPackerName] = useState('')
  const [packerPhone, setPackerPhone] = useState('')
  const [packerBusy, setPackerBusy] = useState(false)
  const [reservedPrompt, setReservedPrompt] = useState<string | null>(null)
  const [allowAnyway, setAllowAnyway] = useState(false)
  const [finishHandout, setFinishHandout] = useState<HandoutDetail | null>(null)
  const [mode, setMode] = useState<ContentMode>(seedLines?.length || topUp ? 'scan' : 'orders')
  const [workerQuery, setWorkerQuery] = useState('')
  const [discardOpen, setDiscardOpen] = useState(false)
  const optional = `(${t('address.optional')})`
  const seededRef = useRef(false)
  const ordersFilledRef = useRef(Boolean(seedLines?.length || topUp))
  const lastFilledRef = useRef<string | null>(null)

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
  const overdueQ = useQuery({
    queryKey: scope
      ? queryKeys.orders.wmsHandouts(scope, 'overdue', warehouseId || 'all')
      : ['orders', 'handouts', 'overdue', 'off'],
    queryFn: () => fetchOverdueHandouts(token!, warehouseId || undefined),
    enabled: Boolean(token && scope),
    staleTime: 60_000,
  })

  const workers = workersQ.data ?? []
  const existingOpen = useMemo(() => {
    if (topUp) return openHandouts.find((h) => h.id === topUp.id) ?? null
    if (!workerId) return null
    return openHandouts.find((h) => h.worker.userId === workerId && h.status === 'OPEN') ?? null
  }, [topUp, workerId, openHandouts])

  const effectiveTopUp = useMemo(() => {
    if (topUp) return topUp
    if (!existingOpen) return null
    return {
      id: existingOpen.id,
      worker: existingOpen.worker,
      warehouseId: existingOpen.warehouse.id,
    }
  }, [topUp, existingOpen])

  const isTopUpMode = Boolean(effectiveTopUp)
  const titleName = firstName(effectiveTopUp?.worker.name ?? topUp?.worker.name ?? '')

  const lastHandoutId = useMemo(() => {
    if (!workerId) return null
    const rows = openHandouts
      .filter((h) => h.worker.userId === workerId)
      .sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt))
    return rows[0]?.id ?? null
  }, [workerId, openHandouts])

  const detailQ = useQuery({
    queryKey: scope && existingOpen
      ? queryKeys.orders.wmsHandouts(scope, 'detail', existingOpen.id)
      : ['orders', 'handouts', 'detail', 'off'],
    queryFn: () => fetchHandout(token!, existingOpen!.id),
    enabled: Boolean(token && scope && existingOpen),
    staleTime: 15_000,
  })

  const lastDetailQ = useQuery({
    queryKey: scope && lastHandoutId && mode === 'last'
      ? queryKeys.orders.wmsHandouts(scope, 'detail', `last:${lastHandoutId}`)
      : ['orders', 'handouts', 'last', 'off'],
    queryFn: () => fetchHandout(token!, lastHandoutId!),
    enabled: Boolean(token && scope && lastHandoutId && mode === 'last'),
    staleTime: 30_000,
  })

  const overdue = useMemo(() => {
    if (!existingOpen) return null
    return (overdueQ.data?.items ?? []).find((o) => o.handoutId === existingOpen.id) ?? null
  }, [existingOpen, overdueQ.data])

  useEffect(() => {
    setAllowAnyway(false)
  }, [existingOpen?.id])

  async function attachSources(next: Draft[], opts?: { cap?: boolean }) {
    if (!token || !warehouseId) return
    const cap = opts?.cap ?? false
    await Promise.all(
      next.map(async (row) => {
        const res = await fetchHandoutSources(token, warehouseId, row.variantId).catch(() => ({
          locations: [] as HandoutSource[],
          holders: [] as HandoutHolder[],
        }))
        const physical = res.locations[0]?.physical ?? 0
        setLines((prev) =>
          prev.map((l) => {
            if (l.variantId !== row.variantId) return l
            return {
              ...l,
              sources: res.locations,
              holders: res.holders,
              fromLocationId: res.locations[0]?.locationId ?? l.fromLocationId,
              counts: cap ? capCountsToStock(l.counts, physical) : l.counts,
              kitUnits: cap
                ? Math.min(l.kitUnits ?? 0, Math.max(0, physical - plannedUnits(capCountsToStock(l.counts, physical))))
                : l.kitUnits,
            }
          }),
        )
      }),
    )
  }

  // Prefill from À emballer when opening in orders mode.
  useEffect(() => {
    if (mode !== 'orders' || ordersFilledRef.current || !waitingQ.data || seedLines?.length) return
    ordersFilledRef.current = true
    const next = draftsFromWaiting(waitingQ.data)
    setLines(next.drafts)
    setPackPlanMixed(next.packPlanMixed)
    setKitHints(next.kits)
    setUnconfigured(next.unconfigured)
    void attachSources(next.drafts)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- attach once when waiting arrives
  }, [mode, waitingQ.data, seedLines?.length])

  // Load last handout content when switching to « Reprendre la dernière ».
  useEffect(() => {
    if (mode !== 'last') return
    if (!lastDetailQ.data) {
      if (lastDetailQ.isFetched && !lastHandoutId) setLines([])
      return
    }
    if (lastFilledRef.current === lastDetailQ.data.id) return
    lastFilledRef.current = lastDetailQ.data.id
    const next = draftsFromHandout(lastDetailQ.data)
    setLines(next)
    setPackPlanMixed((lastDetailQ.data.packPlanMixed ?? []).map((m) => ({ templateId: m.templateId, parcels: m.parcels })))
    setKitHints(
      (lastDetailQ.data.packPlanMixed ?? []).map((m) => ({
        templateId: m.templateId,
        name: m.name,
        parcels: m.parcels,
        composition: m.lines.map((l) => `${l.qty} ${displayProductTitle(l.title, null, l.title)}`).join(' + '),
      })),
    )
    setUnconfigured([])
    void attachSources(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, lastDetailQ.data, lastDetailQ.isFetched, lastHandoutId])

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

  function switchMode(next: ContentMode) {
    setMode(next)
    if (next === 'orders') {
      ordersFilledRef.current = false
      lastFilledRef.current = null
      if (waitingQ.data) {
        ordersFilledRef.current = true
        const nextWaiting = draftsFromWaiting(waitingQ.data)
        setLines(nextWaiting.drafts)
        setPackPlanMixed(nextWaiting.packPlanMixed)
        setKitHints(nextWaiting.kits)
        setUnconfigured(nextWaiting.unconfigured)
        void attachSources(nextWaiting.drafts)
      } else {
        setLines([])
        setPackPlanMixed([])
        setKitHints([])
        setUnconfigured([])
      }
    } else if (next === 'scan') {
      lastFilledRef.current = null
      setLines([])
      setPackPlanMixed([])
      setKitHints([])
      setUnconfigured([])
    } else {
      lastFilledRef.current = null
      setLines([])
      setPackPlanMixed([])
      setKitHints([])
      setUnconfigured([])
    }
  }

  const activeLines = useMemo(() => lines.filter((l) => l.included), [lines])
  const physicalOf = (l: Draft) => l.sources?.find((s) => s.locationId === l.fromLocationId)?.physical ?? 0
  const lineQty = (l: Draft) => plannedUnits(l.counts) + (l.kitUnits ?? 0)
  const units = useMemo(() => activeLines.reduce((n, l) => n + lineQty(l), 0), [activeLines])
  const bags = useMemo(() => activeLines.reduce((n, l) => n + bagCount(l.counts), 0), [activeLines])
  const ordersCovered = useMemo(
    () => activeLines.reduce((n, l) => n + (l.ordersCovered ?? 0), 0),
    [activeLines],
  )
  const stockShort = useMemo(
    () =>
      activeLines.some((l) => {
        const qty = lineQty(l)
        if (qty <= 0) return false
        return qty > physicalOf(l)
      }),
    [activeLines],
  )
  const invalid = activeLines.some((l) => {
    const qty = lineQty(l)
    if (qty <= 0) return true
    if (!locationsOff && !l.fromLocationId) return true
    return qty > physicalOf(l)
  })
  const overdueBlocks = Boolean(overdue && !allowAnyway)
  const disabledReason = (() => {
    if (busy) return undefined
    if (overdueBlocks) return t('wmsHandout.open.overdueWarn')
    if (!topUp && !workerId) return t('wmsHandout.open.pickWorker')
    if (!topUp && !warehouseId) return t('wmsHandout.open.warehouse')
    if (!activeLines.length) return t('wmsHandout.open.empty')
    for (const l of activeLines) {
      const qty = lineQty(l)
      const physical = physicalOf(l)
      if (qty <= 0) {
        if (l.demanded != null && l.demanded > 0 && physical <= 0) {
          return t('wmsHandout.open.stockInsufficient')
        }
        return t('wmsHandout.open.needQty')
      }
      if (!locationsOff && !l.fromLocationId) return t('wmsHandout.open.needFrom')
      if (qty > physical) return t('wmsHandout.open.stockInsufficient')
    }
    return undefined
  })()

  function setCount(variantId: string, size: number, n: number) {
    setLines((prev) =>
      prev.map((x) =>
        x.variantId === variantId ? { ...x, counts: { ...x.counts, [size]: Math.max(0, n) } } : x,
      ),
    )
  }

  async function submit(allowReserved = false) {
    if (!token) return
    if (!activeLines.length) {
      setError(t('wmsHandout.open.empty'))
      return
    }
    if (overdueBlocks) return
    setBusy(true)
    setLines((prev) => prev.map((l) => ({ ...l, saving: l.included })))
    setError(null)
    const payload = activeLines.map((l) => ({
      variantId: l.variantId,
      qty: lineQty(l),
      fromLocationId: l.fromLocationId,
      packPlan: toPlan(l.counts),
    }))
    try {
      const h = effectiveTopUp
        ? await addHandoutLines(token, effectiveTopUp.id, payload, { allowReserved, packPlanMixed })
        : await openHandout(token, {
            warehouseId,
            workerUserId: workerId,
            lines: payload,
            allowReserved,
            packPlanMixed,
          })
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
          if (effectiveTopUp) {
            const fresh = await fetchHandout(token, effectiveTopUp.id)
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
      const body = e instanceof ApiError && e.body && typeof e.body === 'object' ? (e.body as { messageCode?: string }) : null
      if (body?.messageCode === 'handout.kitUnconfigured' || body?.messageCode === 'handout.kitNotPhysical') {
        setError(errText(e, t('api.handout.kitNotPhysical')))
        setKitConfigureLink(body.messageCode === 'handout.kitUnconfigured')
        return
      }
      setKitConfigureLink(false)
      setError(errText(e, t('common.error')))
    } finally {
      setBusy(false)
      setLines((prev) => prev.map((l) => ({ ...l, saving: false })))
    }
  }

  async function startCloseFirst() {
    if (!token || !existingOpen) return
    const h = detailQ.data ?? (await fetchHandout(token, existingOpen.id))
    setFinishHandout(h)
  }

  const hasDirtyLines = lines.some((l) => l.included && plannedUnits(l.counts) > 0)
  function requestClose() {
    if (busy) return
    if (hasDirtyLines) {
      setDiscardOpen(true)
      return
    }
    onClose()
  }
  registerRequestClose(requestClose)

  const meId = user?.id
  const sortedWorkers = useMemo(() => {
    const q = workerQuery.trim().toLowerCase()
    const filtered = q ? workers.filter((w) => w.name.toLowerCase().includes(q)) : workers
    const floor = filtered.filter((w) => w.worker)
    const other = filtered.filter((w) => !w.worker)
    const me = filtered.find((w) => w.userId === meId)
    const rest = [...floor, ...other].filter((w) => w.userId !== meId)
    return me ? [me, ...rest] : rest
  }, [workers, workerQuery, meId])

  const showWorkerSearch = workers.length >= WORKER_SEARCH_MIN
  const shellLoading = Boolean(!topUp && (workersQ.isPending || (mode === 'orders' && waitingQ.isPending && !waitingQ.data)))

  const headerTitle = isTopUpMode
    ? t('wmsHandout.open.topUpTitle', { name: titleName, ofName: frenchDe(titleName) })
    : t('wmsHandout.open.title')
  const headerDesc = isTopUpMode ? t('wmsHandout.open.topUpSubtitle') : t('wmsHandout.open.subtitle')
  const confirmLabel = busy
    ? t('wmsHandout.open.opening')
    : isTopUpMode
      ? t('wmsHandout.open.addToHandoutBags', { n: bags })
      : t('wmsHandout.open.submitBags', { n: bags })

  const infoDetail = detailQ.data
  const infoHeld = infoDetail?.totals.held ?? existingOpen?.totals.held ?? 0
  const infoPacked = infoDetail?.totals.prepacked ?? existingOpen?.totals.prepacked ?? 0
  const infoProducts = infoDetail ? productSummary(infoDetail) : '—'

  const allIncluded = lines.length > 0 && lines.every((l) => l.included)
  const summaryText =
    ordersCovered > 0
      ? t('wmsHandout.open.summaryBar', {
          products: activeLines.length,
          bags,
          units,
          orders: ordersCovered,
        })
      : t('wmsHandout.open.summaryBarNoOrders', {
          products: activeLines.length,
          bags,
          units,
        })

  function workerLoad(userId: string) {
    const open = openHandouts.find((h) => h.worker.userId === userId && h.status === 'OPEN')
    if (!open) {
      return { open: null as HandoutListItem | null, label: t('wmsHandout.open.workerIdle', { n: 0 }), warn: false }
    }
    const isOd = (overdueQ.data?.items ?? []).some((o) => o.handoutId === open.id)
    return {
      open,
      label: t('wmsHandout.open.workerOpenSince', {
        time: formatAppTime(open.openedAt),
        n: open.totals.held,
      }),
      warn: true,
      overdue: isOd,
    }
  }

  const formatKind = (size: number) =>
    size === 1 ? t('wmsHandout.open.sacSize', { n: 1 }) : bagKindLabel(t, size) ?? t('wmsHandout.bag.pack', { n: size })

  return (
    <>
      <ModalHeader
        icon={<PackagePlus className="size-4" strokeWidth={2} />}
        title={
          <span className="relative inline-grid">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={headerTitle}
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                transition={{ duration: 0.16 }}
                className="col-start-1 row-start-1"
              >
                {headerTitle}
              </motion.span>
            </AnimatePresence>
          </span>
        }
        description={headerDesc}
        titleSize="display"
        onClose={requestClose}
      />
      <ModalBody className="gap-4">
        {shellLoading ? (
          <OpenSkeleton />
        ) : (
          <>
            {!topUp ? (
              <section className="grid gap-2" aria-label={t('wmsHandout.open.worker')}>
                <ModalFieldLabel>{t('wmsHandout.open.worker')}</ModalFieldLabel>
                {showWorkerSearch ? (
                  <div className="relative">
                    <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={workerQuery}
                      onChange={(e) => setWorkerQuery(e.target.value)}
                      placeholder={t('wmsHandout.open.searchWorker')}
                      className="ps-8"
                      aria-label={t('wmsHandout.open.searchWorker')}
                    />
                  </div>
                ) : null}
                {meId && workers.some((w) => w.userId === meId) ? (
                  <div className="flex">
                    <Button
                      type="button"
                      size="sm"
                      variant={workerId === meId ? 'secondary' : 'ghost'}
                      onClick={() => {
                        setAddingPacker(false)
                        setWorkerId(meId)
                      }}
                    >
                      {t('wmsHandout.open.me')}
                    </Button>
                  </div>
                ) : null}
                <ul
                  className="grid max-h-[220px] gap-2 overflow-y-auto pe-0.5"
                  role="listbox"
                  aria-label={t('wmsHandout.open.worker')}
                >
                  {sortedWorkers.map((w) => {
                    const load = workerLoad(w.userId)
                    const selected = workerId === w.userId && !addingPacker
                    return (
                      <li key={w.userId}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          data-testid={`handout-worker-${w.userId}`}
                          className={cn(
                            'flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-start transition-colors',
                            selected
                              ? 'border-foreground/25 bg-surface-2 shadow-sm'
                              : 'border-surface-border bg-card hover:bg-surface-2/80',
                          )}
                          onClick={() => {
                            setAddingPacker(false)
                            setWorkerId(w.userId)
                          }}
                        >
                          <Avatar name={w.name} size="md" className="mt-0.5" />
                          <span className="min-w-0 flex-1 leading-tight">
                            <span className="block truncate font-medium text-foreground">
                              {w.name}
                              {w.userId === meId ? (
                                <span className="ms-1.5 text-body-xs font-normal text-muted-foreground">
                                  ({t('wmsHandout.open.me')})
                                </span>
                              ) : null}
                            </span>
                            <span
                              className={cn(
                                'mt-0.5 block text-body-xs',
                                load.warn
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-muted-foreground',
                              )}
                            >
                              {load.label}
                            </span>
                            {load.open ? (
                              <span className="mt-1 inline-flex flex-wrap items-center gap-2">
                                <Badge variant="warning">{t('wmsHandout.open.completeThis')}</Badge>
                                <button
                                  type="button"
                                  className="text-body-xs font-medium text-foreground underline-offset-2 hover:underline"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setWorkerId(w.userId)
                                    onSeeHandout?.(load.open!.id)
                                  }}
                                >
                                  {t('wmsHandout.open.completeThis')}
                                </button>
                              </span>
                            ) : null}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                  <li>
                    <button
                      type="button"
                      className={cn(
                        'flex w-full items-center gap-2 rounded-xl border border-dashed px-3 py-2.5 text-start text-body-sm text-muted-foreground transition-colors hover:bg-surface-2/80',
                        addingPacker && 'border-foreground/25 bg-surface-2 text-foreground',
                      )}
                      onClick={() => {
                        setAddingPacker(true)
                        setWorkerId('')
                      }}
                    >
                      {t('wmsHandout.open.addPacker')}
                    </button>
                  </li>
                </ul>
                {addingPacker ? (
                  <div className="grid gap-3 rounded-xl border border-surface-border bg-surface-2 p-3">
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
                {warehouses.length > 1 ? (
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
                ) : null}
              </section>
            ) : null}

            <AnimatePresence initial={false}>
              {existingOpen && overdue && !allowAnyway ? (
                <motion.div
                  key={`od-${existingOpen.id}`}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="flex flex-col gap-2 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2.5 text-body-sm text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100"
                  data-testid="handout-open-overdue"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <div className="min-w-0 flex-1 leading-snug">
                      <p className="font-medium">{t('wmsHandout.open.overdueWarn')}</p>
                      <p className="mt-0.5 text-body-xs opacity-90">
                        {t('wmsHandout.open.overdueHold', {
                          when: formatAppDateTime(existingOpen.openedAt),
                          held: infoHeld,
                          packed: infoPacked,
                        })}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 ps-6">
                    <Button type="button" size="sm" onClick={() => void startCloseFirst()}>
                      {t('wmsHandout.open.closeFirst')}
                    </Button>
                    <Button type="button" size="sm" variant="secondary" onClick={() => setAllowAnyway(true)}>
                      {t('wmsHandout.open.addAnyway')}
                    </Button>
                  </div>
                </motion.div>
              ) : existingOpen ? (
                <motion.div
                  key={`info-${existingOpen.id}`}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-start gap-2 rounded-xl border border-surface-border bg-surface-2 px-3 py-2.5 text-body-sm"
                  data-testid="handout-open-existing"
                >
                  <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1 leading-snug">
                    <p className="text-foreground">
                      {t('wmsHandout.open.existingInfo', {
                        when: formatAppDateTime(existingOpen.openedAt),
                        held: infoHeld,
                        products: infoProducts,
                        packed: infoPacked,
                      })}
                    </p>
                    {onSeeHandout ? (
                      <button
                        type="button"
                        className="mt-1 font-medium text-foreground underline-offset-2 hover:underline"
                        onClick={() => onSeeHandout(existingOpen.id)}
                      >
                        {t('wmsHandout.open.existingSee')}
                      </button>
                    ) : null}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>

            <section className="grid gap-3" aria-label={t('wmsHandout.open.sectionContent')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <ModalFieldLabel className="mb-0">{t('wmsHandout.open.sectionContent')}</ModalFieldLabel>
                {!topUp ? (
                  <SegmentedControl
                    ariaLabel={t('wmsHandout.open.sectionContent')}
                    className="self-start"
                    items={[
                      { id: 'orders', label: t('wmsHandout.open.mode.orders') },
                      { id: 'scan', label: t('wmsHandout.open.mode.scan') },
                      { id: 'last', label: t('wmsHandout.open.mode.last') },
                    ]}
                    value={mode}
                    onChange={(id) => switchMode(id as ContentMode)}
                  />
                ) : null}
              </div>

              {mode === 'orders' && !topUp ? (
                <p className="text-body-xs text-muted-foreground">
                  <Badge variant="success" className="me-1.5 align-middle">
                    {t('wmsHandout.open.mode.recommended')}
                  </Badge>
                  {t('wmsHandout.open.fillFromOrders')}
                </p>
              ) : null}

              {mode === 'scan' || topUp ? (
                <VariantPicker
                  warehouseId={warehouseId}
                  onPick={(h) => void addHit(h)}
                  autoFocus
                  inlineResults
                  blockOutOfStock
                  hideLabel
                  searchLabel={t('wmsHandout.open.addOrScan')}
                />
              ) : null}

              {mode === 'orders' && !topUp && lines.length > 0 ? (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    className="text-body-sm font-medium text-foreground underline-offset-2 hover:underline"
                    onClick={() =>
                      setLines((prev) => prev.map((l) => ({ ...l, included: !allIncluded })))
                    }
                  >
                    {allIncluded ? t('wmsHandout.open.deselectAll') : t('wmsHandout.open.selectAll')}
                  </button>
                </div>
              ) : null}

              {mode === 'orders' && !topUp && unconfigured.length ? (
                <ul className="grid gap-2" data-testid="handout-open-unconfigured">
                  {unconfigured.map((u) => (
                    <li
                      key={u.variantId ?? u.name}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100"
                    >
                      <span>
                        {t('ordersUi.flag.undefinedKit')} · {u.bags} × {u.name}
                      </span>
                      <Link className="font-medium underline-offset-2 hover:underline" to="/app/products?tab=packs&kits=todo">
                        {t('wmsHandout.open.configureKit')}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}

              {mode === 'orders' && !topUp && kitHints.length ? (
                <ul className="grid gap-1" data-testid="handout-open-kits">
                  {kitHints.map((k) => (
                    <li key={k.templateId} className="text-body-sm text-foreground">
                      {t('wmsHandout.open.toAssemble', { n: k.parcels, name: k.name, composition: k.composition })}
                    </li>
                  ))}
                </ul>
              ) : null}

              {mode === 'orders' && !topUp && !lines.length && !unconfigured.length && waitingQ.isFetched ? (
                <EmptyState
                  icon={Package}
                  title={t('wmsHandout.open.emptyOrdersTitle')}
                  action={
                    <Button type="button" size="sm" onClick={() => switchMode('scan')}>
                      {t('wmsHandout.open.emptyOrdersAction')}
                    </Button>
                  }
                />
              ) : null}

              {mode === 'last' && !topUp && !lastHandoutId && workerId ? (
                <EmptyState icon={Package} title={t('wmsHandout.open.emptyLast')} size="compact" />
              ) : null}

              {mode === 'last' && !topUp && !workerId ? (
                <p className="text-body-sm text-muted-foreground">{t('wmsHandout.open.pickWorker')}</p>
              ) : null}

              {mode === 'last' && lastDetailQ.isPending && lastHandoutId ? (
                <div className={cn(skeletonRootClass, 'grid gap-2')} aria-busy="true">
                  <SkeletonBar width="100%" />
                  <SkeletonBar width="92%" />
                  <SkeletonBar width="88%" />
                </div>
              ) : null}

              <ul className="grid gap-0">
                <AnimatePresence initial={false}>
                  {lines.map((l) => {
                    const physical = physicalOf(l)
                    const qty = lineQty(l)
                    const sourcesPending = l.sources == null
                    const blocked = !sourcesPending && physical <= 0
                    const partial = !sourcesPending && physical > 0 && qty > physical
                    const packs = hasPackFormats(l.formats)
                    const formatsToShow = packs ? l.formats : [1]
                    return (
                      <motion.li
                        key={l.variantId}
                        layout
                        ref={(el) => {
                          rowRefs.current[l.variantId] = el
                        }}
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18 }}
                        className={cn(
                          'flex flex-col gap-2 border-b border-neutral-100 py-3 dark:border-white/[0.06]',
                          (!l.included || blocked) && 'opacity-60',
                          l.saving && 'opacity-70',
                        )}
                        data-testid="handout-open-line"
                      >
                        <div className="flex items-start gap-2.5">
                          {mode === 'orders' && !topUp ? (
                            <Checkbox
                              className="mt-1.5"
                              checked={l.included}
                              disabled={blocked}
                              onCheckedChange={(v) =>
                                setLines((prev) =>
                                  prev.map((x) =>
                                    x.variantId === l.variantId ? { ...x, included: v === true } : x,
                                  ),
                                )
                              }
                              aria-label={l.variantLabel}
                            />
                          ) : null}
                          <ImageThumb src={l.imageUrl ?? undefined} name={l.variantLabel} size={36} />
                          <div className="min-w-0 flex-1 leading-tight">
                            <p className="truncate text-sm font-medium text-foreground">{l.variantLabel}</p>
                            {l.productLine ? (
                              <p className="truncate text-body-xs text-muted-foreground">{l.productLine}</p>
                            ) : null}
                            {(l.ordersCovered || l.oldestConfirmedAt) && mode === 'orders' ? (
                              <p className="mt-0.5 truncate text-body-xs text-muted-foreground">
                                {l.ordersCovered
                                  ? t(
                                      l.ordersCovered === 1
                                        ? 'wmsHandout.open.ordersCovered.one'
                                        : 'wmsHandout.open.ordersCovered',
                                      { n: l.ordersCovered },
                                    )
                                  : null}
                                {l.ordersCovered && l.oldestConfirmedAt ? ' · ' : null}
                                {l.oldestConfirmedAt
                                  ? t('wmsHandout.open.oldestSince', {
                                      date: formatAppDateShort(l.oldestConfirmedAt),
                                    })
                                  : null}
                              </p>
                            ) : null}
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {formatsToShow
                                .filter((size) => (l.counts[size] ?? 0) > 0 || mode === 'orders')
                                .map((size) => (
                                  <Badge key={size} variant="neutral">
                                    {t('wmsHandout.open.formatChip', {
                                      kind: formatKind(size),
                                      bags: l.counts[size] ?? 0,
                                    })}
                                  </Badge>
                                ))}
                                {(l.kitUnits ?? 0) > 0 ? (
                                  <Badge variant="info">{t('wmsHandout.open.kitUnits', { n: l.kitUnits ?? 0 })}</Badge>
                                ) : null}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-start gap-1">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-8"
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
                                  onSelect={() =>
                                    setLines((prev) => prev.filter((x) => x.variantId !== l.variantId))
                                  }
                                >
                                  {t('wmsHandout.open.remove')}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              aria-label={t('wmsHandout.open.remove')}
                              disabled={busy}
                              onClick={() =>
                                setLines((prev) => prev.filter((x) => x.variantId !== l.variantId))
                              }
                            >
                              <X className="size-4" />
                            </Button>
                          </div>
                        </div>

                        <div
                          className={cn(
                            'flex flex-wrap items-center gap-2',
                            mode === 'orders' && !topUp ? 'sm:ps-11' : 'sm:ps-12',
                          )}
                        >
                          {formatsToShow.map((size) => (
                            <label key={size} className="flex items-center gap-1.5 text-body-xs text-muted-foreground">
                              <span className="tabular-nums">{formatKind(size)}</span>
                              <Stepper
                                label={formatKind(size)}
                                value={l.counts[size] ?? 0}
                                min={0}
                                disabled={busy || blocked || !l.included}
                                invalid={partial || blocked}
                                onChange={(n) => setCount(l.variantId, size, n)}
                              />
                            </label>
                          ))}
                          <span className="text-body-xs tabular-nums text-muted-foreground">
                            {t('wmsHandout.open.unitsEq', { n: qty })}
                          </span>
                          {sourcesPending ? (
                            <SkeletonBar width={88} className="h-5" />
                          ) : blocked ? (
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              <Badge variant="critical">{t('wmsHandout.open.stockNone')}</Badge>
                              <Link
                                to="/app/wms/reception?tab=receptionner"
                                className="text-body-xs font-medium text-foreground underline-offset-2 hover:underline"
                              >
                                {t('wmsHandout.open.receiveStock')}
                              </Link>
                            </span>
                          ) : partial ? (
                            <Badge variant="warning">
                              {t('wmsHandout.open.stockPartial', { have: physical, need: qty })}
                            </Badge>
                          ) : (
                            <Badge variant="success">{t('wmsHandout.open.stockOk', { n: physical })}</Badge>
                          )}
                        </div>
                      </motion.li>
                    )
                  })}
                </AnimatePresence>
              </ul>
            </section>

            {error ? (
              <ModalFieldHelp error>
                {error}
                {kitConfigureLink ? (
                  <>
                    {' '}
                    <Link className="underline-offset-2 hover:underline" to="/app/products?tab=packs&kits=todo">
                      {t('wmsHandout.open.configureKit')}
                    </Link>
                  </>
                ) : null}
              </ModalFieldHelp>
            ) : null}
          </>
        )}
      </ModalBody>

      <div
        className="shrink-0 border-t border-surface-border bg-surface-2/90 px-5 py-2.5"
        data-testid="handout-open-summary"
      >
        {activeLines.length > 0 ? (
          <>
            <p className="text-body-sm tabular-nums text-foreground">
              <TweenNumber value={activeLines.length} />
              {' · '}
              <TweenNumber value={bags} /> {t('wmsHandout.open.bagsWord')}
              {' · '}
              <TweenNumber value={units} /> {t('wmsHandout.open.unitsShort')}
              {ordersCovered > 0 ? (
                <>
                  {' · '}
                  {t('wmsHandout.open.ordersCovered', { n: ordersCovered })}
                </>
              ) : null}
            </p>
            {stockShort ? (
              <p className="mt-0.5 text-body-xs text-amber-700 dark:text-amber-300">
                {t('wmsHandout.open.summaryStockWarn')}
              </p>
            ) : (
              <p className="sr-only">{summaryText}</p>
            )}
          </>
        ) : (
          <p className="text-body-sm text-muted-foreground">{t('wmsHandout.open.linesEmpty')}</p>
        )}
      </div>

      <ModalFooter
        cancelLabel={t('common.cancel')}
        onCancel={requestClose}
        confirmLabel={
          <span className="relative inline-grid">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={confirmLabel}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.14 }}
                className="col-start-1 row-start-1"
              >
                {confirmLabel}
              </motion.span>
            </AnimatePresence>
          </span>
        }
        confirmDisabled={
          busy ||
          overdueBlocks ||
          !activeLines.length ||
          invalid ||
          (!topUp && (!workerId || !warehouseId))
        }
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
      <ConfirmModal
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        tone="danger"
        title={t('wmsHandout.open.discardTitle')}
        confirmLabel={t('wmsHandout.open.discardConfirm')}
        cancelLabel={t('wmsHandout.open.discardKeep')}
        onConfirm={() => {
          setDiscardOpen(false)
          onClose()
        }}
        body={<p>{t('wmsHandout.open.discardBody')}</p>}
      />
      <HandoutFinishDialog
        open={finishHandout != null}
        handoutId={finishHandout?.id ?? null}
        seed={
          finishHandout
            ? {
                worker: finishHandout.worker,
                warehouse: finishHandout.warehouse,
                openedAt: finishHandout.openedAt,
                totals: { taken: finishHandout.totals.taken },
              }
            : null
        }
        initial={finishHandout}
        overdue
        onClose={() => setFinishHandout(null)}
        onDone={(h) => {
          setFinishHandout(null)
          setAllowAnyway(false)
          onHandoutClosed?.(h)
        }}
      />
    </>
  )
}

function OpenSkeleton() {
  return (
    <div className={cn(skeletonRootClass, 'grid gap-4')} aria-busy="true" data-testid="handout-open-skeleton">
      <div className="grid gap-2">
        <SkeletonBar width={96} />
        <div className="grid gap-2">
          <div className="flex items-center gap-3 rounded-xl border border-surface-border px-3 py-2.5">
            <SkeletonBar width={40} className="!h-10 !rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <SkeletonBar width="40%" />
              <SkeletonBar width="70%" />
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-surface-border px-3 py-2.5">
            <SkeletonBar width={40} className="!h-10 !rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <SkeletonBar width="36%" />
              <SkeletonBar width="62%" />
            </div>
          </div>
        </div>
      </div>
      <div className="grid gap-2">
        <SkeletonBar width={72} />
        <SkeletonBar width={280} className="!h-9" />
        <SkeletonBar width="100%" />
        <SkeletonBar width="92%" />
        <SkeletonBar width="88%" />
      </div>
    </div>
  )
}
