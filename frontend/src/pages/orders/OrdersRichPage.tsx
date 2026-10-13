import '@fontsource-variable/inter'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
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
import { cn } from '@/lib/utils'

type Status =
  | 'pending'
  | 'confirmed'
  | 'stock'
  | 'ready'
  | 'rescheduled'
  | 'shipped'
  | 'delivering'
  | 'delivered'
  | 'returnPending'
  | 'cancelled'
  | 'returnReceived'
  | 'paid'

type Stage = Status | 'all' | 'returns'
type Scope = 'all' | 'phone' | 'ref'
type DatePreset = 'all' | 'today' | '7d' | '30d'

type ProductLine = {
  name: string
  variant?: string
  qty: number
  price: string
}

type Attempt = {
  at: string
  agent: string
  result: string
}

type OrderRow = {
  id: string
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
  /** Présent si Shopify a modifié la commande après confirmation After Lead. */
  externalChangedAt?: string | null
  externalChangeSummary?: Record<string, unknown> | null
}

const LS_PAGE = 'orders.pageSize'
const LS_COLS = 'orders.visibleCols'
const PAGE_SIZES = [25, 50, 100] as const
const STORE_COUNT = 1

const ORDERS: OrderRow[] = [
  { id: '1087', customer: 'Hanen Dhaifallah', phone: '22 100 187', email: 'hanen.dhaifallah@example.com', city: 'Tunis', address: 'Avenue de la liberté', status: 'pending', total: '56.000 TND', fee: '7.000 TND', date: '12/10/2026 14:22', agoUnit: 'minutes', agoCount: 4, sort: 87, carrier: 'Livreur', brand: 'After Lead', source: 'Shopify', products: [{ name: 'Sérum vitamine C', variant: '30ml', qty: 1, price: '56.000' }], attempts: [], notes: '', createdBy: 'OM Dali' },
  { id: '1086', customer: 'Samira Boukaddia', phone: '24 100 186', email: 'samira.boukaddia@example.com', city: 'Ben Arous', address: 'Borj Cédria', status: 'pending', total: '112.000 TND', fee: '7.000 TND', date: '12/10/2026 14:08', agoUnit: 'minutes', agoCount: 18, sort: 86, carrier: 'Livreur', brand: 'After Lead', source: 'Shopify', products: [{ name: 'Crème hydratante', variant: '50ml', qty: 1, price: '56.000' }, { name: 'Sérum vitamine C', variant: '30ml', qty: 1, price: '56.000' }], attempts: [{ at: '12/10 13:50', agent: 'Sara', result: 'Pas de réponse' }], notes: '', createdBy: 'OM Dali' },
  { id: '1085', customer: 'Maher', phone: '21 100 185', email: 'maher@example.com', city: 'Ariana', address: 'Centre ville', status: 'pending', total: '56.000 TND', fee: '0.000 TND', date: '11/10/2026 20:10', agoUnit: 'hours', agoCount: 26, sort: 85, carrier: 'Livreur', brand: 'After Lead', source: 'Manuel', products: [{ name: 'Huile d’argan', qty: 1, price: '56.000' }], attempts: [], notes: 'Rappeler le soir', createdBy: 'OM Dali' },
  { id: '1084', customer: 'Jalebensaid', phone: '98 100 184', email: 'jalebensaid@example.com', city: 'Sfax', address: 'Route de Tunis', status: 'confirmed', total: '106.000 TND', fee: '7.000 TND', date: '11/10/2026 17:00', agoUnit: 'hours', agoCount: 9, sort: 84, carrier: 'Livreur', brand: 'After Lead', source: 'WooCommerce', products: [{ name: 'Kit visage', qty: 1, price: '99.000' }, { name: 'Échantillon', qty: 2, price: '3.500' }], attempts: [{ at: '11/10 16:40', agent: 'Amine', result: 'Confirmé' }], notes: '', createdBy: 'Sara' },
  { id: '1083', customer: 'Ali Bg', phone: '96 100 183', email: 'ali.bg@example.com', city: 'Tunis', address: 'Passage centre ville', status: 'stock', total: '56.000 TND', fee: '0.000 TND', date: '11/10/2026 12:00', agoUnit: 'hours', agoCount: 14, sort: 83, carrier: 'Livreur', brand: 'After Lead', source: 'Shopify', products: [{ name: 'Sérum vitamine C', variant: '30ml', qty: 1, price: '56.000' }], attempts: [], notes: '', createdBy: 'OM Dali' },
  { id: '1082', customer: 'Baya Selmi', phone: '52 100 182', email: 'baya.selmi@example.com', city: 'Nabeul', address: 'El Haouaria', status: 'cancelled', total: '0.000 TND', fee: '0.000 TND', date: '10/10/2026', agoUnit: 'days', agoCount: 1, sort: 82, carrier: 'Livreur', brand: 'After Lead', source: 'Manuel', products: [], attempts: [{ at: '10/10 11:00', agent: 'Sara', result: 'Annulé' }], notes: 'Doublon', createdBy: 'Sara' },
  { id: '1081', customer: 'Amel Belahmer', phone: '55 100 181', email: 'amel.belahmer@example.com', city: 'Sousse', address: 'Hammam Sousse', status: 'returnPending', total: '56.000 TND', fee: '7.000 TND', date: '10/10/2026', agoUnit: 'days', agoCount: 2, sort: 81, carrier: 'Livreur', brand: 'After Lead', source: 'Shopify', products: [{ name: 'Crème hydratante', qty: 1, price: '56.000' }], attempts: [], notes: '', createdBy: 'OM Dali' },
  { id: '1080', customer: 'Dalinda', phone: '22 100 180', email: 'dalinda@example.com', city: 'Ben Arous', address: 'Hammam Lif', status: 'ready', total: '56.000 TND', fee: '0.000 TND', date: '09/10/2026', agoUnit: 'days', agoCount: 2, sort: 80, carrier: 'Livreur', brand: 'After Lead', source: 'Shopify', products: [{ name: 'Sérum vitamine C', qty: 1, price: '56.000' }], attempts: [], notes: '', createdBy: 'Amine' },
  { id: '1079', customer: 'Dalinda', phone: '22 100 179', email: 'dalinda@example.com', city: 'Tunis', address: 'Place 14 janvier', status: 'returnReceived', total: '0.000 TND', fee: '0.000 TND', date: '09/10/2026', agoUnit: 'days', agoCount: 3, sort: 79, carrier: 'Livreur', brand: 'After Lead', source: 'WooCommerce', products: [{ name: 'Kit visage', qty: 1, price: '99.000' }], attempts: [], notes: '', createdBy: 'Sara' },
  { id: '1078', customer: 'Ali', phone: '24 100 178', email: 'ali@example.com', city: 'Sfax', address: 'Route Menzel Chaker', status: 'shipped', total: '56.000 TND', fee: '7.000 TND', date: '08/10/2026', agoUnit: 'days', agoCount: 3, sort: 78, carrier: 'Livreur', brand: 'After Lead', source: 'Shopify', products: [{ name: 'Huile d’argan', qty: 1, price: '56.000' }], attempts: [], notes: '', createdBy: 'OM Dali' },
  { id: '1077', customer: 'Amine', phone: '21 100 177', email: 'amine@example.com', city: 'Ariana', address: 'La Soukra', status: 'shipped', total: '56.000 TND', fee: '7.000 TND', date: '08/10/2026', agoUnit: 'days', agoCount: 4, sort: 77, carrier: 'Livreur', brand: 'After Lead', source: 'Shopify', products: [{ name: 'Sérum vitamine C', qty: 1, price: '56.000' }], attempts: [], notes: '', createdBy: 'Amine' },
  { id: '1076', customer: 'Saddam Thiith', phone: '98 100 176', email: 'saddam.thiith@example.com', city: 'Nabeul', address: 'Centre ville', status: 'delivering', total: '76.000 TND', fee: '7.000 TND', date: '07/10/2026', agoUnit: 'days', agoCount: 4, sort: 76, carrier: 'Livreur', brand: 'After Lead', source: 'Manuel', products: [{ name: 'Crème hydratante', qty: 1, price: '56.000' }, { name: 'Échantillon', qty: 1, price: '0.000' }], attempts: [], notes: '', createdBy: 'Sara' },
  { id: '1075', customer: 'Faten', phone: '96 100 175', email: 'faten@example.com', city: 'Sousse', address: 'Khzema', status: 'delivered', total: '56.000 TND', fee: '7.000 TND', date: '07/10/2026', agoUnit: 'days', agoCount: 5, sort: 75, carrier: 'Livreur', brand: 'After Lead', source: 'Shopify', products: [{ name: 'Sérum vitamine C', qty: 1, price: '56.000' }], attempts: [], notes: '', createdBy: 'OM Dali' },
  { id: '1069', customer: 'Anissa Terchichi', phone: '52 100 169', email: 'anissa.terchichi@example.com', city: 'Ben Arous', address: 'Ezzahra', status: 'rescheduled', total: '56.000 TND', fee: '7.000 TND', date: '06/10/2026', agoUnit: 'days', agoCount: 6, sort: 69, carrier: 'Livreur', brand: 'After Lead', source: 'WooCommerce', products: [{ name: 'Kit visage', qty: 1, price: '56.000' }], attempts: [{ at: '06/10 09:00', agent: 'Sara', result: 'Reporté' }], notes: 'Livrer samedi', createdBy: 'Sara' },
  { id: '1066', customer: 'Sihem', phone: '55 100 166', email: 'sihem@example.com', city: 'Tunis', address: 'Le Bardo', status: 'paid', total: '76.000 TND', fee: '0.000 TND', date: '04/10/2026', agoUnit: 'days', agoCount: 8, sort: 66, carrier: 'Livreur', brand: 'After Lead', source: 'Shopify', products: [{ name: 'Crème hydratante', qty: 1, price: '56.000' }, { name: 'Sérum vitamine C', qty: 1, price: '20.000' }], attempts: [], notes: '', createdBy: 'OM Dali' },
]

