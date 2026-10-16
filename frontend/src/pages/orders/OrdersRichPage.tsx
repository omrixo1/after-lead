import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  MessageCircle,
  MoreHorizontal,
  Phone,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import {
  CellAmount,
  CellDate,
  CellStatus,
  DataTable,
  DataTableCell,
  DataTableRow,
  dt,
  dtFont,
  type DataColumn,
  type StatusTone,
} from '@/components/data-table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  API_TO_UI_STATUS,
  UI_TO_API_STATUS,
  createManualOrder,
  deleteOrder,
  fetchOrderCounts,
  fetchOrderDetail,
  fetchOrderSources,
  fetchOrders,
  moneyLabel,
  openOrdersStream,
  patchOrderCarrier,
  patchOrderStatus,
  type OrderDetail,
  type OrderListItem,
  type OrderStatusApi,
  type OrdersCountsResponse,
} from '@/lib/orders-api'
import {
  cancelShipment,
  createManifest,
  downloadLabelsPdf,
  downloadPickingListPdf,
  openPdfBlob,
  syncShipments,
} from '@/lib/shipping-api'
import { fetchConfirmationSettings } from '@/lib/confirmation-api'
import {
  changeOrderWarehouse,
  fetchOrderWarehouseOptions,
  previewOrderStock,
  type OrderWarehouseOption,
  type StockPreviewResult,
} from '@/lib/inventory-api'
import { cn } from '@/lib/utils'

type Status =
  | 'pending'
  | 'confirmed'
  | 'stock'
  | 'packing'
  | 'ready'
  | 'rescheduled'
  | 'shipped'
  | 'delivering'
  | 'deliveryFailed'
  | 'delivered'
  | 'returnPending'
  | 'cancelled'
  | 'returnReceived'
  | 'paid'
  | 'unreachable'

type Stage = Status | 'all' | 'returns'
type Scope = 'all' | 'phone' | 'ref'
type DatePreset = 'all' | 'today' | '7d' | '30d'

type ProductLine = {
  name: string
  variant?: string
  qty: number
  price: string
  imageUrl?: string
  variantId?: string
}

type Attempt = {
  at: string
  agent: string
  result: string
  callbackAt?: string | null
}

type OrderRow = {
  id: string
  internalId: string
  customer: string
  phone: string
  email: string
  city: string
  address: string
  status: Status
  total: string
  fee: string
  date: string
  agoUnit: 'minutes' | 'hours' | 'days'
  agoCount: number
  sort: number
  carrier: string
  brand: string
  source: string
  products: ProductLine[]
  attempts: Attempt[]
  notes: string
  createdBy: string
  /** Présent si la boutique a modifié la commande après confirmation After Lead. */
  externalChangedAt?: string | null
  warehouseName?: string | null
  externalChangeSummary?: Record<string, unknown> | null
  /** Attente stock : confirmée (appel) vs non appelée. */
  confirmedAt?: string | null
  trackingNumber?: string | null
  carrierStatusRaw?: string | null
  deliveryAttempts?: number
  shipmentSyncedAt?: string | null
  labelPrintedAt?: string | null
  printCount?: number
}

const LS_PAGE = 'orders.pageSize'
const LS_COLS = 'orders.visibleCols'
const PAGE_SIZES = [25, 50, 100] as const
const STORE_COUNT = 1
const HIGHLIGHT_MS = 4000
const REFRESH_MS = 45_000
const Q_DEBOUNCE_MS = 300

const STATUSES: Status[] = [
  'pending', 'confirmed', 'stock', 'packing', 'ready', 'rescheduled', 'shipped',
  'delivering', 'deliveryFailed', 'delivered', 'paid', 'cancelled', 'returnPending',
  'returnReceived', 'unreachable',
]

const STEPS_BASE: Array<{ id: Stage; key: MessageKey }> = [
  { id: 'all', key: 'orders.all' },
  { id: 'pending', key: 'orders.pending' },
  { id: 'rescheduled', key: 'orders.rescheduled' },
  { id: 'confirmed', key: 'orders.confirmed' },
  { id: 'stock', key: 'orders.stockShort' },
  { id: 'packing', key: 'orders.packing' },
  { id: 'ready', key: 'orders.ready' },
  { id: 'shipped', key: 'orders.shipped' },
  { id: 'delivering', key: 'orders.inDeliveryNow' },
  { id: 'deliveryFailed', key: 'orders.deliveryFailed' },
  { id: 'delivered', key: 'orders.delivered' },
  { id: 'paid', key: 'orders.paidTab' },
  { id: 'returns', key: 'orders.returns' },
  { id: 'cancelled', key: 'orders.cancelled' },
]

const STATUS_KEY: Record<Status, MessageKey> = {
  pending: 'orders.pending',
  confirmed: 'orders.confirmedSingular',
  stock: 'orders.stockShort',
  packing: 'orders.packingSingular',
  ready: 'orders.ready',
  rescheduled: 'orders.rescheduledSingular',
  shipped: 'orders.shippedSingular',
  delivering: 'orders.inDeliveryNow',
  deliveryFailed: 'orders.deliveryFailedSingular',
  delivered: 'orders.deliveredSingular',
  returnPending: 'orders.returnPending',
  cancelled: 'orders.cancelledSingular',
  returnReceived: 'orders.returnReceived',
  paid: 'orders.paidSingular',
  unreachable: 'orders.unreachableSingular',
}

const STATUS_TONE: Record<Status, StatusTone> = {
  pending: 'amber',
  confirmed: 'blue',
  stock: 'violet',
  packing: 'indigo',
  ready: 'indigo',
  rescheduled: 'orange',
  shipped: 'sky',
  delivering: 'cyan',
  deliveryFailed: 'red',
  delivered: 'green',
  returnPending: 'rose',
  cancelled: 'red',
  returnReceived: 'stone',
  paid: 'emerald',
  unreachable: 'stone',
}

const STAGE_SET = new Set<string>([
  ...STEPS_BASE.map((s) => s.id),
  'unreachable',
])

type ToggleColId =
  | 'client'
  | 'ref'
  | 'phone'
  | 'gov'
  | 'total'
  | 'products'
  | 'productNames'
  | 'status'
  | 'carrier'
  | 'brand'
  | 'created'
  | 'source'
  | 'createdBy'
  | 'updatedAt'
  | 'confirmedBy'
  | 'country'
  | 'paid'
  | 'paidAt'
  | 'discount'
  | 'transportCode'
  | 'comment'
  | 'email'
  | 'vat'
  | 'deliverAt'

const TOGGLE_COLS: Array<{
  id: ToggleColId
  key: MessageKey
  width: string
  align?: 'end'
  sticky?: boolean
  defaultOn: boolean
}> = [
  { id: 'client', key: 'orders.col.client', width: '22%', sticky: true, defaultOn: true },
  { id: 'ref', key: 'orders.col.ref', width: '80px', defaultOn: false },
  { id: 'phone', key: 'orders.col.phone', width: '140px', defaultOn: true },
  { id: 'gov', key: 'orders.col.governorate', width: '14%', defaultOn: true },
  { id: 'total', key: 'orders.col.total', width: '110px', align: 'end', defaultOn: true },
  { id: 'products', key: 'orders.col.products', width: '18%', defaultOn: true },
  { id: 'productNames', key: 'orders.col.productNames', width: '140px', defaultOn: false },
  { id: 'status', key: 'orders.col.status', width: '150px', defaultOn: true },
  { id: 'carrier', key: 'orders.col.carrier', width: '110px', defaultOn: false },
  { id: 'brand', key: 'orders.col.brand', width: '110px', defaultOn: false },
  { id: 'created', key: 'orders.col.createdAt', width: '90px', defaultOn: true },
  { id: 'source', key: 'orders.col.source', width: '100px', defaultOn: false },
  { id: 'createdBy', key: 'orders.col.createdBy', width: '110px', defaultOn: false },
  { id: 'updatedAt', key: 'orders.col.updatedAt', width: '90px', defaultOn: false },
  { id: 'confirmedBy', key: 'orders.col.confirmedBy', width: '110px', defaultOn: false },
  { id: 'country', key: 'orders.col.country', width: '90px', defaultOn: false },
  { id: 'paid', key: 'orders.col.paid', width: '70px', defaultOn: false },
  { id: 'paidAt', key: 'orders.col.paidAt', width: '90px', defaultOn: false },
  { id: 'discount', key: 'orders.col.discount', width: '90px', align: 'end', defaultOn: false },
  { id: 'transportCode', key: 'orders.col.transportCode', width: '110px', defaultOn: false },
  { id: 'comment', key: 'orders.col.comment', width: '140px', defaultOn: false },
  { id: 'email', key: 'orders.col.email', width: '160px', defaultOn: false },
  { id: 'vat', key: 'orders.col.vat', width: '90px', defaultOn: false },
  { id: 'deliverAt', key: 'orders.col.deliverAt', width: '90px', defaultOn: false },
]

const DEFAULT_VISIBLE = new Set(TOGGLE_COLS.filter((c) => c.defaultOn).map((c) => c.id))

function readLs<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function phoneDigits(phone: string) {
  return phone.replace(/\D/g, '')
}

function splitMoney(value: string) {
  const parts = value.split(' ')
  const currency = parts.length > 1 ? parts.pop() : undefined
  const amount = parts.join(' ')
  return { amount, currency, zero: amount === '0' || amount.startsWith('0.000') || amount.startsWith('0,000') }
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase()
}

function shortDate(date: string, locale: string) {
  const parsed = new Date(date)
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString(locale === 'ar' ? 'ar' : locale === 'en' ? 'en-GB' : 'fr-FR', {
      day: 'numeric',
      month: 'short',
    })
  }
  const [day, month, year] = date.split(/[/\s]/).map(Number)
  if (!day || !month || !year) return date
  return new Date(year, month - 1, day).toLocaleDateString(locale === 'ar' ? 'ar' : locale === 'en' ? 'en-GB' : 'fr-FR', {
    day: 'numeric',
    month: 'short',
  })
}

function paginationPages(current: number, total: number): Array<number | '…'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i)
  const marks = new Set([0, total - 1, current, current - 1, current + 1].filter((i) => i >= 0 && i < total))
  const sorted = [...marks].sort((a, b) => a - b)
  const out: Array<number | '…'> = []
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i]! - sorted[i - 1]! > 1) out.push('…')
    out.push(sorted[i]!)
  }
  return out
}

function agoFrom(iso: string): Pick<OrderRow, 'agoUnit' | 'agoCount'> {
  const ms = Math.max(0, Date.now() - new Date(iso).getTime())
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 60) return { agoUnit: 'minutes', agoCount: minutes }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return { agoUnit: 'hours', agoCount: hours }
  return { agoUnit: 'days', agoCount: Math.floor(hours / 24) }
}

