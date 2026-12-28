import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ChevronDown, PackagePlus, Search } from 'lucide-react'
import { Avatar, Badge, Input, SkeletonBar, skeletonRootClass, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  ConfirmModal,
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { formatAppDateShort } from '@/lib/date-format'
import { frenchDe } from '@/lib/french-elision'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { ApiError } from '@/lib/api'
import { createEmployee } from '@/lib/team-api'
import {
  addHandoutLines,
  fetchHandout,
  fetchHandoutSources,
  fetchHandoutWorkers,
  fetchHandouts,
  fetchOverdueHandouts,
  fetchPackTemplates,
  fetchPrepackWaiting,
  HANDOUT_TAKES_RESERVED,
  openHandout,
  type HandoutDetail,
  type HandoutListItem,
  type HandoutSource,
  type HandoutWorker,
} from '@/lib/wms-handout-api'
import { cn } from '@/lib/utils'

import { HandoutFinishDialog } from './HandoutFinishDialog'
import {
  computeHandover,
  fillFromWaiting,
  handoutPayload,
  parcelCount,
  parcelModels,
  sumExpr,
  waitingByTemplate,
  type ParcelModel,
} from './handout-parcel-plan'
import { Stepper } from './handout-ui'
import { control, errText } from './handout-utils'
import { useLocationsOff } from './use-return-locations'

export type HandoutSeedLine = {
  variantId: string
  productId: string
  productTitle?: string | null
  variantTitle?: string | null
  sku?: string | null
  imageUrl?: string | null
  counts: Record<number, number>
  formats: number[]
  templateId?: string | null
  bags?: number
}

type Props = {
  open: boolean
  onClose: () => void
  warehouses: Array<{ id: string; name: string }>
  defaultWarehouseId: string | null
  topUp?: { id: string; worker: { userId: string; name: string }; warehouseId: string } | null
  seedLines?: HandoutSeedLine[]
  openHandouts: HandoutListItem[]
  onDone: (h: HandoutDetail) => void
  onSeeHandout?: (id: string) => void
  onHandoutClosed?: (h: HandoutDetail) => void
}

function firstName(full: string) {
  return full.trim().split(/\s+/)[0] || full
}

function todayYmd() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function defaultShift(): 'morning' | 'afternoon' {
  return new Date().getHours() >= 14 ? 'afternoon' : 'morning'
}

function seedQty(seeds: HandoutSeedLine[] | undefined, models: ParcelModel[]) {
  const qty: { [templateId: string]: number } = {}
  for (const m of models) qty[m.templateId] = 0
  if (!seeds?.length) return qty
  for (const seed of seeds) {
    if (seed.templateId && models.some((m) => m.templateId === seed.templateId)) {
      qty[seed.templateId] = (qty[seed.templateId] ?? 0) + Math.max(0, seed.bags ?? Object.values(seed.counts)[0] ?? 0)
      continue
    }
    for (const [sizeRaw, bags] of Object.entries(seed.counts)) {
      const size = Number(sizeRaw)
      const model = models.find(
        (m) => m.kind === 'single' && m.lines[0]?.variantId === seed.variantId && (m.packQty ?? 1) === size,
      )
      if (model && bags > 0) qty[model.templateId] = (qty[model.templateId] ?? 0) + bags
    }
  }
  return qty
}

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
        className="sm:max-w-[820px]"
        onEscapeKeyDown={(e) => {
          e.preventDefault()
          requestCloseRef.current()
        }}
      >
        {props.open ? (
          <OpenShell
            key={`${props.topUp?.id ?? 'new'}:${props.seedLines?.map((s) => s.templateId ?? s.variantId).join(',') ?? ''}`}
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
  const { token } = useAuth()
  const scope = useQueryScope()
  const locationsOff = useLocationsOff()
  const [warehouseId, setWarehouseId] = useState(topUp?.warehouseId ?? defaultWarehouseId ?? warehouses[0]?.id ?? '')
  const [workerId, setWorkerId] = useState(topUp?.worker.userId ?? '')
  const [shift, setShift] = useState<'morning' | 'afternoon'>(defaultShift)
  const [shiftDate, setShiftDate] = useState(todayYmd)
  const [qty, setQty] = useState<Record<string, number>>({})
  const [extra, setExtra] = useState<Record<string, number>>({})
  const [sources, setSources] = useState<Record<string, HandoutSource[]>>({})
  const [sourcesReady, setSourcesReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [kitConfigureLink, setKitConfigureLink] = useState(false)
  const [addingPacker, setAddingPacker] = useState(false)
  const [packerName, setPackerName] = useState('')
  const [packerPhone, setPackerPhone] = useState('')
  const [packerBusy, setPackerBusy] = useState(false)
  const [reservedPrompt, setReservedPrompt] = useState<string | null>(null)
  const [allowAnyway, setAllowAnyway] = useState(false)
  const [finishHandout, setFinishHandout] = useState<HandoutDetail | null>(null)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [workerQuery, setWorkerQuery] = useState('')
  const seededRef = useRef(false)
  const optional = `(${t('address.optional')})`

  const workersQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'list', 'workers') : ['orders', 'handouts', 'workers', 'off'],
    queryFn: () => fetchHandoutWorkers(token!),
    enabled: Boolean(token && scope && !topUp),
    staleTime: 5 * 60_000,
  })
  const templatesQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'templates', 'active') : ['orders', 'handouts', 'templates', 'off'],
    queryFn: () => fetchPackTemplates(token!),
    enabled: Boolean(token && scope),
    staleTime: 60_000,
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

  const models = useMemo(() => parcelModels(templatesQ.data ?? []), [templatesQ.data])
  const waiting = useMemo(() => waitingByTemplate(waitingQ.data), [waitingQ.data])
  const waitingOrders = waitingQ.data?.orders.length ?? 0

  useEffect(() => {
    if (!models.length || seededRef.current) return
    seededRef.current = true
    setQty(seedQty(seedLines, models))
  }, [models, seedLines])

  const variantIds = useMemo(() => [...new Set(models.flatMap((m) => m.lines.map((l) => l.variantId)))], [models])

  useEffect(() => {
    if (!token || !warehouseId || !variantIds.length) {
      setSourcesReady(!variantIds.length && Boolean(templatesQ.isFetched))
      return
    }
    let cancelled = false
    setSourcesReady(false)
    void Promise.all(
      variantIds.map(async (variantId) => {
        const res = await fetchHandoutSources(token, warehouseId, variantId).catch(() => ({
          locations: [] as HandoutSource[],
          holders: [],
        }))
        return [variantId, res.locations] as const
      }),
    ).then((rows) => {
      if (cancelled) return
      setSources(Object.fromEntries(rows))
      setSourcesReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [token, warehouseId, variantIds, templatesQ.isFetched])

  const stockOf = (variantId: string) => {
    const locs = sources[variantId] ?? []
    const best = [...locs].sort((a, b) => b.physical - a.physical || Number(b.isDefault) - Number(a.isDefault))[0]
    return { available: best?.physical ?? 0, fromLocationId: best?.locationId ?? null }
  }

  const available = useMemo(() => {
    const out: Record<string, number> = {}
    for (const id of variantIds) out[id] = stockOf(id).available
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sources drive the map
  }, [variantIds, sources])

  const handover = useMemo(() => computeHandover(models, qty, extra, available), [models, qty, extra, available])
  const parcels = parcelCount(qty)
  const units = handover.reduce((s, r) => s + r.total, 0)
  const stockShort = handover.some((r) => r.missing > 0)
  const missingLocations = !locationsOff && handover.some((r) => !stockOf(r.variantId).fromLocationId)

  const workers = useMemo(() => workersQ.data ?? [], [workersQ.data])
  const existingOpen = useMemo(() => {
    if (topUp) return openHandouts.find((h) => h.id === topUp.id) ?? null
    if (!workerId) return null
    return openHandouts.find((h) => h.worker.userId === workerId && h.status === 'OPEN') ?? null
  }, [topUp, workerId, openHandouts])

  const effectiveTopUp = useMemo(() => {
    if (topUp) return topUp
    if (!existingOpen) return null
    return { id: existingOpen.id, worker: existingOpen.worker, warehouseId: existingOpen.warehouse.id }
  }, [topUp, existingOpen])

  const isTopUpMode = Boolean(effectiveTopUp)
  const titleName = firstName(effectiveTopUp?.worker.name ?? topUp?.worker.name ?? '')
  const overdue = useMemo(() => {
    if (!existingOpen) return null
    return (overdueQ.data?.items ?? []).find((o) => o.handoutId === existingOpen.id) ?? null
  }, [existingOpen, overdueQ.data])

  useEffect(() => {
    setAllowAnyway(false)
  }, [existingOpen?.id])

  const detailQ = useQuery({
    queryKey: scope && existingOpen
      ? queryKeys.orders.wmsHandouts(scope, 'detail', existingOpen.id)
      : ['orders', 'handouts', 'detail', 'off'],
    queryFn: () => fetchHandout(token!, existingOpen!.id),
    enabled: Boolean(token && scope && existingOpen),
    staleTime: 15_000,
  })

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

  const overdueBlocks = Boolean(overdue && !allowAnyway)
  const disabledReason = (() => {
    if (busy) return undefined
    if (overdueBlocks) return t('wmsHandout.open.overdueWarn')
    if (!topUp && !workerId) return t('wmsHandout.open.pickWorker')
    if (!topUp && !warehouseId) return t('wmsHandout.open.warehouse')
    if (!parcels && !handover.length) return t('wmsHandout.open.emptyParcels')
    if (!sourcesReady) return t('wmsHandout.open.opening')
    if (missingLocations) return t('wmsHandout.open.needFrom')
    if (stockShort) {
      const short = handover.find((r) => r.missing > 0)
      return short ? t('wmsHandout.open.missing', { n: short.missing, title: short.title }) : t('wmsHandout.open.stockInsufficient')
    }
    return undefined
  })()

  async function submit(allowReserved = false) {
    if (!token) return
    if (!parcels && !handover.length) {
      setError(t('wmsHandout.open.emptyParcels'))
      return
    }
    if (overdueBlocks || stockShort) return
    setBusy(true)
    setError(null)
    const fromLocation = Object.fromEntries(handover.map((r) => [r.variantId, stockOf(r.variantId).fromLocationId]))
    const payload = handoutPayload(models, qty, handover, fromLocation)
    try {
      const h = effectiveTopUp
        ? await addHandoutLines(token, effectiveTopUp.id, payload.lines, {
            allowReserved,
            packPlanMixed: payload.packPlanMixed,
          })
        : await openHandout(token, {
            warehouseId,
            workerUserId: workerId,
            lines: payload.lines,
            allowReserved,
            packPlanMixed: payload.packPlanMixed,
            shift,
            shiftDate,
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
          }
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
    }
  }

  const dirty = parcels > 0 || Object.values(extra).some((n) => n > 0)
  function requestClose() {
    if (busy) return
    if (dirty) {
      setDiscardOpen(true)
      return
    }
    onClose()
  }
  registerRequestClose(requestClose)

  const shellLoading = Boolean(
    (!topUp && workersQ.isPending) || (templatesQ.isPending && !templatesQ.data) || (waitingQ.isPending && !waitingQ.data),
  )
  const headerTitle = isTopUpMode
    ? t('wmsHandout.open.topUpTitle', { name: titleName, ofName: frenchDe(titleName) })
    : t('wmsHandout.open.title')
  const headerDesc = isTopUpMode ? t('wmsHandout.open.topUpSubtitle') : t('wmsHandout.open.subtitle')
  const confirmLabel = busy
    ? t('wmsHandout.open.opening')
    : isTopUpMode
      ? t('wmsHandout.open.addToHandoutPrint')
      : t('wmsHandout.open.submitPrint')

  const selectedWorker = workers.find((w) => w.userId === workerId) ?? null
  const nameCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const w of workers) map.set(w.name.trim().toLowerCase(), (map.get(w.name.trim().toLowerCase()) ?? 0) + 1)
    return map
  }, [workers])

  function workerStatus(w: HandoutWorker) {
    const open = openHandouts.find((h) => h.worker.userId === w.userId && h.status === 'OPEN')
    return open ? t('wmsHandout.open.hasOpen') : t('wmsHandout.open.noOpen')
  }

  const filteredWorkers = workers.filter((w) => w.name.toLowerCase().includes(workerQuery.trim().toLowerCase()))
  const singles = models.filter((m) => m.kind === 'single')
  const kits = models.filter((m) => m.kind === 'kit')
  const unconfigured = (waitingQ.data?.formats ?? []).filter((f) => f.kind === 'unconfigured')

  return (
    <>
      <ModalHeader
        icon={<PackagePlus className="size-4" strokeWidth={2} />}
        title={headerTitle}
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
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <ModalFieldLabel>{t('wmsHandout.open.worker')}</ModalFieldLabel>
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="handout-worker-select"
                      aria-label={t('wmsHandout.open.worker')}
                      aria-expanded={pickerOpen}
                      className={cn(control, 'flex w-full items-center justify-between gap-2 text-start')}
                      onClick={() => setPickerOpen((v) => !v)}
                    >
                      {selectedWorker ? (
                        <span className="flex min-w-0 items-center gap-2">
                          <Avatar name={selectedWorker.name} size="sm" />
                          <span className="truncate font-medium">{selectedWorker.name}</span>
                          <span className="truncate text-body-xs text-muted-foreground">· {workerStatus(selectedWorker)}</span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{t('wmsHandout.open.pickWorker')}</span>
                      )}
                      <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                    {pickerOpen ? (
                      <div className="absolute z-20 mt-1 w-full rounded-xl border border-surface-border bg-card p-2 shadow-lg">
                        <div className="relative mb-2">
                          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            value={workerQuery}
                            onChange={(e) => setWorkerQuery(e.target.value)}
                            placeholder={t('wmsHandout.open.searchWorker')}
                            className="ps-8"
                            aria-label={t('wmsHandout.open.searchWorker')}
                            autoFocus
                          />
                        </div>
                        <ul className="max-h-56 overflow-y-auto" role="listbox" aria-label={t('wmsHandout.open.worker')}>
                          {filteredWorkers.map((w) => {
                            const dup = (nameCounts.get(w.name.trim().toLowerCase()) ?? 0) > 1
                            return (
                              <li key={w.userId}>
                                <button
                                  type="button"
                                  role="option"
                                  aria-selected={workerId === w.userId}
                                  data-testid={`handout-worker-${w.userId}`}
                                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-surface-2"
                                  onClick={() => {
                                    setWorkerId(w.userId)
                                    setAddingPacker(false)
                                    setPickerOpen(false)
                                  }}
                                >
                                  <Avatar name={w.name} size="sm" />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium">{w.name}</span>
                                    <span className="block truncate text-body-xs text-muted-foreground">
                                      {workerStatus(w)}
                                      {dup && w.phone ? ` · ${w.phone}` : ''}
                                    </span>
                                  </span>
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                        <button
                          type="button"
                          className="mt-1 w-full rounded-lg px-2 py-1.5 text-start text-body-sm text-muted-foreground hover:bg-surface-2"
                          onClick={() => {
                            setAddingPacker(true)
                            setPickerOpen(false)
                            setWorkerId('')
                          }}
                        >
                          {t('wmsHandout.open.addPacker')}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="w-full sm:w-[220px]">
                  <ModalFieldLabel>{t('wmsHandout.open.slot')}</ModalFieldLabel>
                  <div className="flex gap-2">
                    <Select value={shift} onValueChange={(v) => setShift(v as 'morning' | 'afternoon')} disabled={isTopUpMode}>
                      <SelectTrigger className="min-w-0 flex-1" aria-label={t('wmsHandout.open.slot')}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="morning">{t('wmsHandout.shift.morning')}</SelectItem>
                        <SelectItem value="afternoon">{t('wmsHandout.shift.afternoon')}</SelectItem>
                      </SelectContent>
                    </Select>
                    <DatePicker
                      className="w-[9.5rem]"
                      value={shiftDate}
                      disabled={isTopUpMode}
                      onChange={setShiftDate}
                    />
                  </div>
                  <p className="mt-1 text-body-xs text-muted-foreground">
                    {t('wmsHandout.open.slotValue', {
                      shift: t(`wmsHandout.shift.${shift}`),
                      date: formatAppDateShort(`${shiftDate}T00:00:00`),
                    })}
                  </p>
                </div>
              </div>
            ) : null}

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
                  <Button type="button" size="sm" loading={packerBusy} disabled={packerBusy || !packerName.trim()} onClick={() => void savePacker()}>
                    {t('wmsHandout.open.packerSave')}
                  </Button>
                  <Button type="button" size="sm" variant="secondary" disabled={packerBusy} onClick={() => setAddingPacker(false)}>
                    {t('common.cancel')}
                  </Button>
                </div>
              </div>
            ) : null}

            {!topUp && warehouses.length > 1 ? (
              <Select value={warehouseId} onValueChange={setWarehouseId}>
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

            {existingOpen && overdue && !allowAnyway ? (
              <div
                className="flex flex-col gap-2 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2.5 text-body-sm text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100"
                data-testid="handout-open-overdue"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  <div className="min-w-0 flex-1 leading-snug">
                    <p className="font-medium">{t('wmsHandout.open.overdueWarn')}</p>
                    <p className="text-body-xs opacity-80">
                      {t('wmsHandout.open.overdueHold', {
                        when: formatAppDateShort(existingOpen.openedAt),
                        held: detailQ.data?.totals.held ?? existingOpen.totals.held,
                        packed: detailQ.data?.totals.prepacked ?? existingOpen.totals.prepacked,
                      })}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" onClick={() => void startCloseFirst()}>
                    {t('wmsHandout.open.closeFirst')}
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setAllowAnyway(true)}>
                    {t('wmsHandout.open.addAnyway')}
                  </Button>
                </div>
              </div>
            ) : null}

            {existingOpen && !overdue ? (
              <p className="text-body-sm text-muted-foreground">
                {t('wmsHandout.open.existing', { name: existingOpen.worker.name })}{' '}
                {onSeeHandout ? (
                  <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => onSeeHandout(existingOpen.id)}>
                    {t('wmsHandout.open.existingSee')}
                  </button>
                ) : null}
              </p>
            ) : null}

            <section className="overflow-hidden rounded-xl border border-surface-border">
              <div className="flex items-center justify-between gap-2 border-b border-surface-border bg-surface-2 px-3 py-2">
                <h3 className="text-body-md font-semibold">{t('wmsHandout.assemble.title')}</h3>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  data-testid="handout-fill-orders"
                  onClick={() => setQty(fillFromWaiting(models, waiting))}
                >
                  {t('wmsHandout.open.fillOrders', { n: waitingOrders })}
                </Button>
              </div>
              {!models.length ? (
                <p className="px-3 py-4 text-body-sm text-muted-foreground">{t('wmsHandout.open.modelsEmpty')}</p>
              ) : (
                <table className="w-full text-body-sm">
                  <thead>
                    <tr className="text-body-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2 text-start font-semibold">{t('wmsHandout.open.col.model')}</th>
                      <th className="px-3 py-2 text-start font-semibold">{t('wmsHandout.open.col.composition')}</th>
                      <th className="px-3 py-2 text-start font-semibold">{t('wmsHandout.open.col.waiting')}</th>
                      <th className="px-3 py-2 text-end font-semibold">{t('wmsHandout.open.qty')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {singles.length ? (
                      <tr>
                        <td colSpan={4} className="bg-surface-2/60 px-3 py-1.5 text-body-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {t('wmsHandout.open.group.singles')}
                        </td>
                      </tr>
                    ) : null}
                    {singles.map((m) => (
                      <ParcelRow
                        key={m.templateId}
                        model={m}
                        qty={qty[m.templateId] ?? 0}
                        waiting={waiting.get(m.templateId)}
                        onQty={(n) => setQty((prev) => ({ ...prev, [m.templateId]: n }))}
                      />
                    ))}
                    {kits.length ? (
                      <tr>
                        <td colSpan={4} className="bg-surface-2/60 px-3 py-1.5 text-body-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {t('wmsHandout.open.group.kits')}
                        </td>
                      </tr>
                    ) : null}
                    {kits.map((m) => (
                      <ParcelRow
                        key={m.templateId}
                        model={m}
                        qty={qty[m.templateId] ?? 0}
                        waiting={waiting.get(m.templateId)}
                        onQty={(n) => setQty((prev) => ({ ...prev, [m.templateId]: n }))}
                      />
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            {unconfigured.length ? (
              <p className="text-body-sm text-amber-800 dark:text-amber-200">
                {unconfigured.map((f) => f.name).join(', ')}{' '}
                <Link to="/app/products?tab=packs&kits=todo" className="font-medium underline-offset-2 hover:underline">
                  {t('wmsHandout.open.configureKit')}
                </Link>
              </p>
            ) : null}

            <section className="overflow-hidden rounded-xl border border-surface-border">
              <div className="flex items-center justify-between gap-2 border-b border-surface-border bg-surface-2 px-3 py-2">
                <h3 className="text-body-md font-semibold">{t('wmsHandout.open.handoverTitle')}</h3>
                {handover.length ? (
                  <Badge variant={stockShort ? 'critical' : 'success'}>
                    {stockShort ? t('wmsHandout.open.stockInsufficient') : t('wmsHandout.open.stockOkPill')}
                  </Badge>
                ) : null}
              </div>
              {!handover.length ? (
                <p className="px-3 py-4 text-body-sm text-muted-foreground">{t('wmsHandout.open.handoverEmpty')}</p>
              ) : (
                <table className="w-full text-body-sm">
                  <thead>
                    <tr className="text-body-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2 text-start font-semibold">{t('wmsHandout.col.product')}</th>
                      <th className="px-3 py-2 text-start font-semibold">{t('wmsHandout.open.col.forParcels')}</th>
                      <th className="px-3 py-2 text-start font-semibold">{t('wmsHandout.open.col.extra')}</th>
                      <th className="px-3 py-2 text-start font-semibold">{t('wmsHandout.open.col.total')}</th>
                      <th className="px-3 py-2 text-end font-semibold">{t('wmsHandout.open.col.stock')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {handover.map((row) => (
                      <tr key={row.variantId} className="border-t border-surface-border">
                        <td className="px-3 py-2 font-medium">{row.title}</td>
                        <td className="px-3 py-2 tabular-nums">{sumExpr(row.parts)}</td>
                        <td className="px-3 py-2">
                          <Stepper
                            label={t('wmsHandout.open.col.extra')}
                            value={extra[row.variantId] ?? 0}
                            onChange={(n) => setExtra((prev) => ({ ...prev, [row.variantId]: n }))}
                          />
                        </td>
                        <td className="px-3 py-2 font-semibold tabular-nums">{t('wmsHandout.open.unitsN', { n: row.total })}</td>
                        <td
                          className={cn(
                            'px-3 py-2 text-end tabular-nums',
                            !sourcesReady
                              ? 'text-muted-foreground'
                              : row.missing > 0
                                ? 'font-medium text-red-700 dark:text-red-300'
                                : 'font-medium text-emerald-700 dark:text-emerald-300',
                          )}
                        >
                          {!sourcesReady ? (
                            <SkeletonBar width={48} className="ms-auto" />
                          ) : row.missing > 0 ? (
                            t('wmsHandout.open.missing', { n: row.missing, title: row.title })
                          ) : (
                            t('wmsHandout.open.unitsN', { n: row.available })
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            {error ? (
              <p role="alert" className="text-body-sm text-destructive">
                {error}{' '}
                {kitConfigureLink ? (
                  <Link to="/app/products?tab=packs&kits=todo" className="font-medium underline-offset-2 hover:underline">
                    {t('wmsHandout.open.configureKit')}
                  </Link>
                ) : null}
              </p>
            ) : null}
          </>
        )}
      </ModalBody>

      <ModalFooter
        hint={t('wmsHandout.open.footer', { parcels, units })}
        cancelLabel={t('common.cancel')}
        onCancel={requestClose}
        confirmLabel={confirmLabel}
        confirmDisabled={
          busy ||
          overdueBlocks ||
          stockShort ||
          !sourcesReady ||
          (!parcels && !handover.length) ||
          missingLocations ||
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

  async function startCloseFirst() {
    if (!token || !existingOpen) return
    const h = detailQ.data ?? (await fetchHandout(token, existingOpen.id))
    setFinishHandout(h)
  }
}

function ParcelRow({
  model,
  qty,
  waiting,
  onQty,
}: {
  model: ParcelModel
  qty: number
  waiting?: { orders: number; bags: number }
  onQty: (n: number) => void
}) {
  const { t } = useI18n()
  const muted = qty <= 0
  const orders = waiting?.orders ?? 0
  return (
    <tr className={cn('border-t border-surface-border', muted && 'opacity-50')} data-testid={`handout-model-${model.templateId}`}>
      <td className="px-3 py-2">
        <div className="font-semibold">
          {model.name}
          {model.packQty != null && model.packQty > 1 ? (
            <span className="ms-1.5 rounded-md bg-indigo-50 px-1.5 py-0.5 text-body-xs font-semibold text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-200">
              {t('wmsHandout.open.offerTag', { n: model.packQty })}
            </span>
          ) : null}
        </div>
      </td>
      <td className="px-3 py-2 text-muted-foreground">{model.composition}</td>
      <td className="px-3 py-2">
        {orders > 0 ? (
          <Link
            to={`/app/wms/colis-prets?toPack=${encodeURIComponent(model.templateId)}`}
            className="text-body-sm font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300"
          >
            {orders === 1 ? t('wmsHandout.open.ordersCovered.one', { n: orders }) : t('wmsHandout.open.ordersCovered', { n: orders })}
          </Link>
        ) : (
          <span className="text-muted-foreground">{t('wmsHandout.open.waitingNone')}</span>
        )}
      </td>
      <td className="px-3 py-2 text-end">
        <Stepper label={model.name} value={qty} onChange={onQty} />
      </td>
    </tr>
  )
}

function OpenSkeleton() {
  return (
    <div className={cn(skeletonRootClass, 'grid gap-4')} aria-busy="true" data-testid="handout-open-skeleton">
      <div className="flex gap-3">
        <div className="grid min-w-0 flex-1 gap-2">
          <SkeletonBar width={96} />
          <SkeletonBar width="100%" className="!h-9" />
        </div>
        <div className="grid w-[220px] gap-2">
          <SkeletonBar width={72} />
          <SkeletonBar width="100%" className="!h-9" />
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-surface-border">
        <div className="flex items-center justify-between border-b border-surface-border px-3 py-2">
          <SkeletonBar width={120} />
          <SkeletonBar width={180} className="!h-8" />
        </div>
        <div className="grid gap-2 p-3">
          <SkeletonBar width="100%" />
          <SkeletonBar width="92%" />
          <SkeletonBar width="88%" />
          <SkeletonBar width="84%" />
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-surface-border">
        <div className="border-b border-surface-border px-3 py-2">
          <SkeletonBar width={160} />
        </div>
        <div className="grid gap-2 p-3">
          <SkeletonBar width="100%" />
          <SkeletonBar width="90%" />
        </div>
      </div>
    </div>
  )
}