const STATUSES: Status[] = [
  'pending', 'confirmed', 'stock', 'ready', 'rescheduled', 'shipped',
  'delivering', 'delivered', 'paid', 'cancelled', 'returnPending', 'returnReceived',
]

const STEPS: Array<{ id: Stage; key: MessageKey }> = [
  { id: 'all', key: 'orders.all' },
  { id: 'pending', key: 'orders.pending' },
  { id: 'confirmed', key: 'orders.confirmed' },
  { id: 'stock', key: 'orders.stockShort' },
  { id: 'ready', key: 'orders.ready' },
  { id: 'rescheduled', key: 'orders.rescheduled' },
  { id: 'shipped', key: 'orders.shipped' },
  { id: 'delivering', key: 'orders.inDeliveryNow' },
  { id: 'delivered', key: 'orders.delivered' },
  { id: 'paid', key: 'orders.paidTab' },
  { id: 'cancelled', key: 'orders.cancelled' },
  { id: 'returns', key: 'orders.returns' },
]

const STATUS_KEY: Record<Status, MessageKey> = {
  pending: 'orders.pending',
  confirmed: 'orders.confirmedSingular',
  stock: 'orders.stockShort',
  ready: 'orders.ready',
  rescheduled: 'orders.rescheduledSingular',
  shipped: 'orders.shippedSingular',
  delivering: 'orders.inDeliveryNow',
  delivered: 'orders.deliveredSingular',
  returnPending: 'orders.returnPending',
  cancelled: 'orders.cancelledSingular',
  returnReceived: 'orders.returnReceived',
  paid: 'orders.paidSingular',
}