function formatListDate(iso: string) {
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function displayOrderId(item: OrderListItem) {
  /** Sans préfixe # — l’UI ajoute `#` à l’affichage. */
  const raw = item.externalNumber?.replace(/^#+/, '').trim()
  return raw || item.id
}

function mapListItem(item: OrderListItem): OrderRow {
  const ago = agoFrom(item.createdAt)
  const products: ProductLine[] = []
  if (item.linesSummary.count > 0 || item.linesSummary.title) {
    products.push({
      name: item.linesSummary.title || '—',
      qty: item.linesSummary.qty || 1,
      price: '',
      imageUrl: item.linesSummary.imageUrl ?? undefined,
      variantId: item.linesSummary.variantId ?? undefined,
    })
    for (let i = 1; i < item.linesSummary.count; i++) {
      products.push({ name: '…', qty: 1, price: '' })
    }
  }
  return {
    id: displayOrderId(item),
    internalId: item.id,
    customer: item.customerName || '—',
    phone: item.phone || '',
    email: '',
    city: item.governorate || item.city || '—',
    address: item.address || '',
    status: (API_TO_UI_STATUS[item.status] as Status) || 'pending',
    total: moneyLabel(item.total, item.currency),
    fee: moneyLabel(item.shippingFee, item.currency),
    date: formatListDate(item.createdAt),
    ...ago,
    sort: new Date(item.createdAt).getTime(),
    carrier: item.carrier?.trim() || '—',
    brand: item.connection?.name ?? '—',
    source: item.connection?.name || item.source || '—',
    products,
    attempts: [],
    notes: '',
    createdBy: '—',
    externalChangedAt: item.externalChangedAt,
    warehouseName: item.warehouse?.name ?? null,
    confirmedAt: item.confirmedAt ?? null,
    trackingNumber: item.trackingNumber ?? null,
    carrierStatusRaw: item.carrierStatusRaw ?? null,
    deliveryAttempts: item.deliveryAttempts ?? 0,
    shipmentSyncedAt: item.shipmentSyncedAt ?? null,
    labelPrintedAt: item.labelPrintedAt ?? null,
    printCount: item.printCount ?? 0,
  }
}

function createdFromForPreset(preset: DatePreset): string | undefined {
  if (preset === 'all') return undefined
  const now = new Date()
  if (preset === 'today') {
    now.setHours(0, 0, 0, 0)
    return now.toISOString()
  }
  const days = preset === '7d' ? 7 : 30
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
}

function parseStage(raw: string | null): Stage {
  if (raw && STAGE_SET.has(raw)) return raw as Stage
  return 'all'
}

function parseDatePreset(raw: string | null): DatePreset {
  if (raw === 'today' || raw === '7d' || raw === '30d') return raw
  return 'all'
}

function parsePageSize(raw: string | null, fallback: (typeof PAGE_SIZES)[number]): (typeof PAGE_SIZES)[number] {
  const n = Number(raw)
  if ((PAGE_SIZES as readonly number[]).includes(n)) return n as (typeof PAGE_SIZES)[number]
  return fallback
}

function emptyCounts(): Record<Stage, number> {
  return {
    all: 0,
    pending: 0,
    confirmed: 0,
    stock: 0,
    packing: 0,
    ready: 0,
    rescheduled: 0,
    shipped: 0,
    delivering: 0,
    deliveryFailed: 0,
    delivered: 0,
    returnPending: 0,
    cancelled: 0,
    returnReceived: 0,
    paid: 0,
    returns: 0,
    unreachable: 0,
  }
}

function mapCounts(res: OrdersCountsResponse): Record<Stage, number> {
  const counts = emptyCounts()
  counts.all = res.all
  counts.returns = res.returns
  for (const [api, n] of Object.entries(res.byStatus) as Array<[OrderStatusApi, number]>) {
    const ui = API_TO_UI_STATUS[api] as Status | undefined
    if (ui) counts[ui] = n
  }
  return counts
}

function stageToApiStatus(stage: Stage): string | undefined {
  if (stage === 'all') return undefined
  if (stage === 'returns') return 'returns'
  return UI_TO_API_STATUS[stage]
}

export function OrdersRichPage() {
  const { t, locale } = useI18n()
  const { token, user } = useAuth()
  const manageApps = canManageApps(user)
  const [searchParams, setSearchParams] = useSearchParams()

  const savedPageSize = (() => {
    const saved = readLs<number>(LS_PAGE, 25)
    return (PAGE_SIZES as readonly number[]).includes(saved) ? (saved as (typeof PAGE_SIZES)[number]) : 25
  })()

  const stage = parseStage(searchParams.get('status') ?? searchParams.get('stage'))
  const stockKindRaw = searchParams.get('stockKind')
  const stockKind =
    stockKindRaw === 'confirmed' || stockKindRaw === 'uncalled' ? stockKindRaw : 'all'
  const query = searchParams.get('q') ?? ''
  const pageIndex = Math.max(0, (Number(searchParams.get('page')) || 1) - 1)
  const pageSize = parsePageSize(searchParams.get('pageSize'), savedPageSize)
  const connectionId = searchParams.get('connectionId') ?? searchParams.get('source') ?? 'all'
  const city = searchParams.get('governorate') ?? 'all'
  const newestFirst = (searchParams.get('sortDir') ?? 'desc') !== 'asc'
  const datePreset = parseDatePreset(searchParams.get('datePreset'))
  const [showUnreachableTab, setShowUnreachableTab] = useState(false)

  const [orders, setOrders] = useState<OrderRow[]>([])
  const [total, setTotal] = useState(0)
  const [pageCount, setPageCount] = useState(1)
  const [stageCounts, setStageCounts] = useState<Record<Stage, number>>(emptyCounts)
  const [connections, setConnections] = useState<Array<{ id: string; name: string; provider: string }>>([])
  const [governorates, setGovernorates] = useState<string[]>([])
  const [scope, setScope] = useState<Scope>('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [visibleCols, setVisibleCols] = useState<Set<ToggleColId>>(() => {
    const saved = readLs<ToggleColId[] | null>(LS_COLS, null)
    if (!saved?.length) return new Set(DEFAULT_VISIBLE)
    const valid = saved.filter((id) => TOGGLE_COLS.some((c) => c.id === id))
    if (!valid.includes('client')) return new Set([...DEFAULT_VISIBLE, ...valid])
    return valid.length > 0 ? new Set(valid) : new Set(DEFAULT_VISIBLE)
  })
  const [openId, setOpenId] = useState<string | null>(() => searchParams.get('order'))
  const [detail, setDetail] = useState<OrderDetail | null>(null)
  const [whOptions, setWhOptions] = useState<OrderWarehouseOption[]>([])
  const [whBusy, setWhBusy] = useState(false)
  const [whError, setWhError] = useState<string | null>(null)
  const [stockPreview, setStockPreview] = useState<StockPreviewResult | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [reloading, setReloading] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null)
  const [updatedAgo, setUpdatedAgo] = useState(0)
  const [autoAdvance, setAutoAdvance] = useState(true)
  const [drawerNotes, setDrawerNotes] = useState('')
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set())
  const [createOpen, setCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [bulkNotice, setBulkNotice] = useState<string | null>(null)
  const [shipBusy, setShipBusy] = useState(false)
  const [readyChip, setReadyChip] = useState<'all' | 'unsynced' | 'synced' | 'printed'>('all')
  const [returnDialog, setReturnDialog] = useState<null | {
    mode: 'single' | 'bulk'
    orders: Array<{
      internalId: string
      label: string
      lines: Array<{ lineIndex: number; title: string; qty: number; variantId?: string }>
    }>
  }>(null)
  const [returnModes, setReturnModes] = useState<Record<string, 'RETURN_IN' | 'DAMAGED'>>({})
  const [returnSaving, setReturnSaving] = useState(false)
  const [createForm, setCreateForm] = useState({
    name: '',
    phone: '',
    city: '',
    total: '',
    productTitle: '',
    variantId: '' as string,
    variantLabel: '' as string,
    available: null as number | null,
  })
  const [variantPicks, setVariantPicks] = useState<
    Array<{ id: string; sku: string | null; title: string; product: { title: string; imageUrl?: string | null } }>
  >([])
  const [qDraft, setQDraft] = useState(query)
  const searchRef = useRef<HTMLInputElement>(null)
  const tabScroll = useRef<HTMLDivElement>(null)
  const [tabEdges, setTabEdges] = useState({ start: false, end: true })
  const lastChecked = useRef<string | null>(null)
  const updatedAt = useRef(Date.now())
  const knownIds = useRef<Set<string>>(new Set())
  const highlightTimers = useRef<Map<string, number>>(new Map())
  function patchParams(patch: Record<string, string | null | undefined>, resetPage = false) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === '' || value === 'all') next.delete(key)
        else next.set(key, value)
      }
      if (resetPage) {
        next.delete('page')
      }
      // Normalise aliases
      if (next.has('stage')) {
        const s = next.get('stage')
        next.delete('stage')
        if (s && s !== 'all') next.set('status', s)
      }
      if (next.get('source') && !next.get('connectionId')) {
        next.set('connectionId', next.get('source')!)
      }
      next.delete('source')
      if (next.get('status') === 'all') next.delete('status')
      if (next.get('sortDir') === 'desc') next.delete('sortDir')
      if (next.get('page') === '1') next.delete('page')
      if (next.get('pageSize') === '25') next.delete('pageSize')
      if (next.get('datePreset') === 'all') next.delete('datePreset')
      return next
    }, { replace: true })
  }

  useEffect(() => {
    setQDraft(query)
  }, [query])

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (qDraft === query) return
      patchParams({ q: qDraft.trim() || null }, true)
    }, Q_DEBOUNCE_MS)
    return () => window.clearTimeout(handle)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce draft only
  }, [qDraft])

  useEffect(() => {
    localStorage.setItem(LS_PAGE, JSON.stringify(pageSize))
  }, [pageSize])

  useEffect(() => {
    localStorage.setItem(LS_COLS, JSON.stringify([...visibleCols]))
  }, [visibleCols])

  useEffect(() => {
    const id = window.setInterval(() => {
      setUpdatedAgo(Math.max(0, Math.floor((Date.now() - updatedAt.current) / 1000)))
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  function measureTabs() {
    const el = tabScroll.current
    if (!el) return
    setTabEdges({
      start: el.scrollLeft > 2,
      end: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
    })
  }

  useEffect(() => {
    measureTabs()
    window.addEventListener('resize', measureTabs)
    return () => window.removeEventListener('resize', measureTabs)
  }, [])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    Promise.all([fetchOrderSources(token), fetchConfirmationSettings(token)])
      .then(([res, settings]) => {
        if (cancelled) return
        setConnections(res.connections.map((c) => ({ id: c.id, name: c.name, provider: c.provider })))
        setGovernorates(res.governorates)
        setShowUnreachableTab(settings.maxAttemptsAction === 'unreachable')
      })
      .catch(() => {
        /* sources optionnelles */
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const STEPS = useMemo(() => {
    const steps = [...STEPS_BASE]
    if (showUnreachableTab) {
      steps.push({ id: 'unreachable', key: 'orders.unreachable' })
    }
    return steps
  }, [showUnreachableTab])

  const loadOrders = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!token) return
      if (!opts?.silent) setReloading(true)
      try {
        const statusParam = stageToApiStatus(stage)
        const filterParams = {
          connectionId: connectionId !== 'all' ? connectionId : undefined,
          governorate: city !== 'all' ? city : undefined,
          q: query.trim() || undefined,
          createdFrom: createdFromForPreset(datePreset),
        }
        const [listRes, countsRes] = await Promise.all([
          fetchOrders(token, {
            ...filterParams,
            status: statusParam,
            stockKind: stage === 'stock' && stockKind !== 'all' ? stockKind : undefined,
            page: pageIndex + 1,
            pageSize,
            sort: 'createdAt',
            sortDir: newestFirst ? 'desc' : 'asc',
          }),
          fetchOrderCounts(token, filterParams),
        ])
        const mapped = listRes.items.map(mapListItem)
        const nextIds = new Set(mapped.map((o) => o.internalId))
        if (knownIds.current.size > 0) {
          const fresh: string[] = []
          for (const id of nextIds) {
            if (!knownIds.current.has(id)) fresh.push(id)
          }
          if (fresh.length > 0) {
            setHighlightedIds((prev) => {
              const n = new Set(prev)
              for (const id of fresh) n.add(id)
              return n
            })
            for (const id of fresh) {
              const prevTimer = highlightTimers.current.get(id)
              if (prevTimer) window.clearTimeout(prevTimer)
              const timer = window.setTimeout(() => {
                setHighlightedIds((prev) => {
                  const n = new Set(prev)
                  n.delete(id)
                  return n
                })
                highlightTimers.current.delete(id)
              }, HIGHLIGHT_MS)
              highlightTimers.current.set(id, timer)
            }
          }
        }
        knownIds.current = nextIds
        setOrders(mapped)
        setTotal(listRes.total)
        setPageCount(listRes.pageCount)
        setStageCounts(mapCounts(countsRes))
        updatedAt.current = Date.now()
        setUpdatedAgo(0)
        if (listRes.pageCount > 0 && pageIndex >= listRes.pageCount) {
          patchParams({ page: String(listRes.pageCount) })
        }
      } catch {
        /* keep previous rows */
      } finally {
        if (!opts?.silent) setReloading(false)
      }
    },
    [token, stage, stockKind, connectionId, city, query, datePreset, pageIndex, pageSize, newestFirst],
  )

  useEffect(() => {
    void loadOrders()
  }, [loadOrders])

  // SSE live + poll 45s en secours uniquement
  useEffect(() => {
    if (!token) return
    const ac = new AbortController()
    let pollId: number | null = null
    let reconnectTimer: number | null = null
    let stopped = false

    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      void loadOrders({ silent: true })
    }
    const startPoll = () => {
      if (pollId != null) return
      pollId = window.setInterval(tick, REFRESH_MS)
    }
    const stopPoll = () => {
      if (pollId != null) {
        window.clearInterval(pollId)
        pollId = null
      }
    }

    const connectSse = () => {
      if (stopped || ac.signal.aborted) return
      void openOrdersStream(
        token,
        {
          onChange: () => {
            void loadOrders({ silent: true })
          },
          onError: () => {
            startPoll()
            if (!stopped) reconnectTimer = window.setTimeout(connectSse, 4_000)
          },
        },
        ac.signal,
      )
        .then(() => {
          if (!stopped) {
            startPoll()
            reconnectTimer = window.setTimeout(connectSse, 2_000)
          }
        })
        .catch(() => {
          startPoll()
          if (!stopped) reconnectTimer = window.setTimeout(connectSse, 4_000)
        })
    }

    connectSse()
    // Fallback léger même si SSE OK (filet de sécurité)
    startPoll()

    const onVis = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      stopped = true
      ac.abort()
      stopPoll()
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [token, loadOrders])

  useEffect(() => {
    const fromUrl = searchParams.get('order')
    if (fromUrl && fromUrl !== openId) setOpenId(fromUrl)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  useEffect(() => {
    if (!token || !openId) {
      setDetail(null)
      setStockPreview(null)
      setWhOptions([])
      setWhError(null)
      return
    }
    let cancelled = false
    setDetailLoading(true)
    fetchOrderDetail(token, openId)
      .then((res) => {
        if (cancelled) return
        setDetail(res)
        if (
          manageApps &&
          (res.status === 'CONFIRMED' || res.status === 'READY_TO_SHIP')
        ) {
          void fetchOrderWarehouseOptions(token, res.id)
            .then((r) => {
              if (!cancelled) setWhOptions(r.options)
            })
            .catch(() => {
              if (!cancelled) setWhOptions([])
            })
        } else if (!cancelled) {
          setWhOptions([])
        }
        void previewOrderStock(
          token,
          res.lines.map((line) => ({
            title: line.title,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            variantId: line.variantId,
            mappingStatus: line.mappingStatus,
          })),
        )
          .then((preview) => {
            if (!cancelled) setStockPreview(preview)
          })
          .catch(() => {
            if (!cancelled) setStockPreview(null)
          })
        setDrawerNotes(res.shippingNotes ?? '')
        setOrders((current) =>
          current.map((item) => {
            if (item.internalId !== res.id) return item
            return {
              ...item,
              email: res.customerEmail ?? '',
              notes: res.shippingNotes ?? '',
              products: res.lines.map((line) => ({
                name: line.title,
                variant:
                  line.variantTitle &&
                  !/^default(\s*title)?$/i.test(line.variantTitle.trim())
                    ? line.variantTitle
                    : undefined,
                qty: line.quantity,
                price: moneyLabel(line.unitPrice, res.currency).replace(` ${res.currency}`, ''),
                imageUrl: line.imageUrl ?? undefined,
                variantId: line.variantId ?? undefined,
              })),
              attempts: (res.confirmationAttempts?.length
                ? res.confirmationAttempts.map((a) => ({
                    at: formatListDate(a.createdAt),
                    agent: a.agentName,
                    result: a.reason
                      ? `${a.outcome}${a.reason ? ` (${a.reason})` : ''}`
                      : a.outcome,
                    callbackAt: a.callbackAt,
                  }))
                : res.statusHistory.map((h) => {
                    const ui = API_TO_UI_STATUS[h.toStatus] as Status | undefined
                    return {
                      at: formatListDate(h.createdAt),
                      agent: h.actorUserId ? h.actorUserId.slice(0, 8) : '—',
                      result: ui ? t(STATUS_KEY[ui]) : h.toStatus,
                    }
                  })),
              externalChangeSummary:
                res.externalChangeSummary && typeof res.externalChangeSummary === 'object'
                  ? (res.externalChangeSummary as Record<string, unknown>)
                  : null,
            }
          }),
        )
      })
      .catch(() => {
        if (!cancelled) setDetail(null)
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, openId])

  const pageRows = useMemo(() => {
    if (stage !== 'ready' || readyChip === 'all') return orders
    return orders.filter((o) => {
      if (readyChip === 'unsynced') return !o.shipmentSyncedAt
      if (readyChip === 'synced') return Boolean(o.shipmentSyncedAt) && !o.labelPrintedAt
      if (readyChip === 'printed') return Boolean(o.labelPrintedAt)
      return true
    })
  }, [orders, stage, readyChip])
  const page = Math.min(pageIndex, Math.max(0, pageCount - 1))
  const rangeFrom = total === 0 ? 0 : page * pageSize + 1
  const rangeTo = page * pageSize + pageRows.length
  const visibleIds = pageRows.map((o) => o.internalId)
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id))
  const openOrder = openId ? orders.find((o) => o.internalId === openId) ?? null : null

  const allowedUiStatuses: Status[] = detail?.allowedNextStatuses?.length
    ? [
        openOrder?.status,
        ...detail.allowedNextStatuses.map((s) => API_TO_UI_STATUS[s] as Status),
      ].filter((s): s is Status => Boolean(s))
    : STATUSES
  const uniqueAllowed = [...new Set(allowedUiStatuses)]
  const statusOptions = (openOrder ? uniqueAllowed : STATUSES).map((status) => ({
    value: status,
    label: t(STATUS_KEY[status]),
  }))
  const listStatusOptions = STATUSES.map((status) => ({ value: status, label: t(STATUS_KEY[status]) }))

  const hasActiveFilters =
    stage !== 'all' ||
    Boolean(query.trim()) ||
    city !== 'all' ||
    connectionId !== 'all' ||
    datePreset !== 'all'

  const showConnectEmpty = !reloading && total === 0 && !hasActiveFilters

  const connectionLabel =
    connectionId === 'all'
      ? null
      : connections.find((c) => c.id === connectionId)?.name ?? connectionId

  const filterChips: Array<{ id: string; label: string; clear: () => void }> = []
  if (city !== 'all') filterChips.push({ id: 'city', label: city, clear: () => patchParams({ governorate: null }, true) })
  if (connectionId !== 'all' && connectionLabel) {
    filterChips.push({
      id: 'source',
      label: connectionLabel,
      clear: () => patchParams({ connectionId: null, source: null }, true),
    })
  }
  if (datePreset !== 'all') {
    const dateLabel =
      datePreset === 'today' ? t('orders.dateToday') : datePreset === '7d' ? t('orders.date7') : t('orders.date30')
    filterChips.push({ id: 'date', label: dateLabel, clear: () => patchParams({ datePreset: null }, true) })
  }
  if (scope !== 'all') {
    filterChips.push({
      id: 'scope',
      label: scope === 'phone' ? t('orders.searchPhone') : t('orders.searchRef'),
      clear: () => setScope('all'),
    })
  }

  const activeCols = TOGGLE_COLS.filter((c) => visibleCols.has(c.id))
  const columns: DataColumn[] = [
    { id: 'select', width: '40px', sticky: true, header: (
      <input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} aria-label={t('orders.all')} className="size-3.5 accent-neutral-900 dark:accent-neutral-100" />
    ) },
    ...activeCols.map((c) => ({
      id: c.id,
      width: c.width,
      align: c.align,
      sticky: c.sticky,
      header: t(c.key),
    })),
    { id: 'actions', width: '48px', header: <span className="sr-only">{t('orders.actionsCol')}</span> },
  ]

  function toggleAll() {
    setSelected((current) => {
      const next = new Set(current)
      if (allVisibleSelected) for (const id of visibleIds) next.delete(id)
      else for (const id of visibleIds) next.add(id)
      return next
    })
  }

  function toggleOne(id: string, shiftKey: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      if (shiftKey && lastChecked.current) {
        const ids = pageRows.map((o) => o.internalId)
        const a = ids.indexOf(lastChecked.current)
        const b = ids.indexOf(id)
        if (a >= 0 && b >= 0) {
          const [from, to] = a < b ? [a, b] : [b, a]
          for (let i = from; i <= to; i++) next.add(ids[i]!)
          lastChecked.current = id
          return next
        }
      }
      if (next.has(id)) next.delete(id)
      else next.add(id)
      lastChecked.current = id
      return next
    })
  }

  function linesForReturn(order: OrderRow): Array<{
    lineIndex: number
    title: string
    qty: number
    variantId?: string
  }> {
    if (detail?.id === order.internalId && detail.lines?.length) {
      return detail.lines.map((line, i) => ({
        lineIndex: i,
        title:
          line.variantTitle && !/^default(\s*title)?$/i.test(line.variantTitle.trim())
            ? `${line.title} · ${line.variantTitle}`
            : line.title,
        qty: line.quantity,
        variantId: line.variantId ?? undefined,
      }))
    }
    return order.products
      .filter((p) => p.name !== '…')
      .map((p, i) => ({
        lineIndex: i,
        title:
          p.variant && !/^default(\s*title)?$/i.test(p.variant.trim())
            ? `${p.name} · ${p.variant}`
            : p.name,
        qty: p.qty,
        variantId: p.variantId,
      }))
  }

  function openReturnDialog(
    targets: Array<{ order: OrderRow }>,
    mode: 'single' | 'bulk',
  ) {
    const payload = targets.map(({ order }) => ({
      internalId: order.internalId,
      label: `#${order.id} · ${order.customer}`,
      lines: linesForReturn(order),
    }))
    const modes: Record<string, 'RETURN_IN' | 'DAMAGED'> = {}
    for (const o of payload) {
      for (const line of o.lines) {
        modes[`${o.internalId}:${line.lineIndex}`] = 'RETURN_IN'
      }
    }
    setReturnModes(modes)
    setReturnDialog({ mode, orders: payload })
  }

  async function setStatus(internalId: string, status: Status, source: 'table' | 'drawer' | 'bulk' = 'table') {
    if (!token) return
    const apiStatus = UI_TO_API_STATUS[status] as OrderStatusApi | undefined
    if (!apiStatus) return
    if (status === 'returnReceived') {
      const order = orders.find((o) => o.internalId === internalId)
      if (!order) return
      openReturnDialog([{ order }], 'single')
      return
    }
    let prevStatus: Status | null = null
    setOrders((current) =>
      current.map((item) => {
        if (item.internalId !== internalId) return item
        prevStatus = item.status
        return { ...item, status }
      }),
    )
    try {
      const res = await patchOrderStatus(token, internalId, apiStatus, undefined, { source })
      if (res.appliedStatus === 'AWAITING_STOCK' && status === 'confirmed') {
        setBulkNotice('Commande passée en attente de stock')
      }
      void loadOrders({ silent: true })
    } catch {
      if (prevStatus != null) {
        const rollback = prevStatus
        setOrders((current) =>
          current.map((item) => (item.internalId === internalId ? { ...item, status: rollback } : item)),
        )
      }
    }
  }

  async function shipSyncSelected(alsoPrint = false) {
    if (!token || selected.size === 0) return
    const ids = [...selected]
    setShipBusy(true)
    try {
      const res = await syncShipments(token, ids)
      const parts: string[] = []
      if (res.ok.length) parts.push(`${res.ok.length} synchronisée${res.ok.length > 1 ? 's' : ''}`)
      if (res.failed.length) {
        parts.push(
          `${res.failed.length} échec${res.failed.length > 1 ? 's' : ''}: ${res.failed
            .slice(0, 3)
            .map((f) => f.reason)
            .join(' · ')}`,
        )
      }
      setBulkNotice(parts.join(' — ') || 'Rien à synchroniser')
      if (alsoPrint && res.ok.length) {
        const labelRes = await downloadLabelsPdf(
          token,
          res.ok.map((o) => o.orderId),
        )
        if (labelRes.kind === 'json' && labelRes.data.printedByCarrier) {
          setBulkNotice((prev) =>
            [prev, 'Bordereaux imprimés par le livreur'].filter(Boolean).join(' — '),
          )
        } else if (labelRes.kind === 'pdf') {
          openPdfBlob(labelRes.blob)
        }
      }
      setSelected(new Set())
      void loadOrders({ silent: true })
    } catch (e) {
      setBulkNotice(e instanceof Error ? e.message : 'Erreur sync')
    } finally {
      setShipBusy(false)
    }
  }

  async function shipPrintSelected() {
    if (!token || selected.size === 0) return
    setShipBusy(true)
    try {
      const labelRes = await downloadLabelsPdf(token, [...selected])
      if (labelRes.kind === 'json' && labelRes.data.printedByCarrier) {
        setBulkNotice(labelRes.data.message || 'Bordereaux imprimés par le livreur')
      } else if (labelRes.kind === 'pdf') {
        openPdfBlob(labelRes.blob)
        setBulkNotice(`${selected.size} bordereau(x)`)
      }
      void loadOrders({ silent: true })
    } catch (e) {
      setBulkNotice(e instanceof Error ? e.message : 'Erreur impression')
    } finally {
      setShipBusy(false)
    }
  }

  async function shipCancelSelected() {
    if (!token || selected.size === 0) return
    setShipBusy(true)
    try {
      let ok = 0
      let failed = 0
      for (const id of selected) {
        try {
          await cancelShipment(token, id)
          ok++
        } catch {
          failed++
        }
      }
      setBulkNotice(
        [ok ? `${ok} annulée${ok > 1 ? 's' : ''}` : null, failed ? `${failed} échec${failed > 1 ? 's' : ''}` : null]
          .filter(Boolean)
          .join(', '),
      )
      setSelected(new Set())
      void loadOrders({ silent: true })
    } finally {
      setShipBusy(false)
    }
  }

  async function shipCreateManifest() {
    if (!token || selected.size === 0) return
    setShipBusy(true)
    try {
      await createManifest(token, { orderIds: [...selected] })
      setBulkNotice(`Manifeste créé avec ${selected.size} colis`)
      setSelected(new Set())
    } catch (e) {
      setBulkNotice(e instanceof Error ? e.message : 'Erreur manifeste')
    } finally {
      setShipBusy(false)
    }
  }

  async function setBulkStatus(status: Status) {
    if (!token || selected.size === 0) return
    const ids = [...selected]
    if (status === 'returnReceived') {
      const targets = orders.filter((o) => selected.has(o.internalId)).map((order) => ({ order }))
      openReturnDialog(targets, 'bulk')
      return
    }
    const prev = new Map(orders.filter((o) => selected.has(o.internalId)).map((o) => [o.internalId, o.status]))
    setOrders((current) => current.map((item) => (selected.has(item.internalId) ? { ...item, status } : item)))
    setSelected(new Set())
    const apiStatus = UI_TO_API_STATUS[status] as OrderStatusApi
    const results = await Promise.allSettled(
      ids.map((id) => patchOrderStatus(token, id, apiStatus, undefined, { source: 'bulk' })),
    )
    let ok = 0
    let awaiting = 0
    let failed = 0
    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        failed++
        const id = ids[i]!
        const old = prev.get(id)
        if (old) {
          setOrders((current) =>
            current.map((item) => (item.internalId === id ? { ...item, status: old } : item)),
          )
        }
        return
      }
      if (r.value.appliedStatus === 'AWAITING_STOCK') awaiting++
      else ok++
    })
    const parts: string[] = []
    if (ok) parts.push(`${ok} mise${ok > 1 ? 's' : ''} à jour`)
    if (awaiting) parts.push(`${awaiting} en attente de stock`)
    if (failed) parts.push(`${failed} échec${failed > 1 ? 's' : ''}`)
    if (parts.length) setBulkNotice(parts.join(', '))
    void loadOrders({ silent: true })
  }

  async function confirmReturns() {
    if (!token || !returnDialog || returnSaving) return
    setReturnSaving(true)
    try {
      let ok = 0
      let failed = 0
      for (const order of returnDialog.orders) {
        const returnDecisions = order.lines.map((line) => ({
          lineIndex: line.lineIndex,
          variantId: line.variantId,
          mode: returnModes[`${order.internalId}:${line.lineIndex}`] ?? ('RETURN_IN' as const),
        }))
        try {
          await patchOrderStatus(token, order.internalId, 'RETURNED', undefined, {
            source: returnDialog.mode === 'bulk' ? 'bulk' : 'drawer',
            returnDecisions,
          })
          ok++
        } catch {
          failed++
        }
      }
      setReturnDialog(null)
      if (returnDialog.mode === 'bulk') {
        setSelected(new Set())
        setBulkNotice(
          [ok ? `${ok} retour${ok > 1 ? 's' : ''} enregistré${ok > 1 ? 's' : ''}` : null, failed ? `${failed} échec${failed > 1 ? 's' : ''}` : null]
            .filter(Boolean)
            .join(', '),
        )
      }
      void loadOrders({ silent: true })
    } finally {
      setReturnSaving(false)
    }
  }

  function reload() {
    if (reloading) return
    void loadOrders()
  }

  async function removeIds(ids: string[]) {
    if (!token || !manageApps) {
      setPendingDelete(null)
      return
    }
    const drop = new Set(ids)
    const prev = orders
    setOrders((current) => current.filter((item) => !drop.has(item.internalId)))
    setSelected((current) => {
      const next = new Set(current)
      for (const id of ids) next.delete(id)
      return next
    })
    if (openId && drop.has(openId)) setOpenId(null)
    setPendingDelete(null)
    const results = await Promise.allSettled(ids.map((id) => deleteOrder(token, id)))
    if (results.some((r) => r.status === 'rejected')) {
      setOrders(prev)
    } else {
      void loadOrders({ silent: true })
    }
  }

  async function submitCreate() {
    if (!token || creating) return
    const totalNum = Number(createForm.total.replace(',', '.'))
    if (!createForm.name.trim() || !createForm.phone.trim() || !Number.isFinite(totalNum)) return
    setCreating(true)
    try {
      await createManualOrder(token, {
        customerName: createForm.name.trim(),
        customerPhone: createForm.phone.trim(),
        shippingCity: createForm.city.trim() || undefined,
        shippingGov: createForm.city.trim() || undefined,
        total: totalNum,
        lines: [
          {
            title: createForm.variantLabel || createForm.productTitle.trim() || 'Produit',
            quantity: 1,
            unitPrice: totalNum,
            variantId: createForm.variantId || undefined,
          },
        ],
      })
      setCreateOpen(false)
      setCreateForm({
        name: '',
        phone: '',
        city: '',
        total: '',
        productTitle: '',
        variantId: '',
        variantLabel: '',
        available: null,
      })
      setVariantPicks([])
      void loadOrders()
    } catch {
      /* keep dialog open */
    } finally {
      setCreating(false)
    }
  }

  function dateLabel(order: OrderRow) {
    if (order.agoUnit === 'days' && order.agoCount > 7) return shortDate(order.date.includes('/') ? order.date : order.date, locale)
    if (order.agoUnit === 'minutes') return t('orders.agoShortMin', { count: order.agoCount })
    if (order.agoUnit === 'hours') return t('orders.agoShortHour', { count: order.agoCount })
    return t('orders.agoShortDay', { count: order.agoCount })
  }

  function isUrgent(order: OrderRow) {
    return order.status === 'pending' && ((order.agoUnit === 'hours' && order.agoCount >= 24) || order.agoUnit === 'days')
  }

  function navigateOrder(delta: number) {
    if (!openId) return
    const index = pageRows.findIndex((o) => o.internalId === openId)
    if (index < 0) return
    const next = pageRows[index + delta]
    if (next) {
      setOpenId(next.internalId)
      setDrawerNotes(next.notes)
    }
  }

  function advancePending(fromId: string) {
    const pending = pageRows.filter((o) => o.status === 'pending' && o.internalId !== fromId)
    if (pending[0]) {
      setOpenId(pending[0].internalId)
      setDrawerNotes(pending[0].notes)
    } else setOpenId(null)
  }

  function openOrderDrawer(internalId: string) {
    const order = orders.find((o) => o.internalId === internalId)
    setOpenId(internalId)
    setDrawerNotes(order?.notes ?? '')
  }

  function scrollTabs(dir: number) {
    tabScroll.current?.scrollBy({ left: dir * 160, behavior: 'smooth' })
  }

  function toggleCol(id: ToggleColId) {
    setVisibleCols((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        if (next.size <= 1) return current
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  useEffect(() => {
    if (openOrder) setDrawerNotes(openOrder.notes)
  }, [openOrder])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const tag = (event.target as HTMLElement | null)?.tagName
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target as HTMLElement | null)?.isContentEditable
      if ((event.key === 'k' && (event.metaKey || event.ctrlKey)) || (event.key === '/' && !typing)) {
        event.preventDefault()
        searchRef.current?.focus()
        return
      }
      if (!openId || typing) return
      const current = orders.find((o) => o.internalId === openId)
      if (!current) return
      if (event.key === 'Escape') {
        setOpenId(null)
        return
      }
      if (event.key === 'j' || event.key === 'J') {
        event.preventDefault()
        navigateOrder(1)
      } else if (event.key === 'k' || event.key === 'K') {
        event.preventDefault()
        navigateOrder(-1)
      } else if (event.key === 'c' || event.key === 'C') {
        event.preventDefault()
        void setStatus(current.internalId, 'confirmed')
        if (autoAdvance) advancePending(current.internalId)
      } else if (event.key === 'a' || event.key === 'A') {
        event.preventDefault()
        void setStatus(current.internalId, 'cancelled')
        if (autoAdvance) advancePending(current.internalId)
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault()
        void setStatus(current.internalId, 'rescheduled')
        if (autoAdvance) advancePending(current.internalId)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <section
      className={cn(
        'relative flex h-full min-h-0 flex-col overflow-hidden bg-[#f7f7f7] px-4 py-3 antialiased dark:bg-[#1a1a1a]',
        dt.primary,
      )}
      style={dtFont}
    >
      {/* Top actions */}
      <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={t('orders.reload')}
                onClick={reload}
                className="inline-flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-200/70 dark:text-neutral-400 dark:hover:bg-neutral-800"
              >
                <RefreshCw className={cn('size-4', reloading && 'animate-spin motion-reduce:animate-none')} />
              </button>
            </TooltipTrigger>
            <TooltipContent>{t('orders.updatedAgo', { count: updatedAgo })}</TooltipContent>
          </Tooltip>
          <span className={cn('hidden text-[12px] sm:inline', dt.secondary, dt.nums)}>
            {t('orders.updatedAgo', { count: updatedAgo })}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="inline-flex h-8 items-center rounded-lg border border-neutral-200 bg-white px-3 text-[13px] font-medium text-neutral-700 hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-200"
          >
            {t('orders.export')}
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-neutral-900 px-3 text-[13px] font-medium text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
          >
            <Plus className="size-3.5" />
            {t('orders.create')}
          </button>
        </div>
      </div>

      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-none',
          dt.headerLine,
          dt.surface,
        )}
      >
        {/* Tabs */}
        <div className="relative shrink-0 border-b border-neutral-200 dark:border-white/[0.08]">
          <button
            type="button"
            aria-label={t('common.previous')}
            onClick={() => scrollTabs(-1)}
            className={cn(
              'absolute start-1 top-1/2 z-10 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md bg-white/90 shadow-sm ring-1 ring-neutral-200 backdrop-blur dark:bg-[#242424]/90 dark:ring-white/10',
              tabEdges.start ? 'opacity-100' : 'pointer-events-none opacity-0',
            )}
          >
            <ChevronLeft className="size-4" />
          </button>
          <div
            ref={tabScroll}
            role="tablist"
            onScroll={measureTabs}
            className="flex gap-0.5 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {STEPS.map((step) => {
              const active = stage === step.id
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() =>
                    patchParams(
                      {
                        status: step.id === 'all' ? null : step.id,
                        stockKind: step.id === 'stock' ? stockKind === 'all' ? null : stockKind : null,
                      },
                      true,
                    )
                  }
                  className={cn(
                    'inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-2.5 text-[13px] leading-5 font-medium whitespace-nowrap transition-colors',
                    active
                      ? 'border-neutral-900 text-neutral-900 dark:border-neutral-100 dark:text-neutral-100'
                      : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200',
                  )}
                >
                  {t(step.key)}
                  <span className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-medium', dt.nums, dt.count)}>
                    {stageCounts[step.id]}
                  </span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            aria-label={t('common.next')}
            onClick={() => scrollTabs(1)}
            className={cn(
              'absolute end-1 top-1/2 z-10 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md bg-white/90 shadow-sm ring-1 ring-neutral-200 backdrop-blur dark:bg-[#242424]/90 dark:ring-white/10',
              tabEdges.end ? 'opacity-100' : 'pointer-events-none opacity-0',
            )}
          >
            <ChevronRight className="size-4" />
          </button>
          <div className={cn('pointer-events-none absolute inset-y-0 start-0 w-8 bg-gradient-to-r from-white to-transparent dark:from-[#242424]', tabEdges.start ? 'opacity-100' : 'opacity-0')} />
          <div className={cn('pointer-events-none absolute inset-y-0 end-0 w-8 bg-gradient-to-l from-white to-transparent dark:from-[#242424]', tabEdges.end ? 'opacity-100' : 'opacity-0')} />
        </div>

        {stage === 'stock' ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-neutral-200 px-3 py-2 dark:border-white/[0.08]">
            {(
              [
                { id: 'all' as const, label: t('orders.stockChipAll') },
                { id: 'uncalled' as const, label: t('orders.stockChipUncalled') },
                { id: 'confirmed' as const, label: t('orders.stockChipConfirmed') },
              ] as const
            ).map((chip) => {
              const active = stockKind === chip.id
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() =>
                    patchParams({ stockKind: chip.id === 'all' ? null : chip.id }, true)
                  }
                  className={cn(
                    'rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors',
                    active
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-white/10 dark:text-neutral-300',
                  )}
                >
                  {chip.label}
                </button>
              )
            })}
          </div>
        ) : null}

        {stage === 'ready' ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-neutral-200 px-3 py-2 dark:border-white/[0.08]">
            {(
              [
                { id: 'all' as const, label: 'Toutes' },
                { id: 'unsynced' as const, label: 'Non synchronisées' },
                { id: 'synced' as const, label: 'Synchronisées' },
                { id: 'printed' as const, label: 'Imprimées' },
              ] as const
            ).map((chip) => {
              const active = readyChip === chip.id
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setReadyChip(chip.id)}
                  className={cn(
                    'rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors',
                    active
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-white/10 dark:text-neutral-300',
                  )}
                >
                  {chip.label}
                </button>
              )
            })}
            <button
              type="button"
              disabled={shipBusy || !token}
              onClick={() => {
                if (!token) return
                void (async () => {
                  setShipBusy(true)
                  try {
                    const blob = await downloadPickingListPdf(token, {
                      statuses: ['CONFIRMED', 'READY_TO_SHIP'],
                    })
                    openPdfBlob(blob)
                  } catch (e) {
                    setBulkNotice(e instanceof Error ? e.message : 'Erreur liste préparation')
                  } finally {
                    setShipBusy(false)
                  }
                })()
              }}
              className="ms-auto rounded-lg border border-neutral-200 px-2.5 py-1 text-[12px] font-medium dark:border-white/10"
            >
              Liste de préparation
            </button>
          </div>
        ) : null}

        {/* Toolbar */}
        <div className="flex shrink-0 flex-col gap-2 border-b border-neutral-200 px-3 py-2.5 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-neutral-200 bg-[#fafafa] px-2.5 focus-within:border-neutral-300 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:bg-white/[0.06]">
              <Search className="size-3.5 shrink-0 text-neutral-400" />
              <input
                ref={searchRef}
                value={qDraft}
                onChange={(e) => setQDraft(e.target.value)}
                placeholder={t('orders.searchClient')}
                className="w-full bg-transparent text-[13px] outline-none placeholder:text-neutral-400"
              />
              <kbd className="hidden rounded border border-neutral-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-neutral-400 sm:inline dark:border-white/10 dark:bg-transparent">⌘K</kbd>
            </label>
            <FilterSelect ariaLabel={t('orders.searchScope')} value={scope} onChange={(v) => setScope(v as Scope)}>
              <option value="all">{t('orders.searchScopeAll')}</option>
              <option value="phone">{t('orders.searchPhone')}</option>
              <option value="ref">{t('orders.searchRef')}</option>
            </FilterSelect>
            <FilterSelect
              ariaLabel={t('orders.filterCity')}
              value={city}
              onChange={(v) => patchParams({ governorate: v === 'all' ? null : v }, true)}
            >
              <option value="all">{t('orders.allCities')}</option>
              {governorates.map((name) => <option key={name} value={name}>{name}</option>)}
            </FilterSelect>
            <FilterSelect
              ariaLabel={t('orders.filterSource')}
              value={connectionId}
              onChange={(v) => patchParams({ connectionId: v === 'all' ? null : v }, true)}
            >
              <option value="all">{t('orders.filterSource')}</option>
              {connections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </FilterSelect>
            <FilterSelect
              ariaLabel={t('orders.filterDate')}
              value={datePreset}
              onChange={(v) => patchParams({ datePreset: v === 'all' ? null : v }, true)}
            >
              <option value="all">{t('orders.filterDate')}</option>
              <option value="today">{t('orders.dateToday')}</option>
              <option value="7d">{t('orders.date7')}</option>
              <option value="30d">{t('orders.date30')}</option>
            </FilterSelect>
            <FilterSelect
              ariaLabel={t('orders.sortUpdated')}
              value={newestFirst ? 'new' : 'old'}
              onChange={(v) => patchParams({ sortDir: v === 'new' ? 'desc' : 'asc' })}
            >
              <option value="new">{t('orders.sortUpdated')}</option>
              <option value="old">{t('orders.oldest')}</option>
            </FilterSelect>
            <div className="ms-auto flex shrink-0 items-center gap-1.5">
              <Popover>
                <PopoverTrigger
                  aria-label={t('orders.columns')}
                  className="inline-flex size-9 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-500 hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-400"
                >
                  <Columns3 className="size-3.5" />
                </PopoverTrigger>
                <PopoverContent align="end" className="w-60 gap-0 overflow-hidden p-0">
                  <div className="border-b border-neutral-200 px-3 py-2.5 text-[13px] font-medium dark:border-white/10">
                    {t('orders.columnsVisible')}
                  </div>
                  <div className="max-h-[360px] overflow-y-auto py-1">
                    {TOGGLE_COLS.map((col) => (
                      <label
                        key={col.id}
                        className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-[13px] leading-5 text-neutral-700 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-white/[0.04]"
                      >
                        <input
                          type="checkbox"
                          checked={visibleCols.has(col.id)}
                          onChange={() => toggleCol(col.id)}
                          className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                        />
                        <span className="min-w-0 truncate">{t(col.key)}</span>
                      </label>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
          {filterChips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {filterChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={chip.clear}
                  className="inline-flex h-6 items-center gap-1 rounded-full bg-neutral-100 px-2 text-[12px] font-medium text-neutral-700 hover:bg-neutral-200 dark:bg-white/10 dark:text-neutral-200"
                >
                  {chip.label}
                  <X className="size-3" />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
        <DataTable
          bare
          columns={columns}
          label={t('nav.orders')}
          loading={reloading}
          isEmpty={!reloading && pageRows.length === 0}
          empty={
            showConnectEmpty ? (
              <span>
                Connectez votre boutique dans{' '}
                <Link to="/app/apps" className="font-medium text-neutral-900 underline underline-offset-2 dark:text-neutral-100">
                  Apps
                </Link>
              </span>
            ) : (
              t('orders.emptyTab')
            )
          }
        >
          {pageRows.map((order) => {
            const money = splitMoney(order.total)
            const extra = Math.max(0, order.products.length - 1)
            const highlighted = highlightedIds.has(order.internalId)
            return (
              <DataTableRow
                key={order.internalId}
                selected={selected.has(order.internalId)}
                onOpen={() => openOrderDrawer(order.internalId)}
                className={highlighted ? 'bg-amber-50/80 dark:bg-amber-950/30' : undefined}
              >
                <DataTableCell sticky stickyLeft={0}>
                  <input
                    type="checkbox"
                    checked={selected.has(order.internalId)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => toggleOne(order.internalId, e.nativeEvent instanceof MouseEvent ? e.nativeEvent.shiftKey : false)}
                    aria-label={order.id}
                    className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                  />
                </DataTableCell>
                {activeCols.map((col) => (
                  <DataTableCell key={col.id} align={col.align} sticky={col.sticky} stickyLeft={col.sticky ? 40 : undefined}>
                    {col.id === 'client' ? (
                      <button type="button" onClick={() => openOrderDrawer(order.internalId)} className="flex min-w-0 max-w-full items-center gap-2.5 text-start">
                        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-[10px] font-semibold text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                          {initials(order.customer)}
                        </span>
                        <span className="min-w-0">
                          <span className={cn('block text-[14px] leading-5 font-medium', dt.truncate, dt.primary)} title={order.customer}>
                            {order.customer}
                            {order.status === 'stock' ? (
                              <span
                                className={cn(
                                  'ms-1.5 inline-flex align-middle rounded px-1 py-0.5 text-[10px] font-semibold',
                                  order.confirmedAt
                                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
                                )}
                              >
                                {order.confirmedAt
                                  ? t('orders.stockChipConfirmed')
                                  : t('orders.stockChipUncalled')}
                              </span>
                            ) : null}
                            {order.status === 'ready' && order.shipmentSyncedAt ? (
                              <span className="ms-1.5 inline-flex align-middle rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                                {order.labelPrintedAt ? 'Imprimée' : 'Synchronisée'}
                              </span>
                            ) : null}
                          </span>
                          {!visibleCols.has('ref') ? (
                            <span className={cn('flex items-center gap-1 text-[12px] leading-4', dt.secondary, dt.nums)}>
                              {STORE_COUNT > 1 ? (
                                <span className="inline-flex size-3.5 items-center justify-center rounded bg-neutral-200 text-[8px] font-bold text-neutral-600 dark:bg-white/15">
                                  {order.source.slice(0, 1)}
                                </span>
                              ) : null}
                              <span className="font-mono">#{order.id}</span>
                            </span>
                          ) : null}
                        </span>
                      </button>
                    ) : col.id === 'ref' ? (
                      <span className={cn('font-mono text-[12px] font-medium', dt.nums, dt.primary)}>#{order.id}</span>
                    ) : col.id === 'phone' ? (
                      <div className="flex min-w-0 items-center gap-1">
                        <span className={cn('text-[13px]', dt.primary, dt.nums, dt.truncate)} title={order.phone}>{order.phone}</span>
                        <a
                          href={`tel:+216${phoneDigits(order.phone)}`}
                          aria-label={t('orders.call')}
                          className="inline-flex size-6 items-center justify-center rounded-md text-neutral-500 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-neutral-100 dark:hover:bg-white/10"
                        >
                          <Phone className="size-3.5" />
                        </a>
                      </div>
                    ) : col.id === 'gov' ? (
                      <div className="min-w-0">
                        <div className={cn('text-[13px] font-medium', dt.truncate, dt.primary)} title={order.city}>{order.city}</div>
                        <div className={cn('text-[12px]', dt.truncate, dt.secondary)} title={order.address}>{order.address}</div>
                      </div>
                    ) : col.id === 'total' ? (
                      <CellAmount value={money.amount} currency={money.currency} zero={money.zero} />
                    ) : col.id === 'products' ? (
                      order.products.length > 0 ? (
                        <Popover>
                          <PopoverTrigger className="flex max-w-full items-center gap-1.5 text-start">
                            {order.products[0]?.imageUrl ? (
                              <img
                                src={order.products[0].imageUrl}
                                alt=""
                                className="size-7 shrink-0 rounded object-cover"
                              />
                            ) : null}
                            <span className={cn('min-w-0 text-[13px]', dt.truncate, dt.primary)} title={order.products[0]!.name}>
                              {order.products[0]!.name}
                            </span>
                            {extra > 0 ? (
                              <span className={cn('inline-flex h-5 shrink-0 items-center rounded-md bg-neutral-100 px-1.5 text-[11px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300', dt.nums)}>
                                {t('orders.moreProducts', { count: extra })}
                              </span>
                            ) : null}
                          </PopoverTrigger>
                          <PopoverContent align="start" className="w-72 p-2">
                            <ul className="flex flex-col gap-2">
                              {order.products.filter((p) => p.name !== '…').map((p, i) => (
                                <li key={`${p.name}-${i}`} className="flex items-center gap-2.5">
                                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-[10px] font-semibold text-neutral-500 dark:bg-white/10">
                                    {p.name.slice(0, 2).toUpperCase()}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className={cn('block text-[13px] font-medium', dt.truncate, dt.primary)}>{p.name}</span>
                                    <span className={cn('block text-[12px]', dt.secondary)}>
                                      {p.variant && !/^default(\s*title)?$/i.test(p.variant.trim())
                                        ? `${p.variant} · `
                                        : ''}
                                      ×{p.qty}
                                    </span>
                                  </span>
                                  <span className={cn('text-[12px] font-medium', dt.nums)}>{p.price}</span>
                                </li>
                              ))}
                            </ul>
                          </PopoverContent>
                        </Popover>
                      ) : (
                        <span className={dt.tertiary}>—</span>
                      )
                    ) : col.id === 'productNames' ? (
                      <span className={cn('text-[13px]', dt.truncate, order.products.length ? dt.primary : dt.tertiary)} title={order.products.map((p) => p.name).join(', ')}>
                        {order.products.length ? order.products.filter((p) => p.name !== '…').map((p) => p.name).join(', ') : '—'}
                      </span>
                    ) : col.id === 'status' ? (
                      <CellStatus
                        label={t(STATUS_KEY[order.status])}
                        tone={STATUS_TONE[order.status]}
                        value={order.status}
                        options={listStatusOptions}
                        icon={order.status === 'paid' ? 'check' : undefined}
                        onChange={(value) => void setStatus(order.internalId, value as Status)}
                      />
                    ) : col.id === 'carrier' ? (
                      <span className={cn('text-[13px]', dt.truncate, dt.secondary)} title={order.carrier}>{order.carrier}</span>
                    ) : col.id === 'brand' ? (
                      <span className={cn('text-[13px]', dt.truncate, dt.secondary)} title={order.brand}>{order.brand}</span>
                    ) : col.id === 'created' || col.id === 'updatedAt' ? (
                      <CellDate label={dateLabel(order)} title={order.date} urgent={col.id === 'created' && isUrgent(order)} />
                    ) : col.id === 'source' ? (
                      <span className={cn('text-[13px]', dt.truncate, dt.secondary)}>{order.source}</span>
                    ) : col.id === 'createdBy' ? (
                      <span className={cn('text-[13px]', dt.truncate, dt.secondary)}>{order.createdBy}</span>
                    ) : col.id === 'confirmedBy' ? (
                      <span className={cn('text-[13px]', dt.tertiary)}>—</span>
                    ) : col.id === 'country' ? (
                      <span className={cn('text-[13px]', dt.secondary)}>{t('orders.col.tunisia')}</span>
                    ) : col.id === 'paid' ? (
                      <span className={cn('text-[13px]', dt.secondary)}>
                        {order.status === 'paid' ? t('orders.col.yes') : t('orders.col.no')}
                      </span>
                    ) : col.id === 'paidAt' ? (
                      <span className={cn('text-[13px]', dt.tertiary)}>{order.status === 'paid' ? order.date : '—'}</span>
                    ) : col.id === 'discount' ? (
                      <span className={cn('text-[13px]', dt.tertiary, dt.nums)}>—</span>
                    ) : col.id === 'transportCode' ? (
                      <span className={cn('font-mono text-[12px]', dt.tertiary)}>—</span>
                    ) : col.id === 'comment' ? (
                      <span className={cn('text-[13px]', dt.truncate, order.notes ? dt.secondary : dt.tertiary)} title={order.notes || undefined}>
                        {order.notes || '—'}
                      </span>
                    ) : col.id === 'email' ? (
                      <span className={cn('text-[13px]', dt.truncate, dt.secondary)} title={order.email}>{order.email}</span>
                    ) : col.id === 'vat' || col.id === 'deliverAt' ? (
                      <span className={cn('text-[13px]', dt.tertiary)}>—</span>
                    ) : null}
                  </DataTableCell>
                ))}
                <DataTableCell className="overflow-visible">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label={t('orders.actions')}
                      className="inline-flex size-7 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-white/10 dark:hover:text-neutral-100"
                    >
                      <MoreHorizontal className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => openOrderDrawer(order.internalId)}>{t('orders.view')}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void setStatus(order.internalId, 'confirmed')}>{t('orders.confirmAction')}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void setStatus(order.internalId, 'cancelled')}>{t('orders.cancelAction')}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void setStatus(order.internalId, 'rescheduled')}>{t('orders.rescheduleAction')}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <a href={`tel:+216${phoneDigits(order.phone)}`}><Phone className="size-3.5" />{t('orders.call')}</a>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <a href={`https://wa.me/216${phoneDigits(order.phone)}`} target="_blank" rel="noreferrer">
                          <MessageCircle className="size-3.5" />{t('orders.whatsapp')}
                        </a>
                      </DropdownMenuItem>
                      {manageApps ? (
                        <DropdownMenuItem variant="destructive" onSelect={() => setPendingDelete([order.internalId])}>
                          {t('orders.remove')}
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </DataTableCell>
              </DataTableRow>
            )
          })}
        </DataTable>
        </div>

        <div className={cn('flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-neutral-200 px-3 py-2 text-[13px] dark:border-white/[0.08]', dt.secondary)}>
          <label className="inline-flex items-center gap-2">
            <span className="text-[12px]">{t('orders.perPage')}</span>
            <select
              aria-label={t('orders.perPage')}
              value={pageSize}
              onChange={(e) => patchParams({ pageSize: e.target.value }, true)}
              className="h-8 rounded-md border border-neutral-200 bg-white px-2 text-[12px] font-medium dark:border-white/10 dark:bg-[#242424]"
            >
              {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
          <div className="flex items-center gap-1.5">
            <span className={cn('me-2 text-[12px]', dt.nums)}>
              {t('orders.rangeOf', { from: rangeFrom, to: rangeTo, total })}
            </span>
            <PagerBtn disabled={page <= 0} onClick={() => patchParams({ page: String(page) })} label={t('common.previous')}>
              <ChevronLeft className="size-4" />
            </PagerBtn>
            {paginationPages(page, pageCount).map((item, i) =>
              item === '…' ? (
                <span key={`g-${i}`} className="px-1 text-neutral-400">…</span>
              ) : (
                <button
                  key={item}
                  type="button"
                  aria-current={item === page ? 'page' : undefined}
                  onClick={() => patchParams({ page: String(item + 1) })}
                  className={cn(
                    'inline-flex size-8 items-center justify-center rounded-md border text-[12px] font-medium',
                    dt.nums,
                    item === page
                      ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900'
                      : 'border-neutral-200 bg-white hover:bg-neutral-50 dark:border-white/10 dark:bg-[#242424] dark:hover:bg-white/[0.06]',
                  )}
                >
                  {item + 1}
                </button>
              ),
            )}
            <PagerBtn
              disabled={page >= pageCount - 1}
              onClick={() => patchParams({ page: String(page + 2) })}
              label={t('common.next')}
            >
              <ChevronRight className="size-4" />
            </PagerBtn>
          </div>
        </div>
      </div>

      {/* Bulk bar */}
      {selected.size > 0 ? (
        <div className="absolute inset-x-4 bottom-3 z-30 flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white/95 px-3 py-2 shadow-lg backdrop-blur dark:border-white/10 dark:bg-[#242424]/95">
          <span className={cn('me-1 text-[13px] font-medium', dt.primary, dt.nums)}>
            {t('orders.selectedCount', { count: selected.size })}
          </span>
          {stage === 'ready' ? (
            <>
              <BulkBtn onClick={() => void shipSyncSelected(false)} disabled={shipBusy}>
                Envoyer au livreur
              </BulkBtn>
              <BulkBtn onClick={() => void shipPrintSelected()} disabled={shipBusy}>
                Imprimer bordereaux
              </BulkBtn>
              <BulkBtn onClick={() => void shipSyncSelected(true)} disabled={shipBusy}>
                Envoyer + imprimer
              </BulkBtn>
              <BulkBtn onClick={() => void shipCreateManifest()} disabled={shipBusy}>
                Créer manifeste
              </BulkBtn>
              <BulkBtn danger onClick={() => void shipCancelSelected()} disabled={shipBusy}>
                Annuler l’envoi
              </BulkBtn>
            </>
          ) : (
            <>
              <BulkBtn onClick={() => void setBulkStatus('confirmed')}>{t('orders.confirmAction')}</BulkBtn>
              <DropdownMenu>
                <DropdownMenuTrigger className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-[12px] font-medium dark:border-white/10 dark:bg-white/[0.04]">
                  {t('orders.bulkChangeStatus')}
                  <ChevronDown className="size-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {STATUSES.map((s) => (
                    <DropdownMenuItem key={s} onSelect={() => void setBulkStatus(s)}>{t(STATUS_KEY[s])}</DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <BulkBtn>{t('orders.bulkAssign')}</BulkBtn>
              <BulkBtn>{t('orders.export')}</BulkBtn>
              <BulkBtn>{t('orders.bulkPrint')}</BulkBtn>
              {manageApps ? (
                <BulkBtn danger onClick={() => setPendingDelete([...selected])}>{t('orders.remove')}</BulkBtn>
              ) : null}
            </>
          )}
          <button type="button" onClick={() => setSelected(new Set())} className="ms-auto text-[12px] text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200">
            {t('common.cancel')}
          </button>
        </div>
      ) : null}

      <Dialog open={pendingDelete != null} onOpenChange={(open) => { if (!open) setPendingDelete(null) }}>
        <DialogContent className="max-w-sm p-5">
          <DialogHeader>
            <DialogTitle>
              {pendingDelete && pendingDelete.length > 1
                ? t('orders.deleteManyTitle', { count: pendingDelete.length })
                : t('orders.deleteTitle')}
            </DialogTitle>
            <DialogDescription>
              {pendingDelete && pendingDelete.length > 1
                ? t('orders.deleteManyBody')
                : t('orders.deleteBody', {
                    id: orders.find((o) => o.internalId === pendingDelete?.[0])?.id ?? pendingDelete?.[0] ?? '',
                  })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <button type="button" onClick={() => setPendingDelete(null)} className="inline-flex h-8 items-center rounded-lg border border-neutral-200 px-3 text-[13px] font-medium dark:border-neutral-700">
              {t('common.cancel')}
            </button>
            <button type="button" onClick={() => pendingDelete && void removeIds(pendingDelete)} className="inline-flex h-8 items-center rounded-lg bg-red-600 px-3 text-[13px] font-medium text-white hover:bg-red-700">
              {t('orders.deleteConfirm')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md p-5">
          <DialogHeader>
            <DialogTitle>{t('orders.create')}</DialogTitle>
            <DialogDescription>Nom, téléphone, ville, total et produit.</DialogDescription>
          </DialogHeader>
          <div className="mt-3 grid gap-2">
            <input
              value={createForm.name}
              onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Nom client"
              className="h-9 rounded-lg border border-neutral-200 px-3 text-[13px] outline-none dark:border-white/10 dark:bg-white/[0.04]"
            />
            <input
              value={createForm.phone}
              onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="Téléphone"
              className="h-9 rounded-lg border border-neutral-200 px-3 text-[13px] outline-none dark:border-white/10 dark:bg-white/[0.04]"
            />
            <input
              value={createForm.city}
              onChange={(e) => setCreateForm((f) => ({ ...f, city: e.target.value }))}
              placeholder="Ville / gouvernorat"
              className="h-9 rounded-lg border border-neutral-200 px-3 text-[13px] outline-none dark:border-white/10 dark:bg-white/[0.04]"
            />
            <input
              value={createForm.total}
              onChange={(e) => setCreateForm((f) => ({ ...f, total: e.target.value }))}
              placeholder="Total"
              inputMode="decimal"
              className="h-9 rounded-lg border border-neutral-200 px-3 text-[13px] outline-none dark:border-white/10 dark:bg-white/[0.04]"
            />
            <div className="grid gap-1.5">
              <input
                value={createForm.productTitle}
                onChange={(e) =>
                  setCreateForm((f) => ({
                    ...f,
                    productTitle: e.target.value,
                    variantId: '',
                    variantLabel: '',
                    available: null,
                  }))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && token && createForm.productTitle.trim()) {
                    e.preventDefault()
                    void import('@/lib/inventory-api').then(({ searchVariants }) =>
                      searchVariants(token, createForm.productTitle.trim()).then(setVariantPicks),
                    )
                  }
                }}
                placeholder="Produit (SKU / nom catalogue)"
                className="h-9 rounded-lg border border-neutral-200 px-3 text-[13px] outline-none dark:border-white/10 dark:bg-white/[0.04]"
              />
              <button
                type="button"
                className="h-8 self-start rounded-lg border border-neutral-200 px-2.5 text-[12px] font-medium dark:border-white/10"
                onClick={() => {
                  if (!token || !createForm.productTitle.trim()) return
                  void import('@/lib/inventory-api').then(({ searchVariants }) =>
                    searchVariants(token, createForm.productTitle.trim()).then(setVariantPicks),
                  )
                }}
              >
                Chercher catalogue
              </button>
              {createForm.variantId ? (
                <p className="text-[12px] text-emerald-700">
                  Lié : {createForm.variantLabel}
                  {createForm.available != null ? ` · dispo ${createForm.available}` : ''}
                </p>
              ) : null}
              {variantPicks.length ? (
                <ul className="max-h-36 overflow-auto rounded-lg border border-neutral-200 dark:border-white/10">
                  {variantPicks.map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-start text-[12px] hover:bg-neutral-50 dark:hover:bg-white/[0.04]"
                        onClick={() => {
                          setCreateForm((f) => ({
                            ...f,
                            variantId: v.id,
                            variantLabel: `${v.product.title}${v.title ? ` — ${v.title}` : ''}`,
                            productTitle: v.sku || v.product.title,
                            available: null,
                          }))
                          setVariantPicks([])
                          if (!token) return
                          void import('@/lib/inventory-api').then(({ previewOrderStock }) =>
                            previewOrderStock(token, [
                              {
                                title: v.product.title,
                                quantity: 1,
                                unitPrice: 0,
                                variantId: v.id,
                                mappingStatus: 'MAPPED',
                              },
                            ]).then((preview) => {
                              const avail = preview.lines[0]?.available
                              setCreateForm((f) => ({
                                ...f,
                                available: typeof avail === 'number' ? avail : null,
                              }))
                            }),
                          )
                        }}
                      >
                        <span className="min-w-0 truncate">
                          {v.product.title}
                          {v.title ? ` — ${v.title}` : ''}
                          {v.sku ? ` (${v.sku})` : ''}
                        </span>
                        <span className="shrink-0 text-neutral-500">Choisir</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
          <DialogFooter className="mt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="inline-flex h-8 items-center rounded-lg border border-neutral-200 px-3 text-[13px] font-medium dark:border-neutral-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={() => void submitCreate()}
              className="inline-flex h-8 items-center rounded-lg bg-neutral-900 px-3 text-[13px] font-medium text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
            >
              {t('orders.create')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {bulkNotice ? (
        <div className="fixed bottom-4 start-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-[13px] font-medium text-amber-950 shadow-lg dark:border-amber-600 dark:bg-amber-950 dark:text-amber-50">
          <span>{bulkNotice}</span>
          <button type="button" className="opacity-60 hover:opacity-100" onClick={() => setBulkNotice(null)}>
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      <Dialog
        open={returnDialog != null}
        onOpenChange={(open) => {
          if (!open) setReturnDialog(null)
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Réception retour</DialogTitle>
            <DialogDescription>
              Pour chaque ligne : remis en stock ou endommagé (ledger seulement).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {returnDialog?.orders.map((order) => (
              <div key={order.internalId} className="space-y-2">
                {returnDialog.orders.length > 1 ? (
                  <p className="text-[12px] font-semibold text-neutral-500">{order.label}</p>
                ) : null}
                {order.lines.length === 0 ? (
                  <p className="text-[13px] text-neutral-400">Aucune ligne catalogue</p>
                ) : (
                  order.lines.map((line) => {
                    const key = `${order.internalId}:${line.lineIndex}`
                    const mode = returnModes[key] ?? 'RETURN_IN'
                    return (
                      <div
                        key={key}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200 px-3 py-2.5 dark:border-neutral-700"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium">{line.title}</p>
                          <p className="text-[12px] text-neutral-500">×{line.qty}</p>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            className={cn(
                              'rounded-lg px-2.5 py-1.5 text-[12px] font-semibold',
                              mode === 'RETURN_IN'
                                ? 'bg-emerald-600 text-white'
                                : 'border border-neutral-200 text-neutral-600 dark:border-neutral-600',
                            )}
                            onClick={() =>
                              setReturnModes((m) => ({ ...m, [key]: 'RETURN_IN' }))
                            }
                          >
                            Remis en stock
                          </button>
                          <button
                            type="button"
                            className={cn(
                              'rounded-lg px-2.5 py-1.5 text-[12px] font-semibold',
                              mode === 'DAMAGED'
                                ? 'bg-red-600 text-white'
                                : 'border border-neutral-200 text-neutral-600 dark:border-neutral-600',
                            )}
                            onClick={() =>
                              setReturnModes((m) => ({ ...m, [key]: 'DAMAGED' }))
                            }
                          >
                            Endommagé
                          </button>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            ))}
          </div>
          <DialogFooter>
            <button
              type="button"
              className="inline-flex h-8 items-center rounded-lg border border-neutral-200 px-3 text-[13px] font-medium dark:border-neutral-700"
              onClick={() => setReturnDialog(null)}
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={returnSaving}
              onClick={() => void confirmReturns()}
              className="inline-flex h-8 items-center rounded-lg bg-neutral-900 px-3 text-[13px] font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
            >
              {returnSaving ? 'Enregistrement…' : 'Confirmer le retour'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet
        open={openOrder != null || (openId != null && detailLoading)}
        onOpenChange={(open) => {
          if (!open) {
            setOpenId(null)
            setSearchParams((prev) => {
              const next = new URLSearchParams(prev)
              next.delete('order')
              return next
            }, { replace: true })
          }
        }}
      >
        <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden bg-white p-0 sm:max-w-[480px] dark:bg-neutral-950 dark:text-neutral-100">
          {openOrder ? (
            <>
              <SheetHeader className="border-b border-neutral-100 pe-12 dark:border-neutral-800">
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle className="text-[16px]">{openOrder.customer}</SheetTitle>
                  <span className={cn('font-mono text-[12px]', dt.secondary)}>#{openOrder.id}</span>
                  <CellStatus
                    label={t(STATUS_KEY[openOrder.status])}
                    tone={STATUS_TONE[openOrder.status]}
                    value={openOrder.status}
                    options={statusOptions}
                    icon={openOrder.status === 'paid' ? 'check' : undefined}
                    onChange={(value) => void setStatus(openOrder.internalId, value as Status, 'drawer')}
                  />
                  {openOrder.status === 'stock' ? (
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
                        openOrder.confirmedAt
                          ? 'bg-blue-100 text-blue-900 dark:bg-blue-950/50 dark:text-blue-200'
                          : 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
                      )}
                    >
                      {openOrder.confirmedAt
                        ? t('orders.stockChipConfirmed')
                        : t('orders.stockChipUncalled')}
                    </span>
                  ) : null}
                  {manageApps &&
                  whOptions.length > 0 &&
                  (detail?.status === 'CONFIRMED' ||
                    detail?.status === 'PACKING' ||
                    detail?.status === 'READY_TO_SHIP') ? (
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-900 dark:text-sky-200">
                      <span>{t('orders.warehouse')} :</span>
                      <select
                        className="max-w-[220px] rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium dark:border-sky-800 dark:bg-sky-950/40"
                        disabled={whBusy}
                        value={
                          detail?.warehouse?.id ??
                          whOptions.find((o) => o.selected)?.warehouseId ??
                          ''
                        }
                        onChange={(e) => {
                          const warehouseId = e.target.value
                          if (!token || !detail || !warehouseId) return
                          const opt = whOptions.find((o) => o.warehouseId === warehouseId)
                          if (opt && !opt.ok) {
                            setWhError(
                              `Stock insuffisant sur ${opt.name} (dispo ${opt.available})`,
                            )
                            return
                          }
                          setWhBusy(true)
                          setWhError(null)
                          void changeOrderWarehouse(token, detail.id, warehouseId)
                            .then(async () => {
                              const [d, opts] = await Promise.all([
                                fetchOrderDetail(token, detail.id),
                                fetchOrderWarehouseOptions(token, detail.id),
                              ])
                              setDetail(d)
                              setWhOptions(opts.options)
                              setOrders((cur) =>
                                cur.map((item) =>
                                  item.internalId === detail.id
                                    ? {
                                        ...item,
                                        warehouseName: d.warehouse?.name ?? null,
                                      }
                                    : item,
                                ),
                              )
                            })
                            .catch((err: Error) => setWhError(err.message))
                            .finally(() => setWhBusy(false))
                        }}
                      >
                        {whOptions.map((o) => (
                          <option key={o.warehouseId} value={o.warehouseId} disabled={!o.ok && !o.selected}>
                            {o.name}
                            {o.ok ? ` · ${o.available} dispo` : ' · insuffisant'}
                            {o.externalLocationMissing ? ' · Emplacement boutique manquant' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : detail?.warehouse?.name || openOrder.warehouseName ? (
                    <span
                      className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 dark:bg-sky-950/40 dark:text-sky-200"
                      title={t('orders.warehouse')}
                    >
                      {detail?.warehouse?.name || openOrder.warehouseName}
                    </span>
                  ) : null}
                  {whError ? (
                    <span className="text-[11px] text-red-600">{whError}</span>
                  ) : null}
                  {detailLoading ? (
                    <span className="text-[11px] text-neutral-400">…</span>
                  ) : null}
                </div>
                <SheetDescription className="flex flex-wrap items-center gap-2">
                  <span>{dateLabel(openOrder)} · {openOrder.date}</span>
                  <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                    {openOrder.source}
                  </span>
                  {openOrder.externalChangedAt ? (
                    <span
                      className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
                      title={JSON.stringify(openOrder.externalChangeSummary ?? {})}
                    >
                      Modifiée sur la boutique
                    </span>
                  ) : null}
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 text-[13px]">
                <div className="rounded-xl border border-neutral-200 p-3 dark:border-white/10">
                  <div className={cn('text-[20px] font-semibold', dt.nums, dt.primary)}>{openOrder.phone}</div>
                  <div className="mt-2 flex gap-2">
                    <a href={`tel:+216${phoneDigits(openOrder.phone)}`} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-neutral-900 text-[13px] font-medium text-white dark:bg-neutral-100 dark:text-neutral-900">
                      <Phone className="size-3.5" />{t('orders.call')}
                    </a>
                    <a href={`https://wa.me/216${phoneDigits(openOrder.phone)}`} target="_blank" rel="noreferrer" className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-[13px] font-medium text-white hover:bg-emerald-700">
                      <MessageCircle className="size-3.5" />{t('orders.whatsapp')}
                    </a>
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[12px] text-neutral-500">{t('orders.location')}</div>
                  <div className="font-medium">{openOrder.city}</div>
                  <div className="text-neutral-500">{openOrder.address}</div>
                </div>

                <div className="rounded-xl border border-neutral-200 p-3 dark:border-white/10">
                  <div className="mb-2 text-[12px] font-medium text-neutral-500">
                    {t('orders.carrierSection')}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="block text-[11px] text-neutral-500">
                      {t('orders.carrier')}
                      <input
                        className="mt-1 h-8 w-full rounded-md border border-neutral-200 bg-transparent px-2 text-[13px] dark:border-white/10"
                        key={`c-${detail?.carrierUpdatedAt ?? openOrder.internalId}`}
                        defaultValue={
                          detail?.carrier ??
                          (openOrder.carrier !== '—' ? openOrder.carrier : '')
                        }
                        id={`carrier-name-${openOrder.internalId}`}
                        placeholder="ex. Colissimo"
                      />
                    </label>
                    <label className="block text-[11px] text-neutral-500">
                      {t('orders.trackingNumber')}
                      <input
                        className="mt-1 h-8 w-full rounded-md border border-neutral-200 bg-transparent px-2 text-[13px] dark:border-white/10"
                        key={`t-${detail?.carrierUpdatedAt ?? openOrder.internalId}`}
                        defaultValue={detail?.trackingNumber ?? openOrder.trackingNumber ?? ''}
                        id={`carrier-track-${openOrder.internalId}`}
                        placeholder="N° suivi"
                      />
                    </label>
                    <label className="block text-[11px] text-neutral-500 sm:col-span-2">
                      {t('orders.carrierStatusRaw')}
                      <input
                        className="mt-1 h-8 w-full rounded-md border border-neutral-200 bg-transparent px-2 text-[13px] dark:border-white/10"
                        key={`r-${detail?.carrierUpdatedAt ?? openOrder.internalId}`}
                        defaultValue={detail?.carrierStatusRaw ?? openOrder.carrierStatusRaw ?? ''}
                        id={`carrier-raw-${openOrder.internalId}`}
                        placeholder="Statut brut transporteur"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    className="mt-2 inline-flex h-8 items-center rounded-lg bg-neutral-900 px-3 text-[12px] font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
                    onClick={() => {
                      if (!token) return
                      const carrier = (
                        document.getElementById(
                          `carrier-name-${openOrder.internalId}`,
                        ) as HTMLInputElement | null
                      )?.value
                      const trackingNumber = (
                        document.getElementById(
                          `carrier-track-${openOrder.internalId}`,
                        ) as HTMLInputElement | null
                      )?.value
                      const carrierStatusRaw = (
                        document.getElementById(
                          `carrier-raw-${openOrder.internalId}`,
                        ) as HTMLInputElement | null
                      )?.value
                      void patchOrderCarrier(token, openOrder.internalId, {
                        carrier: carrier?.trim() || null,
                        trackingNumber: trackingNumber?.trim() || null,
                        carrierStatusRaw: carrierStatusRaw?.trim() || null,
                        applyStatusFromRaw: Boolean(carrierStatusRaw?.trim()),
                      })
                        .then((d) => {
                          setDetail(d)
                          setOrders((cur) =>
                            cur.map((item) =>
                              item.internalId === openOrder.internalId
                                ? {
                                    ...item,
                                    carrier: d.carrier?.trim() || '—',
                                    trackingNumber: d.trackingNumber ?? null,
                                    carrierStatusRaw: d.carrierStatusRaw ?? null,
                                    deliveryAttempts: d.deliveryAttempts ?? 0,
                                    status:
                                      (API_TO_UI_STATUS[d.status] as Status) || item.status,
                                  }
                                : item,
                            ),
                          )
                        })
                        .catch(() => undefined)
                    }}
                  >
                    {t('orders.carrierSave')}
                  </button>
                </div>

                <div>
                  <div className="mb-2 text-[12px] text-neutral-500">{t('orders.products')}</div>
                  <ul className="space-y-2">
                    {(detail?.lines?.length
                      ? detail.lines.map((line, i) => ({
                          name: line.title,
                          variant:
                            line.variantTitle &&
                            !/^default(\s*title)?$/i.test(line.variantTitle.trim())
                              ? line.variantTitle
                              : undefined,
                          qty: line.quantity,
                          price: moneyLabel(line.unitPrice, detail.currency).replace(
                            ` ${detail.currency}`,
                            '',
                          ),
                          imageUrl: line.imageUrl ?? undefined,
                          stock: stockPreview?.lines.find((l) => l.index === i),
                        }))
                      : openOrder.products
                          .filter((p) => p.name !== '…')
                          .map((p) => ({ ...p, stock: undefined }))
                    ).map((p, i) => {
                      const toneCls =
                        p.stock?.tone === 'green'
                          ? 'bg-emerald-500'
                          : p.stock?.tone === 'orange'
                            ? 'bg-amber-500'
                            : p.stock?.tone === 'red'
                              ? 'bg-red-500'
                              : 'bg-neutral-300'
                      return (
                        <li
                          key={`${p.name}-${i}`}
                          className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-2.5 py-2 dark:bg-white/[0.04]"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className={cn('size-2 shrink-0 rounded-full', toneCls)} />
                            <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-200/80 dark:bg-white/10">
                              {'imageUrl' in p && p.imageUrl ? (
                                <img src={p.imageUrl} alt="" className="size-full object-cover" />
                              ) : (
                                <span className="text-[10px] font-semibold text-neutral-400">
                                  {(p.name || '?').slice(0, 2).toUpperCase()}
                                </span>
                              )}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{p.name}</span>
                              <span className="text-[12px] text-neutral-500">
                                {p.variant && !/^default(\s*title)?$/i.test(p.variant.trim())
                                  ? `${p.variant} · `
                                  : ''}
                                ×{p.qty}
                                {p.stock?.available != null
                                  ? ` · dispo ${p.stock.available}`
                                  : p.stock?.label
                                    ? ` · ${p.stock.label}`
                                    : ''}
                              </span>
                            </span>
                          </span>
                          <span className={cn('font-medium', dt.nums)}>{p.price}</span>
                        </li>
                      )
                    })}
                  </ul>
                  {openOrder.status === 'stock' || stockPreview?.holdReason ? (
                    <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-300">
                      {stockPreview?.holdReason ??
                        (stockPreview?.willAwaitStock
                          ? 'Confirmer → Attente stock (insuffisant ou non lié).'
                          : 'En attente de stock')}
                    </p>
                  ) : stockPreview?.willAwaitStock ? (
                    <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-300">
                      Confirmer → Attente stock (insuffisant ou non lié).
                    </p>
                  ) : null}
                  <div className="mt-2 flex justify-between text-[13px]">
                    <span className="text-neutral-500">{t('orders.shippingFee')}</span>
                    <span className={dt.nums}>{openOrder.fee}</span>
                  </div>
                  <div className="mt-1 flex justify-between text-[14px] font-semibold">
                    <span>{t('orders.amount')}</span>
                    <span className={dt.nums}>{openOrder.total}</span>
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[12px] text-neutral-500">{t('orders.attempts')}</div>
                  {detail?.callbackAt ? (
                    <p className={cn('mb-2 text-[12px]', dt.secondary, dt.nums)}>
                      Prochain rappel · {new Date(detail.callbackAt).toLocaleString()}
                      {detail.callbackScheduledByName
                        ? ` · par ${detail.callbackScheduledByName}`
                        : ''}
                      {detail.attemptCount != null ? ` · ${detail.attemptCount} tent.` : ''}
                    </p>
                  ) : detail?.attemptCount != null && detail.attemptCount > 0 ? (
                    <p className={cn('mb-2 text-[12px]', dt.secondary, dt.nums)}>
                      {detail.attemptCount} tentative(s)
                    </p>
                  ) : null}
                  {openOrder.attempts.length === 0 ? (
                    <div className="text-neutral-400">—</div>
                  ) : (
                    <ul className="space-y-1.5">
                      {openOrder.attempts.map((a, i) => (
                        <li key={i} className="flex justify-between gap-2 text-[12px]">
                          <span>{a.at} · {a.agent}</span>
                          <span className="font-medium">{a.result}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-[12px] text-neutral-500">{t('orders.notes')}</label>
                  <textarea
                    value={drawerNotes}
                    onChange={(e) => setDrawerNotes(e.target.value)}
                    onBlur={() =>
                      setOrders((current) =>
                        current.map((item) =>
                          item.internalId === openOrder.internalId ? { ...item, notes: drawerNotes } : item,
                        ),
                      )
                    }
                    rows={3}
                    className="w-full resize-none rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px] outline-none focus:border-neutral-400 dark:border-white/10 dark:bg-white/[0.04]"
                  />
                </div>

                <label className="flex items-center gap-2 text-[12px] text-neutral-600 dark:text-neutral-300">
                  <input type="checkbox" checked={autoAdvance} onChange={(e) => setAutoAdvance(e.target.checked)} className="size-3.5 accent-neutral-900" />
                  {t('orders.autoAdvance')}
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-neutral-100 p-3 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      stockPreview?.willAwaitStock &&
                      !window.confirm(
                        'Stock insuffisant : la commande passera en Attente stock. Continuer ?',
                      )
                    ) {
                      return
                    }
                    void setStatus(openOrder.internalId, 'confirmed')
                    if (autoAdvance) advancePending(openOrder.internalId)
                  }}
                  className={cn(
                    'col-span-2 inline-flex h-11 items-center justify-center gap-1.5 rounded-xl text-[14px] font-semibold text-white',
                    stockPreview?.willAwaitStock
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-emerald-600 hover:bg-emerald-700',
                  )}
                >
                  <Check className="size-4" />
                  {t('orders.confirmAction')}
                  {stockPreview?.willAwaitStock ? ' · stock' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => { void setStatus(openOrder.internalId, 'rescheduled'); if (autoAdvance) advancePending(openOrder.internalId) }}
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-neutral-200 text-[13px] font-medium dark:border-white/10"
                >
                  {t('orders.rescheduleAction')}
                </button>
                <button
                  type="button"
                  onClick={() => { void setStatus(openOrder.internalId, 'cancelled'); if (autoAdvance) advancePending(openOrder.internalId) }}
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-red-200 text-[13px] font-medium text-red-700 dark:border-red-900 dark:text-red-300"
                >
                  {t('orders.cancelAction')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrders((current) =>
                      current.map((item) =>
                        item.internalId === openOrder.internalId
                          ? {
                              ...item,
                              attempts: [
                                ...item.attempts,
                                { at: new Date().toLocaleString(), agent: 'Vous', result: t('orders.noAnswer') },
                              ],
                            }
                          : item,
                      ),
                    )
                    if (autoAdvance) advancePending(openOrder.internalId)
                  }}
                  className="col-span-2 inline-flex h-10 items-center justify-center rounded-xl bg-neutral-100 text-[13px] font-medium dark:bg-white/10"
                >
                  {t('orders.noAnswer')}
                </button>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </section>
  )
}

function FilterSelect({
  ariaLabel,
  value,
  onChange,
  children,
}: {
  ariaLabel: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 max-w-[160px] shrink-0 rounded-lg border border-neutral-200 bg-white px-2.5 text-[12px] font-medium text-neutral-800 outline-none hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-100 dark:hover:bg-white/[0.08]"
    >
      {children}
    </select>
  )
}

function PagerBtn({ disabled, onClick, label, children }: { disabled: boolean; onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-8 items-center justify-center rounded-md border border-neutral-200 bg-white disabled:opacity-40 dark:border-white/10 dark:bg-[#242424]"
    >
      {children}
    </button>
  )
}

function BulkBtn({
  children,
  onClick,
  danger,
  disabled,
}: {
  children: ReactNode
  onClick?: () => void
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex h-8 items-center rounded-lg px-2.5 text-[12px] font-medium disabled:opacity-50',
        danger
          ? 'bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300'
          : 'border border-neutral-200 bg-white hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.04]',
      )}
    >
      {children}
    </button>
  )
}