const STATUS_TONE: Record<Status, StatusTone> = {
  pending: 'amber',
  confirmed: 'blue',
  stock: 'violet',
  ready: 'indigo',
  rescheduled: 'orange',
  shipped: 'sky',
  delivering: 'cyan',
  delivered: 'green',
  returnPending: 'rose',
  cancelled: 'red',
  returnReceived: 'stone',
  paid: 'emerald',
}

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

function matchesStage(order: OrderRow, stage: Stage) {
  if (stage === 'all') return true
  if (stage === 'returns') return order.status === 'returnPending' || order.status === 'returnReceived'
  return order.status === stage
}

export function OrdersRichPage() {
  const { t, locale } = useI18n()
  const [orders, setOrders] = useState(ORDERS)
  const [query, setQuery] = useState('')
  const [stage, setStage] = useState<Stage>('all')
  const [scope, setScope] = useState<Scope>('all')
  const [city, setCity] = useState('all')
  const [source, setSource] = useState('all')
  const [datePreset, setDatePreset] = useState<DatePreset>('all')
  const [newestFirst, setNewestFirst] = useState(true)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [pageIndex, setPageIndex] = useState(0)
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(() => {
    const saved = readLs<number>(LS_PAGE, 25)
    return (PAGE_SIZES as readonly number[]).includes(saved) ? (saved as (typeof PAGE_SIZES)[number]) : 25
  })
  const [visibleCols, setVisibleCols] = useState<Set<ToggleColId>>(() => {
    const saved = readLs<ToggleColId[] | null>(LS_COLS, null)
    if (!saved?.length) return new Set(DEFAULT_VISIBLE)
    const valid = saved.filter((id) => TOGGLE_COLS.some((c) => c.id === id))
    // Ancienne clé ne listait que les colonnes optionnelles → fusionner avec les défauts
    if (!valid.includes('client')) return new Set([...DEFAULT_VISIBLE, ...valid])
    return valid.length > 0 ? new Set(valid) : new Set(DEFAULT_VISIBLE)
  })
  const [openId, setOpenId] = useState<string | null>(null)
  const [reloading, setReloading] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null)
  const [updatedAgo, setUpdatedAgo] = useState(0)
  const [autoAdvance, setAutoAdvance] = useState(true)
  const [drawerNotes, setDrawerNotes] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const tabScroll = useRef<HTMLDivElement>(null)
  const [tabEdges, setTabEdges] = useState({ start: false, end: true })
  const lastChecked = useRef<string | null>(null)
  const updatedAt = useRef(Date.now())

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

  const cities = useMemo(() => [...new Set(orders.map((o) => o.city))].sort((a, b) => a.localeCompare(b, 'fr')), [orders])
  const sources = useMemo(() => [...new Set(orders.map((o) => o.source))].sort((a, b) => a.localeCompare(b, 'fr')), [orders])

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = orders.filter((order) => {
      if (!matchesStage(order, stage)) return false
      if (city !== 'all' && order.city !== city) return false
      if (source !== 'all' && order.source !== source) return false
      if (datePreset === 'today' && order.agoUnit !== 'minutes' && !(order.agoUnit === 'hours' && order.agoCount < 24)) return false
      if (datePreset === '7d' && order.agoUnit === 'days' && order.agoCount > 7) return false
      if (datePreset === '30d' && order.agoUnit === 'days' && order.agoCount > 30) return false
      if (!needle) return true
      const phone = phoneDigits(order.phone)
      if (scope === 'phone') return phone.includes(needle.replace(/\D/g, '')) || order.phone.toLowerCase().includes(needle)
      if (scope === 'ref') return order.id.includes(needle.replace('#', ''))
      return [order.id, order.customer, order.phone, phone, order.city, order.address, ...order.products.map((p) => p.name)]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
    filtered.sort((a, b) => (newestFirst ? b.sort - a.sort : a.sort - b.sort))
    return filtered
  }, [city, datePreset, newestFirst, orders, query, scope, source, stage])

  const stageCounts = useMemo(() => {
    const counts: Record<Stage, number> = {
      all: orders.length,
      pending: 0,
      confirmed: 0,
      stock: 0,
      ready: 0,
      rescheduled: 0,
      shipped: 0,
      delivering: 0,
      delivered: 0,
      returnPending: 0,
      cancelled: 0,
      returnReceived: 0,
      paid: 0,
      returns: 0,
    }
    for (const order of orders) {
      counts[order.status] += 1
      if (order.status === 'returnPending' || order.status === 'returnReceived') counts.returns += 1
    }
    return counts
  }, [orders])

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const page = Math.min(pageIndex, pageCount - 1)
  const pageRows = rows.slice(page * pageSize, page * pageSize + pageSize)
  const rangeFrom = rows.length === 0 ? 0 : page * pageSize + 1
  const rangeTo = page * pageSize + pageRows.length
  const visibleIds = pageRows.map((o) => o.id)
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id))
  const openOrder = openId ? orders.find((o) => o.id === openId) ?? null : null
  const statusOptions = STATUSES.map((status) => ({ value: status, label: t(STATUS_KEY[status]) }))
  const filterChips: Array<{ id: string; label: string; clear: () => void }> = []
  if (city !== 'all') filterChips.push({ id: 'city', label: city, clear: () => setCity('all') })
  if (source !== 'all') filterChips.push({ id: 'source', label: source, clear: () => setSource('all') })
  if (datePreset !== 'all') {
    const dateLabel =
      datePreset === 'today' ? t('orders.dateToday') : datePreset === '7d' ? t('orders.date7') : t('orders.date30')
    filterChips.push({ id: 'date', label: dateLabel, clear: () => setDatePreset('all') })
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
        const ids = pageRows.map((o) => o.id)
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

  function setStatus(id: string, status: Status) {
    setOrders((current) => current.map((item) => (item.id === id ? { ...item, status } : item)))
  }

  function setBulkStatus(status: Status) {
    setOrders((current) => current.map((item) => (selected.has(item.id) ? { ...item, status } : item)))
    setSelected(new Set())
  }

  function reload() {
    if (reloading) return
    setReloading(true)
    window.setTimeout(() => {
      setOrders(ORDERS)
      setSelected(new Set())
      setReloading(false)
      updatedAt.current = Date.now()
      setUpdatedAgo(0)
    }, 500)
  }

  function removeIds(ids: string[]) {
    const drop = new Set(ids)
    setOrders((current) => current.filter((item) => !drop.has(item.id)))
    setSelected((current) => {
      const next = new Set(current)
      for (const id of ids) next.delete(id)
      return next
    })
    if (openId && drop.has(openId)) setOpenId(null)
    setPendingDelete(null)
  }

  function duplicate(order: OrderRow) {
    setOrders((current) => {
      const taken = new Set(current.map((item) => item.id))
      let id = `${order.id}b`
      while (taken.has(id)) id += 'b'
      return [{ ...order, id, sort: order.sort + 0.01 }, ...current]
    })
  }

  function dateLabel(order: OrderRow) {
    if (order.agoUnit === 'days' && order.agoCount > 7) return shortDate(order.date, locale)
    if (order.agoUnit === 'minutes') return t('orders.agoShortMin', { count: order.agoCount })
    if (order.agoUnit === 'hours') return t('orders.agoShortHour', { count: order.agoCount })
    return t('orders.agoShortDay', { count: order.agoCount })
  }

  function isUrgent(order: OrderRow) {
    return order.status === 'pending' && ((order.agoUnit === 'hours' && order.agoCount >= 24) || order.agoUnit === 'days')
  }

  function navigateOrder(delta: number) {
    if (!openId) return
    const index = rows.findIndex((o) => o.id === openId)
    if (index < 0) return
    const next = rows[index + delta]
    if (next) {
      setOpenId(next.id)
      setDrawerNotes(next.notes)
    }
  }

  function advancePending(fromId: string) {
    const pending = rows.filter((o) => o.status === 'pending' && o.id !== fromId)
    if (pending[0]) {
      setOpenId(pending[0].id)
      setDrawerNotes(pending[0].notes)
    } else setOpenId(null)
  }

  function openOrderDrawer(id: string) {
    const order = orders.find((o) => o.id === id)
    setOpenId(id)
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
      const current = orders.find((o) => o.id === openId)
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
        setStatus(current.id, 'confirmed')
        if (autoAdvance) advancePending(current.id)
      } else if (event.key === 'a' || event.key === 'A') {
        event.preventDefault()
        setStatus(current.id, 'cancelled')
        if (autoAdvance) advancePending(current.id)
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault()
        setStatus(current.id, 'rescheduled')
        if (autoAdvance) advancePending(current.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <section className={cn('relative min-h-full bg-[#f7f7f7] px-4 py-3 antialiased dark:bg-[#1a1a1a]', dt.primary)} style={dtFont}>
      {/* Top actions */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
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
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-neutral-900 px-3 text-[13px] font-medium text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
          >
            <Plus className="size-3.5" />
            {t('orders.create')}
          </button>
        </div>
      </div>

      <div className={cn('overflow-hidden rounded-xl border shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-none', dt.headerLine, dt.surface)}>
        {/* Tabs */}
        <div className="relative border-b border-neutral-200 dark:border-white/[0.08]">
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
                  onClick={() => { setStage(step.id); setPageIndex(0) }}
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

        {/* Toolbar */}
        <div className="flex flex-col gap-2 border-b border-neutral-200 px-3 py-2.5 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-neutral-200 bg-[#fafafa] px-2.5 focus-within:border-neutral-300 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:bg-white/[0.06]">
              <Search className="size-3.5 shrink-0 text-neutral-400" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPageIndex(0) }}
                placeholder={t('orders.searchClient')}
                className="w-full bg-transparent text-[13px] outline-none placeholder:text-neutral-400"
              />
              <kbd className="hidden rounded border border-neutral-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-neutral-400 sm:inline dark:border-white/10 dark:bg-transparent">⌘K</kbd>
            </label>
            <FilterSelect ariaLabel={t('orders.searchScope')} value={scope} onChange={(v) => { setScope(v as Scope); setPageIndex(0) }}>
              <option value="all">{t('orders.searchScopeAll')}</option>
              <option value="phone">{t('orders.searchPhone')}</option>
              <option value="ref">{t('orders.searchRef')}</option>
            </FilterSelect>
            <FilterSelect ariaLabel={t('orders.filterCity')} value={city} onChange={(v) => { setCity(v); setPageIndex(0) }}>
              <option value="all">{t('orders.allCities')}</option>
              {cities.map((name) => <option key={name} value={name}>{name}</option>)}
            </FilterSelect>
            <FilterSelect ariaLabel={t('orders.filterSource')} value={source} onChange={(v) => { setSource(v); setPageIndex(0) }}>
              <option value="all">{t('orders.filterSource')}</option>
              {sources.map((name) => <option key={name} value={name}>{name}</option>)}
            </FilterSelect>
            <FilterSelect ariaLabel={t('orders.filterDate')} value={datePreset} onChange={(v) => { setDatePreset(v as DatePreset); setPageIndex(0) }}>
              <option value="all">{t('orders.filterDate')}</option>
              <option value="today">{t('orders.dateToday')}</option>
              <option value="7d">{t('orders.date7')}</option>
              <option value="30d">{t('orders.date30')}</option>
            </FilterSelect>
            <FilterSelect ariaLabel={t('orders.sortUpdated')} value={newestFirst ? 'new' : 'old'} onChange={(v) => setNewestFirst(v === 'new')}>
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

        <DataTable
          bare
          columns={columns}
          label={t('nav.orders')}
          loading={reloading}
          isEmpty={!reloading && pageRows.length === 0}
          empty={t('orders.emptyTab')}
          footer={
            <div className={cn('flex flex-wrap items-center justify-between gap-3 text-[13px]', dt.secondary)}>
              <label className="inline-flex items-center gap-2">
                <span className="text-[12px]">{t('orders.perPage')}</span>
                <select
                  aria-label={t('orders.perPage')}
                  value={pageSize}
                  onChange={(e) => { setPageSize(Number(e.target.value) as (typeof PAGE_SIZES)[number]); setPageIndex(0) }}
                  className="h-8 rounded-md border border-neutral-200 bg-white px-2 text-[12px] font-medium dark:border-white/10 dark:bg-[#242424]"
                >
                  {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
              <div className="flex items-center gap-1.5">
                <span className={cn('me-2 text-[12px]', dt.nums)}>
                  {t('orders.rangeOf', { from: rangeFrom, to: rangeTo, total: rows.length })}
                </span>
                <PagerBtn disabled={page <= 0} onClick={() => setPageIndex(page - 1)} label={t('common.previous')}>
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
                      onClick={() => setPageIndex(item)}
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
                <PagerBtn disabled={page >= pageCount - 1} onClick={() => setPageIndex(page + 1)} label={t('common.next')}>
                  <ChevronRight className="size-4" />
                </PagerBtn>
              </div>
            </div>
          }
        >
          {pageRows.map((order) => {
            const money = splitMoney(order.total)
            const extra = Math.max(0, order.products.length - 1)
            return (
              <DataTableRow key={order.id} selected={selected.has(order.id)} onOpen={() => openOrderDrawer(order.id)}>
                <DataTableCell sticky stickyLeft={0}>
                  <input
                    type="checkbox"
                    checked={selected.has(order.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => toggleOne(order.id, e.nativeEvent instanceof MouseEvent ? e.nativeEvent.shiftKey : false)}
                    aria-label={order.id}
                    className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                  />
                </DataTableCell>
                {activeCols.map((col) => (
                  <DataTableCell key={col.id} align={col.align} sticky={col.sticky} stickyLeft={col.sticky ? 40 : undefined}>
                    {col.id === 'client' ? (
                      <button type="button" onClick={() => openOrderDrawer(order.id)} className="flex min-w-0 max-w-full items-center gap-2.5 text-start">
                        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-[10px] font-semibold text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                          {initials(order.customer)}
                        </span>
                        <span className="min-w-0">
                          <span className={cn('block text-[14px] leading-5 font-medium', dt.truncate, dt.primary)} title={order.customer}>
                            {order.customer}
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
                              {order.products.map((p, i) => (
                                <li key={`${p.name}-${i}`} className="flex items-center gap-2.5">
                                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-[10px] font-semibold text-neutral-500 dark:bg-white/10">
                                    {p.name.slice(0, 2).toUpperCase()}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className={cn('block text-[13px] font-medium', dt.truncate, dt.primary)}>{p.name}</span>
                                    <span className={cn('block text-[12px]', dt.secondary)}>
                                      {p.variant ? `${p.variant} · ` : ''}×{p.qty}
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
                        {order.products.length ? order.products.map((p) => p.name).join(', ') : '—'}
                      </span>
                    ) : col.id === 'status' ? (
                      <CellStatus
                        label={t(STATUS_KEY[order.status])}
                        tone={STATUS_TONE[order.status]}
                        value={order.status}
                        options={statusOptions}
                        icon={order.status === 'paid' ? 'check' : undefined}
                        onChange={(value) => setStatus(order.id, value as Status)}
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
                      <DropdownMenuItem onSelect={() => openOrderDrawer(order.id)}>{t('orders.view')}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setStatus(order.id, 'confirmed')}>{t('orders.confirmAction')}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setStatus(order.id, 'cancelled')}>{t('orders.cancelAction')}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setStatus(order.id, 'rescheduled')}>{t('orders.rescheduleAction')}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <a href={`tel:+216${phoneDigits(order.phone)}`}><Phone className="size-3.5" />{t('orders.call')}</a>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <a href={`https://wa.me/216${phoneDigits(order.phone)}`} target="_blank" rel="noreferrer">
                          <MessageCircle className="size-3.5" />{t('orders.whatsapp')}
                        </a>
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => duplicate(order)}>{t('orders.duplicate')}</DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => setPendingDelete([order.id])}>
                        {t('orders.remove')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </DataTableCell>
              </DataTableRow>
            )
          })}
        </DataTable>
      </div>

      {/* Bulk bar */}
      {selected.size > 0 ? (
        <div className="sticky bottom-3 z-30 mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white/95 px-3 py-2 shadow-lg backdrop-blur dark:border-white/10 dark:bg-[#242424]/95">
          <span className={cn('me-1 text-[13px] font-medium', dt.primary, dt.nums)}>
            {t('orders.selectedCount', { count: selected.size })}
          </span>
          <BulkBtn onClick={() => setBulkStatus('confirmed')}>{t('orders.confirmAction')}</BulkBtn>
          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-[12px] font-medium dark:border-white/10 dark:bg-white/[0.04]">
              {t('orders.bulkChangeStatus')}
              <ChevronDown className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {STATUSES.map((s) => (
                <DropdownMenuItem key={s} onSelect={() => setBulkStatus(s)}>{t(STATUS_KEY[s])}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <BulkBtn>{t('orders.bulkAssign')}</BulkBtn>
          <BulkBtn>{t('orders.export')}</BulkBtn>
          <BulkBtn>{t('orders.bulkPrint')}</BulkBtn>
          <BulkBtn danger onClick={() => setPendingDelete([...selected])}>{t('orders.remove')}</BulkBtn>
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
                : t('orders.deleteBody', { id: pendingDelete?.[0] ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <button type="button" onClick={() => setPendingDelete(null)} className="inline-flex h-8 items-center rounded-lg border border-neutral-200 px-3 text-[13px] font-medium dark:border-neutral-700">
              {t('common.cancel')}
            </button>
            <button type="button" onClick={() => pendingDelete && removeIds(pendingDelete)} className="inline-flex h-8 items-center rounded-lg bg-red-600 px-3 text-[13px] font-medium text-white hover:bg-red-700">
              {t('orders.deleteConfirm')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={openOrder != null} onOpenChange={(open) => { if (!open) setOpenId(null) }}>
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
                    onChange={(value) => setStatus(openOrder.id, value as Status)}
                  />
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
                      Modifiée sur Shopify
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

                <div>
                  <div className="mb-2 text-[12px] text-neutral-500">{t('orders.products')}</div>
                  <ul className="space-y-2">
                    {openOrder.products.map((p, i) => (
                      <li key={`${p.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-2.5 py-2 dark:bg-white/[0.04]">
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{p.name}</span>
                          <span className="text-[12px] text-neutral-500">{p.variant ? `${p.variant} · ` : ''}×{p.qty}</span>
                        </span>
                        <span className={cn('font-medium', dt.nums)}>{p.price}</span>
                      </li>
                    ))}
                  </ul>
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
                        current.map((item) => (item.id === openOrder.id ? { ...item, notes: drawerNotes } : item)),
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
                  onClick={() => { setStatus(openOrder.id, 'confirmed'); if (autoAdvance) advancePending(openOrder.id) }}
                  className="col-span-2 inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-[14px] font-semibold text-white hover:bg-emerald-700"
                >
                  <Check className="size-4" />
                  {t('orders.confirmAction')}
                </button>
                <button
                  type="button"
                  onClick={() => { setStatus(openOrder.id, 'rescheduled'); if (autoAdvance) advancePending(openOrder.id) }}
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-neutral-200 text-[13px] font-medium dark:border-white/10"
                >
                  {t('orders.rescheduleAction')}
                </button>
                <button
                  type="button"
                  onClick={() => { setStatus(openOrder.id, 'cancelled'); if (autoAdvance) advancePending(openOrder.id) }}
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-red-200 text-[13px] font-medium text-red-700 dark:border-red-900 dark:text-red-300"
                >
                  {t('orders.cancelAction')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrders((current) =>
                      current.map((item) =>
                        item.id === openOrder.id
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
                    if (autoAdvance) advancePending(openOrder.id)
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

function BulkBtn({ children, onClick, danger }: { children: ReactNode; onClick?: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center rounded-lg px-2.5 text-[12px] font-medium',
        danger
          ? 'bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300'
          : 'border border-neutral-200 bg-white hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.04]',
      )}
    >
      {children}
    </button>
  )
}
