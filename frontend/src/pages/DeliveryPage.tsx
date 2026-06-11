import {
  CalendarClock,
  ChevronDown,
  Clock,
  Loader2,
  PackageCheck,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ErpPageLoadingCard, PageLogoLoader } from '@/components/shared/after-lead-loading'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SkeletonText } from '@/components/ui/Skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ApiError } from '@/lib/api'
import { getActiveShopifyShopDomain, setActiveShopifyShopDomain } from '@/lib/active-shopify-shop'
import {
  cancelPackPickOrder,
  handPackPickToCarrier,
  loadAllPackPickOrders,
  markPackPickDelivered,
  markPackPickDeliveryFailed,
  markPackPickOutForDelivery,
  markPackPickReadyForPickup,
  schedulePackPickDelivery,
  type PackPickOrder,
} from '@/lib/pack-pick-api'
import {
  listShopifyStores,
  upsertCodConfirmation,
  type CodInternalDeliveryStatus,
  type CodConfirmationStatus,
  type ShopifyStore,
} from '@/lib/shopify-api'
import { getShopifyStoresSessionCache, setShopifyStoresSessionCache } from '@/lib/shopify-stores-session-cache'
import {
  getDriverDeliveryOrdersFromLocalStorage,
  getDriverDeliveryOrdersSession,
  hydrateDeliveryPackPickQueues,
  invalidateDeliveryPackPickCache,
  invalidateDriverDeliveryCache,
  persistDeliveryPackPickQueues,
  persistDriverDeliveryOrders,
} from '@/lib/delivery-pack-pick-cache'
import {
  deliveryReasonsCacheKey,
  hydrateDeliveryReasons,
  invalidateDeliveryReasonsCache,
  persistDeliveryReasons,
} from '@/lib/delivery-reasons-cache'
import { isDriverMode } from '@/lib/user-utils'
import {
  createDeliveryReason,
  deleteDeliveryReason,
  listDeliveryReasons,
  updateDeliveryReason,
  type DeliveryFailureReason,
} from '@/lib/delivery-reasons-api'
import {
  academyPrimarySolidButtonClass,
  academySuccessInternalMenuDelivered,
  academySuccessInternalTriggerDelivered,
} from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const dtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

function padTimePart(n: number): string {
  return String(n).padStart(2, '0')
}

function toDatetimeLocalValue(d: Date): string {
  return `${d.getFullYear()}-${padTimePart(d.getMonth() + 1)}-${padTimePart(d.getDate())}T${padTimePart(d.getHours())}:${padTimePart(d.getMinutes())}`
}

function defaultDeliveryDatetimeLocal(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(10, 0, 0, 0)
  return toDatetimeLocalValue(d)
}

/** Libellés affichage (y compris statuts legacy non proposés dans le menu). */
const INTERNAL_STATUS_LABEL: Record<CodInternalDeliveryStatus, string> = {
  pending: 'À préparer',
  scheduled: 'Planifiée',
  out_for_delivery: 'En cours',
  delivered: 'Livré',
  returned: 'Retour',
  cancelled: 'Annulé',
  failed: 'Échec',
}

const INTERNAL_STATUS_OPTIONS: Array<{ value: CodInternalDeliveryStatus; label: string }> = [
  { value: 'pending', label: INTERNAL_STATUS_LABEL.pending },
  { value: 'scheduled', label: INTERNAL_STATUS_LABEL.scheduled },
  { value: 'out_for_delivery', label: INTERNAL_STATUS_LABEL.out_for_delivery },
  { value: 'delivered', label: INTERNAL_STATUS_LABEL.delivered },
  { value: 'returned', label: INTERNAL_STATUS_LABEL.returned },
]

/** Options du menu statut livraison (sans Annulé — utiliser Retour). */
const DELIVERY_STATUS_SELECT_OPTIONS = INTERNAL_STATUS_OPTIONS.filter(
  (option) => option.value !== 'cancelled',
)

const DRIVER_STATUS_OPTIONS = DELIVERY_STATUS_SELECT_OPTIONS.filter(
  (option) => option.value !== 'pending',
)

/** Livreur : actions autorisées seulement après emballage + assignation. */
function driverMayChangeDeliveryStatus(row: PackPickOrder): boolean {
  return row.status === 'ASSIGNED' || row.status === 'OUT_FOR_DELIVERY'
}

function driverDeliveryStatusOptions(row: PackPickOrder): typeof DRIVER_STATUS_OPTIONS {
  return DRIVER_STATUS_OPTIONS.filter((opt) => {
    if (opt.value === 'delivered') return row.status === 'OUT_FOR_DELIVERY'
    if (opt.value === 'out_for_delivery') return row.status === 'ASSIGNED'
    return true
  })
}

const DELIVERY_STATUS_MENU_CONTENT_CLASS =
  'min-w-[184px] rounded-xl border border-slate-200/80 bg-white/90 p-1 text-xs shadow-xl backdrop-blur-sm data-[state=open]:slide-in-from-top-1 dark:border-border dark:bg-card/95'

const DELIVERY_STATUS_MENU_ITEM_BASE =
  'mb-0.5 rounded-md border px-1.5 py-1 text-[11px] font-medium transition-all duration-200 ease-out hover:-translate-y-px hover:shadow-sm focus:-translate-y-px focus:shadow-sm last:mb-0'

type DriverReasonAction = { row: PackPickOrder }

type AdminReasonAction = { row: PackPickOrder }

type DeliveryFailureAction = { row: PackPickOrder }

function formatReturnDeliveryNotes(reason: string): string {
  return `Retour - ${reason.trim()}`
}

const INTERNAL_QUEUE_COL_COUNT = 11
const EXTERNAL_QUEUE_COL_COUNT = 8
const DRIVER_QUEUE_COL_COUNT = 8

function DeliveryQueueEmptyRow({
  colSpan,
  title,
  description,
}: {
  colSpan: number
  title: string
  description?: string
}) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className="py-10 text-center align-middle">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description ? (
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">{description}</p>
        ) : null}
      </TableCell>
    </TableRow>
  )
}

type DeliveryScheduleAction = { row: PackPickOrder }

const INTERNAL_DELIVERY_STATUS_MENU_ITEM: Record<CodInternalDeliveryStatus, string> = {
  pending: cn(
    'border-amber-200/80 bg-amber-200/70 text-amber-950 hover:bg-amber-200',
    'dark:border-amber-900/45 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/55',
  ),
  scheduled: cn(
    'border-violet-200/80 bg-violet-200/70 text-violet-950 hover:bg-violet-200',
    'dark:border-violet-900/45 dark:bg-violet-950/40 dark:text-violet-100 dark:hover:bg-violet-950/55',
  ),
  out_for_delivery: cn(
    'border-blue-200/80 bg-blue-200/70 text-blue-950 hover:bg-blue-200',
    'dark:border-blue-900/45 dark:bg-blue-950/40 dark:text-blue-100 dark:hover:bg-blue-950/55',
  ),
  delivered: academySuccessInternalMenuDelivered,
  returned: cn(
    'border-orange-200/80 bg-orange-200/70 text-orange-950 hover:bg-orange-200',
    'dark:border-orange-900/45 dark:bg-orange-950/40 dark:text-orange-100 dark:hover:bg-orange-950/55',
  ),
  cancelled: cn(
    'border-slate-200/90 bg-slate-200/80 text-slate-950 hover:bg-slate-200',
    'dark:border-slate-800/70 dark:bg-slate-900/60 dark:text-slate-100 dark:hover:bg-slate-900/80',
  ),
  failed: cn(
    'border-rose-200/80 bg-rose-200/70 text-rose-950 hover:bg-rose-200',
    'dark:border-rose-900/45 dark:bg-rose-950/40 dark:text-rose-100 dark:hover:bg-rose-950/55',
  ),
}

const INTERNAL_DELIVERY_STATUS_TRIGGER: Record<CodInternalDeliveryStatus, string> = {
  pending: cn(
    'border-l-[3px] border-l-amber-500 bg-amber-50/90 text-amber-950 dark:border-l-amber-400 dark:bg-amber-950/30 dark:text-amber-50',
  ),
  scheduled: cn(
    'border-l-[3px] border-l-violet-600 bg-violet-50/90 text-violet-950 dark:border-l-violet-400 dark:bg-violet-950/35 dark:text-violet-50',
  ),
  out_for_delivery: cn(
    'border-l-[3px] border-l-blue-600 bg-blue-50/90 text-blue-950 dark:border-l-blue-400 dark:bg-blue-950/35 dark:text-blue-50',
  ),
  delivered: academySuccessInternalTriggerDelivered,
  returned: cn(
    'border-l-[3px] border-l-red-600 bg-red-50/90 text-red-950 dark:border-l-red-400 dark:bg-red-950/35 dark:text-red-50',
  ),
  cancelled: cn(
    'border-l-[3px] border-l-slate-500 bg-slate-50/90 text-slate-950 dark:border-l-slate-400 dark:bg-slate-950/35 dark:text-slate-50',
  ),
  failed: cn(
    'border-l-[3px] border-l-red-600 bg-red-50/90 text-red-950 dark:border-l-red-400 dark:bg-red-950/35 dark:text-red-50',
  ),
}

function internalStatusLabel(s: CodInternalDeliveryStatus | null | undefined): string {
  if (!s) return INTERNAL_STATUS_LABEL.pending
  return INTERNAL_STATUS_LABEL[s] ?? s
}

function numericShopifyOrderId(row: PackPickOrder): number | null {
  const raw = row.order.sourceOrderId?.trim()
  if (!raw) return null
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) ? n : null
}

function packRowMatchesHighlight(row: PackPickOrder, highlight: number | null): boolean {
  if (highlight == null) return false
  const sid = numericShopifyOrderId(row)
  if (sid === highlight) return true
  const numPart = row.order.sourceOrderNumber?.replace(/\D/g, '') ?? ''
  if (numPart) {
    const n = Number.parseInt(numPart, 10)
    if (Number.isFinite(n) && n === highlight) return true
  }
  return false
}

function deliveryRowDomId(row: PackPickOrder): string {
  const n = numericShopifyOrderId(row)
  return n != null ? `delivery-row-${n}` : `delivery-row-pack-${row.id}`
}

const DELIVERY_TOOLBAR_MENU_CONTENT_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 text-popover-foreground shadow-xl backdrop-blur-sm dark:border-border dark:bg-popover dark:shadow-2xl'

function deliveryToolbarShopTriggerClass(disabled: boolean): string {
  return cn(
    'inline-flex h-9 min-w-[180px] max-w-[260px] items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    disabled && 'pointer-events-none opacity-50',
  )
}

function shopDisplayLabel(domain: string | null, list: ShopifyStore[]): string {
  if (!domain) return 'Choisir une boutique…'
  const row = list.find((s) => s.shopDomain === domain)
  return row?.storeName?.trim() || domain.split('.')[0]
}

function packOrderNumber(row: PackPickOrder): string {
  return row.order.sourceOrderNumber || row.order.sourceOrderId || row.order.id
}

function packAddressLabel(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return '—'
  const o = raw as Record<string, unknown>
  return [o.address1, o.address2, o.city, o.province, o.zip, o.country]
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean)
    .join(', ') || '—'
}

function packLineItemsLabel(raw: unknown): string {
  if (!Array.isArray(raw) || raw.length === 0) return '—'
  const first = raw[0] as Record<string, unknown>
  const title = String(first.title ?? first.name ?? 'Produit')
  const quantity = Number(first.quantity ?? 1)
  const extra = raw.length - 1
  return `${title}${Number.isFinite(quantity) ? ` x${quantity}` : ''}${extra > 0 ? ` +${extra}` : ''}`
}

function packDeliveryStatus(row: PackPickOrder): CodInternalDeliveryStatus {
  const fromCod = row.codConfirmation?.internalDeliveryStatus as CodInternalDeliveryStatus | undefined
  if (fromCod === 'returned' || fromCod === 'cancelled') return fromCod
  if (row.scheduledDeliveryAt || row.codConfirmation?.scheduledDeliveryAt) return 'scheduled'
  if (row.status === 'DELIVERED') return 'delivered'
  if (row.status === 'CANCELLED') return 'cancelled'
  if (row.status === 'OUT_FOR_DELIVERY') return 'out_for_delivery'
  if (row.status === 'ASSIGNED') {
    if (fromCod === 'scheduled' || fromCod === 'out_for_delivery') return fromCod
    return 'scheduled'
  }
  if (row.status === 'PENDING_PACK' || row.status === 'PACKED') return 'pending'
  if (fromCod && INTERNAL_STATUS_OPTIONS.some((o) => o.value === fromCod)) return fromCod
  return 'pending'
}

function CodAvailabilityCell({ row }: { row: PackPickOrder }) {
  const conf = row.codConfirmation
  const plannedAt = row.scheduledDeliveryAt || conf?.scheduledDeliveryAt
  const from = conf?.deliveryAvailableFrom?.trim()
  const to = conf?.deliveryAvailableTo?.trim()
  const note = conf?.deliveryAvailableNote?.trim()
  const hasRange = Boolean(from && to)
  if (!plannedAt && !hasRange && !note) {
    return <span className="text-[11px] opacity-70">—</span>
  }
  return (
    <div className="space-y-1.5 leading-snug">
      {plannedAt ? (
        <div className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-violet-200/80 bg-violet-50 px-2 py-1 text-violet-950 shadow-xs dark:border-violet-900/45 dark:bg-violet-950/30 dark:text-violet-100">
          <CalendarClock className="size-3.5 shrink-0 opacity-85" aria-hidden />
          <span className="min-w-0 leading-tight">
            <span className="block text-[10px] font-semibold uppercase tracking-wide opacity-75">Planifiée</span>
            <span className="block truncate text-[11px] font-semibold tabular-nums">
              {dtf.format(new Date(plannedAt))}
            </span>
          </span>
        </div>
      ) : null}
      {hasRange ? (
        <p className="text-xs font-semibold text-foreground">
          <Clock className="mr-1 inline size-3.5 align-text-bottom opacity-85" aria-hidden />
          Dispo client : {from} – {to}
        </p>
      ) : null}
      {note ? (
        <p className="text-[11px] text-muted-foreground">
          <span className="font-medium text-foreground">Note :</span> {note}
        </p>
      ) : null}
    </div>
  )
}

export function DeliveryPage() {
  const { token, user } = useAuth()
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const {
    isReady: fulfillmentNavReady,
    showDeliveryPage,
    hasConnectedStore,
    deliveryDropdownOptions,
  } = useFulfillmentNavigation()
  const showInternalQueue = deliveryDropdownOptions.includes('internal')
  const showExternalQueue = deliveryDropdownOptions.includes('externe')
  const driverView = isDriverMode(user)
  const [searchParams] = useSearchParams()
  const highlightOrderId = useMemo(() => {
    const raw = searchParams.get('order')?.trim()
    if (!raw) return null
    const n = Number.parseInt(raw, 10)
    return Number.isFinite(n) && n > 0 ? n : null
  }, [searchParams])
  const shopFromUrl = searchParams.get('shop')?.trim() || null

  const [stores, setStores] = useState<ShopifyStore[]>([])
  const [shopDomain, setShopDomain] = useState<string | null>(null)
  const [agentInternalRows, setAgentInternalRows] = useState<PackPickOrder[]>([])
  const [agentExternalRows, setAgentExternalRows] = useState<PackPickOrder[]>([])
  const showInternalSection = showInternalQueue || agentInternalRows.length > 0
  const showExternalSection = showExternalQueue || agentExternalRows.length > 0
  const [loadingAgentQueues, setLoadingAgentQueues] = useState(false)
  const [carrierDrafts, setCarrierDrafts] = useState<Record<string, { carrierName: string; trackingNumber: string }>>({})
  const [loadingStores, setLoadingStores] = useState(true)
  const [savingPackId, setSavingPackId] = useState<string | null>(null)
  const [driverOrders, setDriverOrders] = useState<PackPickOrder[]>([])
  const [loadingDriverOrders, setLoadingDriverOrders] = useState(false)
  const [driverReasonAction, setDriverReasonAction] = useState<DriverReasonAction | null>(null)
  const [driverReason, setDriverReason] = useState('')
  const [adminReasonAction, setAdminReasonAction] = useState<AdminReasonAction | null>(null)
  const [adminReason, setAdminReason] = useState('')
  const [deliveryFailureAction, setDeliveryFailureAction] = useState<DeliveryFailureAction | null>(null)
  const [deliveryFailureReasonId, setDeliveryFailureReasonId] = useState('')
  const [deliveryFailureNotes, setDeliveryFailureNotes] = useState('')
  const [deliveryReasons, setDeliveryReasons] = useState<DeliveryFailureReason[]>([])
  const [loadingDeliveryReasons, setLoadingDeliveryReasons] = useState(false)
  const [reasonDraft, setReasonDraft] = useState('')
  const [reasonEditId, setReasonEditId] = useState<string | null>(null)
  const [reasonBusy, setReasonBusy] = useState(false)
  const [scheduleAction, setScheduleAction] = useState<DeliveryScheduleAction | null>(null)
  const [scheduleDraftAt, setScheduleDraftAt] = useState('')
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const [selectedInternalIds, setSelectedInternalIds] = useState<Set<string>>(() => new Set())
  const [bulkInternalBusy, setBulkInternalBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const internalDisplayedIds = useMemo(
    () => agentInternalRows.map((r) => r.id),
    [agentInternalRows],
  )
  const allInternalDisplayedSelected =
    internalDisplayedIds.length > 0 &&
    internalDisplayedIds.every((id) => selectedInternalIds.has(id))
  const selectedInternalRows = useMemo(
    () => agentInternalRows.filter((r) => selectedInternalIds.has(r.id)),
    [agentInternalRows, selectedInternalIds],
  )
  const selectedInternalCount = selectedInternalRows.length
  const bulkDeliveredEligibleCount = useMemo(
    () => selectedInternalRows.filter((r) => r.status === 'OUT_FOR_DELIVERY').length,
    [selectedInternalRows],
  )

  const toggleInternalRowSelection = useCallback((id: string) => {
    setSelectedInternalIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const reasonsCacheKey = user ? deliveryReasonsCacheKey(user) : null

  const loadDeliveryReasons = useCallback(
    async (force = false) => {
      if (!token || !reasonsCacheKey) return
      if (!force) {
        const cached = hydrateDeliveryReasons(reasonsCacheKey)
        if (cached?.length) setDeliveryReasons(cached)
      } else {
        invalidateDeliveryReasonsCache(reasonsCacheKey)
      }
      setLoadingDeliveryReasons(true)
      try {
        const rows = await listDeliveryReasons(token)
        setDeliveryReasons(rows)
        persistDeliveryReasons(reasonsCacheKey, rows)
      } catch {
        if (force) setDeliveryReasons([])
      } finally {
        setLoadingDeliveryReasons(false)
      }
    },
    [token, reasonsCacheKey],
  )

  const loadDriverOrders = useCallback(async (force = false) => {
    if (!token) return
    if (!force) {
      const cached =
        getDriverDeliveryOrdersSession() ?? getDriverDeliveryOrdersFromLocalStorage()
      if (cached?.length) setDriverOrders(cached)
    } else {
      invalidateDriverDeliveryCache()
    }
    setLoadingDriverOrders(true)
    setError(null)
    try {
      const rows = await loadAllPackPickOrders(token, 'in-progress', {
        fulfillmentType: 'LIVRAISON_INTERNE',
        assignedToMe: true,
      })
      setDriverOrders(rows)
      persistDriverDeliveryOrders(rows)
    } catch (e) {
      setDriverOrders([])
      setError(e instanceof ApiError ? e.message : 'Chargement des livraisons impossible.')
    } finally {
      setLoadingDriverOrders(false)
    }
  }, [token])

  const loadAgentQueues = useCallback(
    async (force = false) => {
      if (!token || !shopDomain) return
      if (!force) {
        const cached = hydrateDeliveryPackPickQueues(shopDomain)
        if (cached) {
          setAgentInternalRows(cached.internal)
          setAgentExternalRows(cached.external)
        }
      } else {
        invalidateDeliveryPackPickCache(shopDomain)
      }
      setLoadingAgentQueues(true)
      setError(null)
      let nextInternal: PackPickOrder[] = []
      let nextExternal: PackPickOrder[] = []
      try {
        const [internalRows, externalRows] = await Promise.all([
          loadAllPackPickOrders(token, 'all', {
            fulfillmentType: 'LIVRAISON_INTERNE',
            shopDomain,
          }),
          loadAllPackPickOrders(token, 'all', {
            fulfillmentType: 'LIVRAISON_EXTERNE',
            shopDomain,
          }),
        ])
        nextInternal = internalRows
        nextExternal = externalRows
        setAgentInternalRows(internalRows)
        setAgentExternalRows(externalRows)
        persistDeliveryPackPickQueues(shopDomain, {
          internal: nextInternal,
          external: nextExternal,
        })
      } catch (e) {
        if (force) {
          setAgentInternalRows([])
          setAgentExternalRows([])
        }
        setError(e instanceof ApiError ? e.message : 'Chargement des livraisons impossible.')
      } finally {
        setLoadingAgentQueues(false)
      }
    },
    [token, shopDomain],
  )

  const loadStores = useCallback(async (force = false) => {
    if (!token) return
    if (!force) {
      const hit = getShopifyStoresSessionCache()
      if (hit) {
        setStores(hit)
        if (shopFromUrl && hit.some((s) => s.shopDomain === shopFromUrl)) {
          setShopDomain(shopFromUrl)
        } else {
          setShopDomain((prev) => {
            if (prev && hit.some((s) => s.shopDomain === prev)) return prev
            const mem = getActiveShopifyShopDomain()
            if (mem && hit.some((s) => s.shopDomain === mem)) return mem
            return hit.length === 1 ? hit[0].shopDomain : null
          })
        }
        setLoadingStores(false)
        return
      }
    }
    setLoadingStores(true)
    try {
      const rows = await listShopifyStores(token)
      setShopifyStoresSessionCache(rows)
      setStores(rows)
      if (shopFromUrl && rows.some((s) => s.shopDomain === shopFromUrl)) {
        setShopDomain(shopFromUrl)
      } else {
        setShopDomain((prev) => {
          if (prev && rows.some((s) => s.shopDomain === prev)) return prev
          const mem = getActiveShopifyShopDomain()
          if (mem && rows.some((s) => s.shopDomain === mem)) return mem
          return rows.length === 1 ? rows[0].shopDomain : null
        })
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Chargement des boutiques impossible.')
      setStores([])
    } finally {
      setLoadingStores(false)
    }
  }, [token, shopFromUrl])

  useLayoutEffect(() => {
    if (driverView) {
      setPageHeaderEnd(
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-9 w-9 shrink-0 border-[#E5E7EB] bg-white px-0 shadow-xs dark:border-border dark:bg-card"
          aria-label="Actualiser mes livraisons"
          onClick={() => void loadDriverOrders(true)}
          disabled={loadingDriverOrders}
        >
          <RefreshCw className={cn('size-4', loadingDriverOrders && 'animate-spin')} aria-hidden />
        </Button>,
      )
      return () => setPageHeaderEnd(null)
    }

    if (!fulfillmentNavReady || !showDeliveryPage) {
      setPageHeaderEnd(null)
      return () => setPageHeaderEnd(null)
    }

    if (stores.length === 0 && !loadingStores) {
      setPageHeaderEnd(null)
      return () => setPageHeaderEnd(null)
    }

    setPageHeaderEnd(
      <div className="flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              id="delivery-shop-domain"
              disabled={loadingStores || stores.length === 0}
              className={deliveryToolbarShopTriggerClass(loadingStores || stores.length === 0)}
              aria-label="Choisir la boutique Shopify"
            >
              <span className="min-w-0 truncate">{shopDisplayLabel(shopDomain, stores)}</span>
              <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className={cn(
              'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[300px]',
              DELIVERY_TOOLBAR_MENU_CONTENT_CLASS,
            )}
          >
            <DropdownMenuRadioGroup
              value={shopDomain ?? ''}
              onValueChange={(v) => {
                setShopDomain(v)
                setActiveShopifyShopDomain(v)
              }}
            >
              {stores.map((s) => (
                <DropdownMenuRadioItem
                  key={s.shopDomain}
                  value={s.shopDomain}
                  className="mb-1 rounded-lg border border-transparent px-2 py-2 transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                >
                  {s.storeName?.trim() || s.shopDomain.split('.')[0]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-9 w-9 shrink-0 border-[#E5E7EB] bg-white px-0 shadow-xs dark:border-border dark:bg-card"
          aria-label="Actualiser les livraisons"
          onClick={() => void loadAgentQueues(true)}
          disabled={loadingAgentQueues || !shopDomain}
        >
          <RefreshCw className={cn('size-4', loadingAgentQueues && 'animate-spin')} aria-hidden />
        </Button>
      </div>,
    )
    return () => setPageHeaderEnd(null)
  }, [
    driverView,
    fulfillmentNavReady,
    loadAgentQueues,
    loadDriverOrders,
    loadingAgentQueues,
    loadingDriverOrders,
    loadingStores,
    setPageHeaderEnd,
    shopDomain,
    showDeliveryPage,
    stores,
  ])

  async function syncCodAfterPackAction(
    updated: PackPickOrder,
    overrides: {
      internalDeliveryStatus: CodInternalDeliveryStatus
      scheduledDeliveryAt?: string | null
      notes?: string | null
    },
  ) {
    if (!token) return
    const shop = updated.order.shopDomain?.trim()
    const orderId = numericShopifyOrderId(updated)
    if (!shop || orderId == null) return
    const cod = updated.codConfirmation
    const status: CodConfirmationStatus =
      overrides.internalDeliveryStatus === 'returned'
        ? 'returned'
        : overrides.internalDeliveryStatus === 'cancelled'
          ? 'cancelled'
          : cod?.status && cod.status !== '' && cod.status !== 'returned' && cod.status !== 'cancelled'
            ? (cod.status as CodConfirmationStatus)
            : 'confirmed'
    await upsertCodConfirmation(token, {
      shopDomain: shop,
      orderId,
      status,
      deliveryType: 'internal',
      internalDeliveryStatus: overrides.internalDeliveryStatus,
      customerName: cod?.customerName?.trim() || updated.order.customerName?.trim() || undefined,
      customerPhone: cod?.customerPhone?.trim() || updated.order.customerPhone?.trim() || undefined,
      secondaryPhone: cod?.secondaryPhone?.trim() || undefined,
      notes: overrides.notes !== undefined ? overrides.notes ?? undefined : cod?.notes?.trim() || undefined,
      scheduledDeliveryAt:
        overrides.scheduledDeliveryAt !== undefined
          ? overrides.scheduledDeliveryAt ?? undefined
          : cod?.scheduledDeliveryAt ?? updated.scheduledDeliveryAt ?? undefined,
      deliveryAvailableFrom: cod?.deliveryAvailableFrom ?? null,
      deliveryAvailableTo: cod?.deliveryAvailableTo ?? null,
      deliveryAvailableNote: cod?.deliveryAvailableNote ?? null,
    })
  }

  useEffect(() => {
    if (driverView) return
    if (!showDeliveryPage) return
    void loadStores(false)
  }, [driverView, loadStores, showDeliveryPage])

  useEffect(() => {
    if (driverView) return
    if (!showDeliveryPage || !shopDomain) return
    setActiveShopifyShopDomain(shopDomain)
    setSelectedInternalIds(new Set())
    const cached = hydrateDeliveryPackPickQueues(shopDomain)
    if (cached) {
      setAgentInternalRows(cached.internal)
      setAgentExternalRows(cached.external)
    }
    void loadAgentQueues(false)
  }, [driverView, shopDomain, loadAgentQueues, showDeliveryPage])

  useEffect(() => {
    if (!driverView) return
    void loadDriverOrders()
  }, [driverView, loadDriverOrders])

  useEffect(() => {
    if (!token || !reasonsCacheKey) return
    const cached = hydrateDeliveryReasons(reasonsCacheKey)
    if (cached?.length) setDeliveryReasons(cached)
  }, [token, reasonsCacheKey])

  useEffect(() => {
    if (!token || !reasonsCacheKey) return
    if (!driverView && !showDeliveryPage) return
    void loadDeliveryReasons(false)
  }, [token, reasonsCacheKey, driverView, showDeliveryPage, loadDeliveryReasons])

  useEffect(() => {
    if (!driverReasonAction && !adminReasonAction && !deliveryFailureAction) return
    void loadDeliveryReasons(false)
  }, [adminReasonAction, driverReasonAction, deliveryFailureAction, loadDeliveryReasons])

  useEffect(() => {
    if (!showDeliveryPage || !highlightOrderId || loadingAgentQueues) return
    const t = window.setTimeout(() => {
      document.getElementById(`delivery-row-${highlightOrderId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })
    }, 100)
    return () => window.clearTimeout(t)
  }, [highlightOrderId, loadingAgentQueues, agentInternalRows, showDeliveryPage])

  async function applyBulkInternalDeliveryStatus(next: CodInternalDeliveryStatus) {
    if (!token || selectedInternalRows.length === 0) return
    if (next === 'scheduled' || next === 'returned') {
      setError(
        'Planification et retour se font commande par commande (menu Statut livraison).',
      )
      return
    }
    const targets =
      next === 'delivered'
        ? selectedInternalRows.filter((r) => r.status === 'OUT_FOR_DELIVERY')
        : selectedInternalRows
    if (targets.length === 0) {
      setError('Aucune commande éligible (livré : statut colis « En livraison » requis).')
      return
    }
    setBulkInternalBusy(true)
    setError(null)
    let failures = 0
    try {
      for (const row of targets) {
        try {
          if (next === 'pending') {
            await syncCodAfterPackAction(row, { internalDeliveryStatus: 'pending' })
          } else if (next === 'out_for_delivery') {
            const updated = await markPackPickOutForDelivery(token, row.id)
            await syncCodAfterPackAction(updated, { internalDeliveryStatus: 'out_for_delivery' })
          } else if (next === 'delivered') {
            const updated = await markPackPickDelivered(token, row.id)
            await syncCodAfterPackAction(updated, { internalDeliveryStatus: 'delivered' })
          }
        } catch {
          failures += 1
        }
      }
      if (failures > 0) {
        setError(
          `${failures} échec${failures > 1 ? 's' : ''} sur ${targets.length} commande${targets.length > 1 ? 's' : ''}.`,
        )
      }
      setSelectedInternalIds(new Set())
      await loadAgentQueues()
    } finally {
      setBulkInternalBusy(false)
    }
  }

  async function updateAgentPackInternalStatus(row: PackPickOrder, next: CodInternalDeliveryStatus) {
    if (!token) return
    if (next === 'scheduled') {
      setScheduleAction({ row })
      setScheduleDraftAt(
        row.scheduledDeliveryAt ? toDatetimeLocalValue(new Date(row.scheduledDeliveryAt)) : defaultDeliveryDatetimeLocal(),
      )
      setScheduleError(null)
      setError(null)
      return
    }
    if (next === 'returned') {
      setAdminReasonAction({ row })
      setAdminReason('')
      setError(null)
      return
    }
    if (next === 'pending') {
      setSavingPackId(row.id)
      setError(null)
      try {
        await syncCodAfterPackAction(row, { internalDeliveryStatus: 'pending' })
        await loadAgentQueues()
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Mise à jour du statut impossible.')
      } finally {
        setSavingPackId(null)
      }
      return
    }
    setSavingPackId(row.id)
    setError(null)
    try {
      if (next === 'out_for_delivery') {
        const updated = await markPackPickOutForDelivery(token, row.id)
        await syncCodAfterPackAction(updated, { internalDeliveryStatus: 'out_for_delivery' })
      } else if (next === 'delivered' && row.status === 'OUT_FOR_DELIVERY') {
        const updated = await markPackPickDelivered(token, row.id)
        await syncCodAfterPackAction(updated, { internalDeliveryStatus: 'delivered' })
      } else {
        setError('Transition impossible pour cette commande.')
      }
      await loadAgentQueues()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Mise à jour du statut impossible.')
    } finally {
      setSavingPackId(null)
    }
  }

  async function submitScheduleDelivery() {
    if (!token || !scheduleAction) return
    const raw = scheduleDraftAt.trim()
    if (!raw) {
      setScheduleError('Choisissez une date et une heure de livraison.')
      return
    }
    const parsed = new Date(raw)
    if (Number.isNaN(parsed.getTime())) {
      setScheduleError('Date ou heure invalide.')
      return
    }
    const scheduledIso = parsed.toISOString()
    const note = `Livraison planifiée - ${dtf.format(parsed)}`
    setScheduleError(null)
    setError(null)
    const { row } = scheduleAction
    setSavingPackId(row.id)
    try {
      const updated = await schedulePackPickDelivery(token, row.id, scheduledIso, note)
      await syncCodAfterPackAction(updated, {
        internalDeliveryStatus: 'scheduled',
        scheduledDeliveryAt: scheduledIso,
        notes: note,
      })
      setScheduleAction(null)
      await (driverView ? loadDriverOrders() : loadAgentQueues())
    } catch (e) {
      setScheduleError(e instanceof ApiError ? e.message : 'Planification impossible.')
    } finally {
      setSavingPackId(null)
    }
  }

  async function submitDeliveryFailure() {
    if (!token || !deliveryFailureAction || !deliveryFailureReasonId.trim()) return
    const { row } = deliveryFailureAction
    setSavingPackId(row.id)
    setError(null)
    try {
      await markPackPickDeliveryFailed(token, row.id, {
        reasonId: deliveryFailureReasonId.trim(),
        notes: deliveryFailureNotes.trim() || undefined,
      })
      setDeliveryFailureAction(null)
      setDeliveryFailureReasonId('')
      setDeliveryFailureNotes('')
      await (driverView ? loadDriverOrders() : loadAgentQueues())
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Enregistrement de l’échec impossible.')
    } finally {
      setSavingPackId(null)
    }
  }

  function renderDeliveryFailureActions(row: PackPickOrder) {
    if (row.status !== 'ASSIGNED' && row.status !== 'OUT_FOR_DELIVERY') return null
    return (
      <div className="mt-1.5 flex flex-wrap gap-1">
        {row.status === 'OUT_FOR_DELIVERY' ? (
          <Button
            type="button"
            size="sm"
            className={cn('h-7 px-2 text-[10px]', academyPrimarySolidButtonClass)}
            disabled={savingPackId === row.id}
            onClick={() => void markRowDeliveredQuick(row)}
          >
            Livré
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-[10px]"
          disabled={savingPackId === row.id}
          onClick={() => {
            setDeliveryFailureAction({ row })
            setDeliveryFailureReasonId('')
            setDeliveryFailureNotes('')
            setError(null)
          }}
        >
          Échec livraison
        </Button>
      </div>
    )
  }

  async function markRowDeliveredQuick(row: PackPickOrder) {
    if (!token || row.status !== 'OUT_FOR_DELIVERY') return
    setSavingPackId(row.id)
    setError(null)
    try {
      const updated = await markPackPickDelivered(token, row.id)
      await syncCodAfterPackAction(updated, { internalDeliveryStatus: 'delivered' })
      await (driverView ? loadDriverOrders() : loadAgentQueues())
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Mise à jour du statut impossible.')
    } finally {
      setSavingPackId(null)
    }
  }

  async function submitAdminReason() {
    if (!token || !adminReasonAction || !adminReason.trim()) return
    const { row } = adminReasonAction
    setSavingPackId(row.id)
    setError(null)
    try {
      await cancelPackPickOrder(
        token,
        row.id,
        formatReturnDeliveryNotes(adminReason),
        'returned',
      )
      setAdminReasonAction(null)
      setAdminReason('')
      await loadAgentQueues()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Mise à jour du statut impossible.')
    } finally {
      setSavingPackId(null)
    }
  }

  async function saveReasonDraft() {
    if (!token || !reasonDraft.trim() || reasonBusy) return
    setReasonBusy(true)
    setError(null)
    try {
      const label = reasonDraft.trim()
      const row =
        reasonEditId && user?.isSuperAdmin
          ? await updateDeliveryReason(token, reasonEditId, label)
          : await createDeliveryReason(token, label)
      setDeliveryReasons((prev) => {
        const exists = prev.some((item) => item.id === row.id)
        const next = exists ? prev.map((item) => (item.id === row.id ? row : item)) : [...prev, row]
        if (reasonsCacheKey) persistDeliveryReasons(reasonsCacheKey, next)
        return next
      })
      setDriverReason((prev) => prev || row.label)
      setAdminReason((prev) => prev || row.label)
      setReasonDraft('')
      setReasonEditId(null)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Enregistrement du motif impossible.')
    } finally {
      setReasonBusy(false)
    }
  }

  async function removeReason(id: string) {
    if (!token || !user?.isSuperAdmin || reasonBusy) return
    setReasonBusy(true)
    setError(null)
    try {
      await deleteDeliveryReason(token, id)
      setDeliveryReasons((prev) => {
        const next = prev.filter((item) => item.id !== id)
        if (reasonsCacheKey) persistDeliveryReasons(reasonsCacheKey, next)
        return next
      })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Suppression du motif impossible.')
    } finally {
      setReasonBusy(false)
    }
  }

  function ReasonPicker({
    value,
    onChange,
  }: {
    value: string
    onChange: (value: string) => void
  }) {
    const showReasonSkeleton = loadingDeliveryReasons && deliveryReasons.length === 0

    return (
      <div className="space-y-3 px-5 py-4">
        {showReasonSkeleton ? (
          <SkeletonText lines={5} className="py-1" />
        ) : (
        <div className="space-y-2">
          {deliveryReasons.map((reason) => (
            <div
              key={reason.id}
              className="flex items-center gap-2 rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm hover:bg-[#F8F9FA] dark:border-border dark:hover:bg-muted/40"
            >
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input
                  type="radio"
                  name="delivery-failure-reason"
                  value={reason.label}
                  checked={value === reason.label}
                  onChange={() => onChange(reason.label)}
                  className="size-4 accent-[#1F2937]"
                />
                <span className="min-w-0 flex-1 truncate">{reason.label}</span>
              </label>
              {user?.isSuperAdmin ? (
                <div className="flex shrink-0 items-center gap-0.5">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground"
                        onClick={() => {
                          setReasonDraft(reason.label)
                          setReasonEditId(reason.id)
                        }}
                        aria-label={`Modifier le motif « ${reason.label} »`}
                      >
                        <Pencil className="size-3.5" aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Modifier</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => void removeReason(reason.id)}
                        disabled={reasonBusy}
                        aria-label={`Supprimer le motif « ${reason.label} »`}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Supprimer</TooltipContent>
                  </Tooltip>
                </div>
              ) : null}
            </div>
          ))}
          {deliveryReasons.length === 0 ? (
            <p className="text-xs text-muted-foreground">Aucun motif enregistré.</p>
          ) : null}
        </div>
        )}
        <div
          className={cn(
            'flex gap-2',
            loadingDeliveryReasons && deliveryReasons.length > 0 && 'opacity-70',
          )}
        >
          <input
            value={reasonDraft}
            onChange={(e) => {
              setReasonDraft(e.target.value)
              if (!user?.isSuperAdmin) setReasonEditId(null)
            }}
            className="h-9 min-w-0 flex-1 rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:border-input dark:bg-input/30"
            placeholder="Ajouter un autre motif..."
            disabled={showReasonSkeleton}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => void saveReasonDraft()}
            disabled={!reasonDraft.trim() || reasonBusy || showReasonSkeleton}
          >
            {reasonEditId ? 'Modifier' : 'Ajouter'}
          </Button>
        </div>
      </div>
    )
  }

  async function updateDriverPackStatus(row: PackPickOrder, next: CodInternalDeliveryStatus) {
    if (!token || !driverMayChangeDeliveryStatus(row)) return
    if (next === 'scheduled') {
      setScheduleAction({ row })
      setScheduleDraftAt(row.scheduledDeliveryAt ? toDatetimeLocalValue(new Date(row.scheduledDeliveryAt)) : defaultDeliveryDatetimeLocal())
      setScheduleError(null)
      setError(null)
      return
    }
    if (next === 'returned') {
      setDriverReasonAction({ row })
      setDriverReason('')
      setError(null)
      return
    }
    setSavingPackId(row.id)
    setError(null)
    try {
      if (next === 'out_for_delivery') {
        const updated = await markPackPickOutForDelivery(token, row.id)
        await syncCodAfterPackAction(updated, { internalDeliveryStatus: 'out_for_delivery' })
      } else if (next === 'delivered' && row.status === 'OUT_FOR_DELIVERY') {
        const updated = await markPackPickDelivered(token, row.id)
        await syncCodAfterPackAction(updated, { internalDeliveryStatus: 'delivered' })
      }
      await loadDriverOrders()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Mise à jour du statut impossible.')
    } finally {
      setSavingPackId(null)
    }
  }

  async function submitDriverReason() {
    if (!token || !driverReasonAction || !driverReason.trim()) return
    const { row } = driverReasonAction
    setSavingPackId(row.id)
    setError(null)
    try {
      await cancelPackPickOrder(
        token,
        row.id,
        formatReturnDeliveryNotes(driverReason),
        'returned',
      )
      setDriverReasonAction(null)
      setDriverReason('')
      await loadDriverOrders()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Mise à jour du statut impossible.')
    } finally {
      setSavingPackId(null)
    }
  }

  const scheduleOrderLabel = scheduleAction ? packOrderNumber(scheduleAction.row) : undefined

  const scheduleBusy = scheduleAction ? savingPackId === scheduleAction.row.id : false

  const scheduleModal = scheduleAction ? (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-4 sm:items-center">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card">
        <div className="flex items-start gap-3 border-b border-[#E5E7EB] bg-violet-50/70 px-5 py-4 dark:border-border dark:bg-violet-950/20">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-600/12 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
            <CalendarClock className="size-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
              Livraison planifiée
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">Commande {scheduleOrderLabel}</p>
          </div>
        </div>
        <div className="space-y-4 px-5 py-4">
          <div className="space-y-1.5">
            <label htmlFor="delivery-scheduled-at" className="text-sm font-medium text-foreground">
              Date et heure de livraison
            </label>
            <input
              id="delivery-scheduled-at"
              type="datetime-local"
              value={scheduleDraftAt}
              onChange={(e) => setScheduleDraftAt(e.target.value)}
              className="h-11 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 font-mono text-sm tabular-nums outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:border-input dark:bg-input/30"
            />
            <p className="text-xs text-muted-foreground">
              Utilisez ce statut quand le client demande de reprogrammer la livraison.
            </p>
          </div>
          {scheduleError ? (
            <div
              className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {scheduleError}
            </div>
          ) : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/30">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setScheduleAction(null)
              setScheduleError(null)
            }}
            disabled={scheduleBusy}
          >
            Annuler
          </Button>
          <Button
            type="button"
            className="bg-violet-700 text-white hover:bg-violet-800 dark:bg-violet-700 dark:hover:bg-violet-600"
            onClick={() => void submitScheduleDelivery()}
            disabled={scheduleBusy}
          >
            {scheduleBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Planifier
          </Button>
        </div>
      </div>
    </div>
  ) : null

  const showDriverTableSkeleton = loadingDriverOrders && driverOrders.length === 0
  const driverTableRefreshing = loadingDriverOrders && driverOrders.length > 0
  const showInternalTableSkeleton =
    Boolean(shopDomain) && loadingAgentQueues && agentInternalRows.length === 0
  const showExternalTableSkeleton =
    Boolean(shopDomain) && loadingAgentQueues && agentExternalRows.length === 0
  const internalTableRefreshing = loadingAgentQueues && agentInternalRows.length > 0
  const externalTableRefreshing = loadingAgentQueues && agentExternalRows.length > 0

  if (driverView) {
    return (
      <div className="space-y-6">
        <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
          <CardContent className="space-y-4">
            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
            {showDriverTableSkeleton ? (
              <PageLogoLoader variant="inline" />
            ) : (
              <div
                className={cn(
                  'overflow-x-auto rounded-lg ring-1 ring-slate-900/[0.06] transition-opacity duration-150 dark:ring-border',
                  driverTableRefreshing && 'opacity-70',
                )}
              >
                <Table className="w-full min-w-[1020px] text-xs">
                  <TableHeader>
                    <TableRow className="border-b border-slate-200/90 bg-slate-50/90 dark:border-border dark:bg-muted/35">
                      <TableHead>Commande</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead>Téléphone</TableHead>
                      <TableHead>Adresse</TableHead>
                      <TableHead>Produits</TableHead>
                      <TableHead className="min-w-[168px]">Créneau / dispo</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Statut</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {driverOrders.length === 0 ? (
                      <DeliveryQueueEmptyRow
                        colSpan={DRIVER_QUEUE_COL_COUNT}
                        title="Aucune livraison assignée pour le moment."
                        description="Les commandes qui vous sont affectées en livraison interne apparaîtront ici."
                      />
                    ) : null}
                    {driverOrders.map((row) => {
                      const st = packDeliveryStatus(row)
                      const canChangeStatus = driverMayChangeDeliveryStatus(row)
                      const statusOptions = driverDeliveryStatusOptions(row)
                      return (
                        <TableRow key={row.id}>
                          <TableCell className="font-mono font-medium tabular-nums">
                            {packOrderNumber(row)}
                          </TableCell>
                          <TableCell className="max-w-[160px] truncate">{row.order.customerName || '—'}</TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {row.order.customerPhone || '—'}
                          </TableCell>
                          <TableCell className="max-w-[260px] text-muted-foreground">
                            <span className="line-clamp-2">{packAddressLabel(row.order.shippingAddress)}</span>
                          </TableCell>
                          <TableCell className="max-w-[220px] text-muted-foreground">
                            <span className="line-clamp-2">{packLineItemsLabel(row.order.lineItems)}</span>
                          </TableCell>
                          <TableCell className="max-w-[200px] align-top text-muted-foreground">
                            <CodAvailabilityCell row={row} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">
                            {row.order.totalPrice} {row.order.currency}
                          </TableCell>
                          <TableCell>
                            {canChangeStatus ? (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    disabled={savingPackId === row.id}
                                    className={cn(
                                      'inline-flex min-w-[128px] items-center justify-between gap-1 rounded-md border border-slate-200/90 px-2 text-[11px] font-medium shadow-xs dark:border-border',
                                      st === 'scheduled' && row.scheduledDeliveryAt ? 'min-h-10 py-1' : 'h-8',
                                      'hover:border-[#1F2937]/30 disabled:opacity-50',
                                      INTERNAL_DELIVERY_STATUS_TRIGGER[st],
                                    )}
                                  >
                                    <span className="min-w-0 truncate">
                                      {st === 'scheduled' && row.scheduledDeliveryAt ? (
                                        <span className="flex min-w-0 flex-col leading-tight">
                                          <span className="truncate">{internalStatusLabel(st)}</span>
                                          <span className="truncate text-[10px] font-normal tabular-nums opacity-90">
                                            {dtf.format(new Date(row.scheduledDeliveryAt))}
                                          </span>
                                        </span>
                                      ) : (
                                        internalStatusLabel(st)
                                      )}
                                    </span>
                                    <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden />
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className={DELIVERY_STATUS_MENU_CONTENT_CLASS}>
                                  <DropdownMenuRadioGroup
                                    value={st}
                                    onValueChange={(v) =>
                                      void updateDriverPackStatus(row, v as CodInternalDeliveryStatus)
                                    }
                                  >
                                    {statusOptions.map((opt) => (
                                      <DropdownMenuRadioItem
                                        key={opt.value}
                                        value={opt.value}
                                        className={cn(
                                          DELIVERY_STATUS_MENU_ITEM_BASE,
                                          INTERNAL_DELIVERY_STATUS_MENU_ITEM[opt.value],
                                        )}
                                      >
                                        {opt.value === 'scheduled' ? (
                                          <span className="flex items-center gap-1.5">
                                            <CalendarClock className="size-3.5 shrink-0 opacity-85" aria-hidden />
                                            {opt.label}
                                          </span>
                                        ) : (
                                          opt.label
                                        )}
                                      </DropdownMenuRadioItem>
                                    ))}
                                  </DropdownMenuRadioGroup>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            ) : (
                              <span
                                title="En attente d'emballage et d'assignation livreur (Pack & Pick)"
                                className={cn(
                                  'inline-flex min-w-[128px] cursor-not-allowed items-center rounded-md border border-slate-200/90 px-2 text-[11px] font-medium opacity-70 shadow-xs dark:border-border',
                                  st === 'scheduled' && row.scheduledDeliveryAt ? 'min-h-10 py-1' : 'h-8',
                                  INTERNAL_DELIVERY_STATUS_TRIGGER[st],
                                )}
                              >
                                <span className="min-w-0 truncate">{internalStatusLabel(st)}</span>
                              </span>
                            )}
                            {renderDeliveryFailureActions(row)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
        {driverReasonAction ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-4 sm:items-center">
            <div className="w-full max-w-md overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card">
              <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
                <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                  Motif du retour
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Commande {packOrderNumber(driverReasonAction.row)}
                </p>
              </div>
              <ReasonPicker value={driverReason} onChange={setDriverReason} />
              <div className="flex justify-end gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/30">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDriverReasonAction(null)
                    setDriverReason('')
                  }}
                  disabled={Boolean(savingPackId)}
                >
                  Annuler
                </Button>
                <Button
                  type="button"
                  className={cn(academyPrimarySolidButtonClass)}
                  onClick={() => void submitDriverReason()}
                  disabled={!driverReason || savingPackId === driverReasonAction.row.id}
                >
                  {savingPackId === driverReasonAction.row.id ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : null}
                  Valider
                </Button>
              </div>
            </div>
          </div>
        ) : null}
        {deliveryFailureAction ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-4 sm:items-center">
            <div className="w-full max-w-md overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card">
              <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
                <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                  Échec livraison
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Commande {packOrderNumber(deliveryFailureAction.row)}
                </p>
              </div>
              <div className="px-5 py-4">
                <div className="space-y-2">
                  {deliveryReasons.map((reason) => (
                    <label
                      key={reason.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/70 px-3 py-2 text-sm"
                    >
                      <input
                        type="radio"
                        name="delivery-failure-reason-id"
                        value={reason.id}
                        checked={deliveryFailureReasonId === reason.id}
                        onChange={() => setDeliveryFailureReasonId(reason.id)}
                        className="size-4 accent-[var(--brand-orange)]"
                      />
                      <span className="min-w-0 flex-1">{reason.label}</span>
                    </label>
                  ))}
                  {deliveryReasons.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Aucun motif configuré.</p>
                  ) : null}
                </div>
                <textarea
                  value={deliveryFailureNotes}
                  onChange={(e) => setDeliveryFailureNotes(e.target.value)}
                  rows={2}
                  placeholder="Notes (optionnel)"
                  className="mt-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/30">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDeliveryFailureAction(null)
                    setDeliveryFailureReasonId('')
                    setDeliveryFailureNotes('')
                  }}
                  disabled={Boolean(savingPackId)}
                >
                  Annuler
                </Button>
                <Button
                  type="button"
                  className={cn(academyPrimarySolidButtonClass)}
                  onClick={() => void submitDeliveryFailure()}
                  disabled={!deliveryFailureReasonId || savingPackId === deliveryFailureAction.row.id}
                >
                  {savingPackId === deliveryFailureAction.row.id ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : null}
                  Enregistrer
                </Button>
              </div>
            </div>
          </div>
        ) : null}
        {scheduleModal}
      </div>
    )
  }

  if (!fulfillmentNavReady) {
    return <ErpPageLoadingCard />
  }

  if (loadingStores) {
    return <ErpPageLoadingCard />
  }

  if (!showDeliveryPage) {
    if (!hasConnectedStore) {
      return (
        <div className="space-y-6">
          <StoreConnectionCallout />
        </div>
      )
    }
    return (
      <div className="space-y-6">
        <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
          <CardContent className="px-6 py-10">
            <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50 via-white to-sky-50 shadow-sm dark:border-indigo-800/70 dark:from-indigo-950/25 dark:via-card dark:to-sky-950/20">
              <div className="flex items-start gap-3 border-b border-indigo-100/80 px-5 py-4 dark:border-indigo-900/40">
                <div className="mt-0.5 rounded-lg bg-indigo-100 p-1.5 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-200">
                  <PackageCheck className="size-4" aria-hidden />
                </div>
                <div>
                  <p className="text-sm font-semibold text-indigo-900 dark:text-indigo-100">
                    Module livraison indisponible
                  </p>
                  <p className="mt-1 text-xs text-indigo-700/90 dark:text-indigo-200/90">
                    La livraison est actuellement gérée hors équipe interne ERP.
                  </p>
                </div>
              </div>
              <div className="space-y-3 px-5 py-4 text-sm text-slate-700 dark:text-slate-200">
                <p>
                  Cette page s&apos;active lorsque le mode <strong>LIVRAISON_INTERNE</strong> ou{' '}
                  <strong>LIVRAISON_EXTERNE</strong> est configuré.
                </p>
                <Link
                  to="/settings/fulfillment"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 transition-colors hover:bg-indigo-50 dark:border-indigo-700 dark:bg-transparent dark:text-indigo-200 dark:hover:bg-indigo-950/30"
                >
                  Ouvrir Paramètres
                  <span aria-hidden>→</span>
                  <span>Fulfillment</span>
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
        <CardContent className="space-y-6">
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {highlightOrderId ? (
            <p className="rounded-md border border-[#1F2937]/20 bg-[#1F2937]/[0.06] px-3 py-2 text-xs text-foreground dark:border-primary/30 dark:bg-primary/10">
              Commande mise en avant :{' '}
              <span className="font-mono font-semibold">#{highlightOrderId}</span>
            </p>
          ) : null}
          {stores.length === 0 && !loadingStores ? (
            <StoreConnectionCallout className="mx-0" />
          ) : null}

          {showInternalSection ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Livraison interne</h3>
              {showInternalTableSkeleton ? (
                <PageLogoLoader variant="inline" />
              ) : (
                <>
                {shopDomain && agentInternalRows.length > 0 ? (
                <div
                  className={cn(
                    'flex flex-col gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/90 px-3 py-2.5 dark:border-border dark:bg-muted/15 sm:flex-row sm:flex-wrap sm:items-center',
                    selectedInternalCount > 0 ? 'sm:justify-between' : 'sm:justify-end',
                  )}
                >
                  {selectedInternalCount > 0 ? (
                    <p className="text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{selectedInternalCount}</span>{' '}
                      sélectionnée{selectedInternalCount > 1 ? 's' : ''}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      disabled={bulkInternalBusy || selectedInternalCount === 0}
                      onClick={() => void applyBulkInternalDeliveryStatus('out_for_delivery')}
                    >
                      {bulkInternalBusy ? (
                        <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                      ) : null}
                      En cours
                      {selectedInternalCount > 0 && !bulkInternalBusy
                        ? ` (${selectedInternalCount})`
                        : ''}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className={cn('gap-1.5', academyPrimarySolidButtonClass)}
                      disabled={
                        bulkInternalBusy ||
                        bulkDeliveredEligibleCount === 0 ||
                        selectedInternalCount === 0
                      }
                      title={
                        bulkDeliveredEligibleCount === 0 && selectedInternalCount > 0
                          ? 'Livré : uniquement les colis déjà « En livraison »'
                          : undefined
                      }
                      onClick={() => void applyBulkInternalDeliveryStatus('delivered')}
                    >
                      Livré
                      {bulkDeliveredEligibleCount > 0 && !bulkInternalBusy
                        ? ` (${bulkDeliveredEligibleCount})`
                        : ''}
                    </Button>
                  </div>
                </div>
                ) : null}
                <div
                  className={cn(
                    'overflow-x-auto rounded-lg ring-1 ring-slate-900/[0.06] transition-opacity duration-150 dark:ring-border',
                    internalTableRefreshing && 'opacity-70',
                  )}
                >
                  <Table className="w-full min-w-[980px] text-xs">
                    <TableHeader>
                      <TableRow className="border-b border-slate-200/90 bg-slate-50/90 dark:border-border dark:bg-muted/35">
                        <TableHead className="w-10 text-center">
                          <input
                            type="checkbox"
                            aria-label="Sélectionner toutes les commandes affichées"
                            className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50"
                            checked={allInternalDisplayedSelected}
                            disabled={bulkInternalBusy || !!savingPackId}
                            onChange={(e) => {
                              const checked = e.currentTarget.checked
                              setSelectedInternalIds(
                                checked ? new Set(internalDisplayedIds) : new Set(),
                              )
                            }}
                          />
                        </TableHead>
                        <TableHead className="font-semibold text-slate-700 dark:text-foreground">Commande</TableHead>
                        <TableHead className="font-semibold text-slate-700 dark:text-foreground">Statut colis</TableHead>
                        <TableHead className="font-semibold text-slate-700 dark:text-foreground">Client</TableHead>
                        <TableHead className="font-semibold text-slate-700 dark:text-foreground">Téléphone</TableHead>
                        <TableHead className="font-semibold text-slate-700 dark:text-foreground">Adresse</TableHead>
                        <TableHead className="min-w-[168px] font-semibold text-slate-700 dark:text-foreground">
                          Créneau client
                        </TableHead>
                        <TableHead className="font-semibold text-slate-700 dark:text-foreground">Produits</TableHead>
                        <TableHead className="text-right font-semibold text-slate-700 dark:text-foreground">Total</TableHead>
                        <TableHead className="font-semibold text-slate-700 dark:text-foreground">Créée</TableHead>
                        <TableHead className="font-semibold text-slate-700 dark:text-foreground">Statut livraison</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {!shopDomain && stores.length > 1 ? (
                        <DeliveryQueueEmptyRow
                          colSpan={INTERNAL_QUEUE_COL_COUNT}
                          title="Sélectionnez une boutique"
                          description="Choisissez une boutique dans la barre d’outils pour afficher la file de livraison interne."
                        />
                      ) : !shopDomain ? (
                        <DeliveryQueueEmptyRow
                          colSpan={INTERNAL_QUEUE_COL_COUNT}
                          title="Boutique non sélectionnée"
                        />
                      ) : agentInternalRows.length === 0 ? (
                        <DeliveryQueueEmptyRow
                          colSpan={INTERNAL_QUEUE_COL_COUNT}
                          title="File vide"
                          description="Aucune commande en file pour cette boutique. Les commandes confirmées en livraison interne apparaissent ici (Pack & Pick)."
                        />
                      ) : null}
                      {agentInternalRows.map((row) => {
                        const st = packDeliveryStatus(row)
                        const conf = row.codConfirmation
                        const highlighted = packRowMatchesHighlight(row, highlightOrderId)
                        return (
                          <TableRow
                            key={row.id}
                            id={deliveryRowDomId(row)}
                            className={cn(
                              highlighted &&
                                'bg-[#1F2937]/[0.07] ring-1 ring-inset ring-[#1F2937]/20 dark:bg-primary/15 dark:ring-primary/25',
                            )}
                          >
                            <TableCell className="w-10 align-middle">
                              <input
                                type="checkbox"
                                aria-label={`Sélectionner la commande ${packOrderNumber(row)}`}
                                className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50"
                                checked={selectedInternalIds.has(row.id)}
                                disabled={bulkInternalBusy || savingPackId === row.id}
                                onChange={() => toggleInternalRowSelection(row.id)}
                              />
                            </TableCell>
                            <TableCell className="font-mono font-medium tabular-nums">{packOrderNumber(row)}</TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">{row.status}</TableCell>
                            <TableCell className="max-w-[140px] truncate">{row.order.customerName || '—'}</TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {row.order.customerPhone || '—'}
                            </TableCell>
                            <TableCell className="max-w-[220px] text-muted-foreground">
                              <span className="line-clamp-2">{packAddressLabel(row.order.shippingAddress)}</span>
                            </TableCell>
                            <TableCell className="max-w-[220px] align-top text-muted-foreground">
                              <CodAvailabilityCell row={row} />
                            </TableCell>
                            <TableCell className="max-w-[200px] text-muted-foreground">
                              <span className="line-clamp-2">{packLineItemsLabel(row.order.lineItems)}</span>
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground">
                              {row.order.totalPrice} {row.order.currency}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {dtf.format(new Date(row.order.firstSeenAt))}
                            </TableCell>
                            <TableCell>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    disabled={bulkInternalBusy || savingPackId === row.id}
                                    className={cn(
                                      'inline-flex min-w-[128px] items-center justify-between gap-1 rounded-md border border-slate-200/90 px-2 text-[11px] font-medium shadow-xs dark:border-border',
                                      st === 'scheduled' && (conf?.scheduledDeliveryAt || row.scheduledDeliveryAt)
                                        ? 'min-h-10 py-1'
                                        : 'h-8',
                                      'hover:border-[#1F2937]/30 disabled:opacity-50',
                                      INTERNAL_DELIVERY_STATUS_TRIGGER[st],
                                    )}
                                  >
                                    <span className="min-w-0 truncate">
                                      {st === 'scheduled' && (conf?.scheduledDeliveryAt || row.scheduledDeliveryAt) ? (
                                        <span className="flex min-w-0 flex-col leading-tight">
                                          <span className="truncate">{internalStatusLabel(st)}</span>
                                          <span className="truncate text-[10px] font-normal tabular-nums opacity-90">
                                            {dtf.format(
                                              new Date(
                                                conf?.scheduledDeliveryAt || row.scheduledDeliveryAt || '',
                                              ),
                                            )}
                                          </span>
                                        </span>
                                      ) : (
                                        internalStatusLabel(st)
                                      )}
                                    </span>
                                    <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden />
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className={DELIVERY_STATUS_MENU_CONTENT_CLASS}>
                                  <DropdownMenuRadioGroup
                                    value={st}
                                    onValueChange={(v) =>
                                      void updateAgentPackInternalStatus(row, v as CodInternalDeliveryStatus)
                                    }
                                  >
                                    {DELIVERY_STATUS_SELECT_OPTIONS.map((opt) => (
                                      <DropdownMenuRadioItem
                                        key={opt.value}
                                        value={opt.value}
                                        disabled={
                                          opt.value === 'delivered' && row.status !== 'OUT_FOR_DELIVERY'
                                        }
                                        className={cn(
                                          DELIVERY_STATUS_MENU_ITEM_BASE,
                                          INTERNAL_DELIVERY_STATUS_MENU_ITEM[opt.value],
                                        )}
                                      >
                                        {opt.value === 'scheduled' ? (
                                          <span className="flex items-center gap-1.5">
                                            <CalendarClock className="size-3.5 shrink-0 opacity-85" aria-hidden />
                                            {opt.label}
                                          </span>
                                        ) : (
                                          opt.label
                                        )}
                                      </DropdownMenuRadioItem>
                                    ))}
                                  </DropdownMenuRadioGroup>
                                </DropdownMenuContent>
                              </DropdownMenu>
                              {renderDeliveryFailureActions(row)}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
                </>
              )}
            </div>
          ) : null}

          {showExternalSection ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Livraison externe</h3>
              {showExternalTableSkeleton ? (
                <PageLogoLoader variant="inline" />
              ) : (
                <div
                  className={cn(
                    'overflow-x-auto rounded-lg ring-1 ring-slate-900/[0.06] transition-opacity duration-150 dark:ring-border',
                    externalTableRefreshing && 'opacity-70',
                  )}
                >
                  <Table className="w-full min-w-[860px] text-xs">
                    <TableHeader>
                      <TableRow className="border-b border-slate-200/90 bg-slate-50/90 dark:border-border dark:bg-muted/35">
                        <TableHead>Commande</TableHead>
                        <TableHead>Client</TableHead>
                        <TableHead>Adresse</TableHead>
                        <TableHead>Produits</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead>Statut</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {!shopDomain && stores.length > 1 ? (
                        <DeliveryQueueEmptyRow
                          colSpan={EXTERNAL_QUEUE_COL_COUNT}
                          title="Sélectionnez une boutique"
                          description="Choisissez une boutique dans la barre d’outils pour afficher la file de livraison externe."
                        />
                      ) : !shopDomain ? (
                        <DeliveryQueueEmptyRow
                          colSpan={EXTERNAL_QUEUE_COL_COUNT}
                          title="Boutique non sélectionnée"
                        />
                      ) : agentExternalRows.length === 0 ? (
                        <DeliveryQueueEmptyRow
                          colSpan={EXTERNAL_QUEUE_COL_COUNT}
                          title="File vide"
                          description="Aucune commande externe en file pour cette boutique."
                        />
                      ) : null}
                      {agentExternalRows.map((row) => {
                        const draft = carrierDrafts[row.id] ?? { carrierName: '', trackingNumber: '' }
                        const busy = savingPackId === row.id
                        return (
                          <TableRow key={row.id}>
                            <TableCell className="font-mono font-medium tabular-nums">{packOrderNumber(row)}</TableCell>
                            <TableCell className="max-w-[140px] truncate">{row.order.customerName || '—'}</TableCell>
                            <TableCell className="max-w-[220px] text-muted-foreground">
                              <span className="line-clamp-2">{packAddressLabel(row.order.shippingAddress)}</span>
                            </TableCell>
                            <TableCell className="max-w-[200px] text-muted-foreground">
                              <span className="line-clamp-2">{packLineItemsLabel(row.order.lineItems)}</span>
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground">
                              {row.order.totalPrice} {row.order.currency}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">{row.status}</TableCell>
                            <TableCell className="text-right">
                              {row.status === 'PACKED' ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => {
                                    void (async () => {
                                      setSavingPackId(row.id)
                                      setError(null)
                                      try {
                                        await markPackPickReadyForPickup(token!, row.id)
                                        await loadAgentQueues()
                                      } catch (e) {
                                        setError(e instanceof ApiError ? e.message : 'Action impossible.')
                                      } finally {
                                        setSavingPackId(null)
                                      }
                                    })()
                                  }}
                                >
                                  {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                                  Prêt transporteur
                                </Button>
                              ) : null}
                              {row.status === 'READY_FOR_PICKUP' ? (
                                <div className="flex flex-wrap items-center justify-end gap-2">
                                  <Input
                                    value={draft.carrierName}
                                    onChange={(e) =>
                                      setCarrierDrafts((prev) => ({
                                        ...prev,
                                        [row.id]: { ...draft, carrierName: e.target.value },
                                      }))
                                    }
                                    placeholder="Transporteur"
                                    className="h-8 w-[120px]"
                                  />
                                  <Input
                                    value={draft.trackingNumber}
                                    onChange={(e) =>
                                      setCarrierDrafts((prev) => ({
                                        ...prev,
                                        [row.id]: { ...draft, trackingNumber: e.target.value },
                                      }))
                                    }
                                    placeholder="Tracking"
                                    className="h-8 w-[120px]"
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={busy}
                                    onClick={() => {
                                      void (async () => {
                                        setSavingPackId(row.id)
                                        setError(null)
                                        try {
                                          await handPackPickToCarrier(token!, row.id, draft)
                                          await loadAgentQueues()
                                        } catch (e) {
                                          setError(e instanceof ApiError ? e.message : 'Action impossible.')
                                        } finally {
                                          setSavingPackId(null)
                                        }
                                      })()
                                    }}
                                  >
                                    {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                                    Remis
                                  </Button>
                                </div>
                              ) : null}
                              {row.status === 'HANDED_TO_CARRIER' || row.status === 'PENDING_PACK' ? (
                                <span className="text-muted-foreground">
                                  {row.status === 'PENDING_PACK' ? 'À emballer (Pack & Pick)' : '—'}
                                </span>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          ) : null}
        </CardContent>
      </Card>
      {adminReasonAction ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-4 sm:items-center">
          <div className="w-full max-w-md overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card">
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                Motif du retour
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Commande {packOrderNumber(adminReasonAction.row)}
              </p>
            </div>
            <ReasonPicker value={adminReason} onChange={setAdminReason} />
            <div className="flex justify-end gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/30">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAdminReasonAction(null)
                  setAdminReason('')
                }}
                disabled={Boolean(savingPackId)}
              >
                Annuler
              </Button>
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass)}
                onClick={() => void submitAdminReason()}
                disabled={!adminReason || savingPackId === adminReasonAction.row.id}
              >
                {savingPackId === adminReasonAction.row.id ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : null}
                Valider
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {deliveryFailureAction ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-4 sm:items-center">
          <div className="w-full max-w-md overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card">
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                Échec livraison
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Commande {packOrderNumber(deliveryFailureAction.row)}
              </p>
            </div>
            <div className="px-5 py-4">
              <div className="space-y-2">
                {deliveryReasons.map((reason) => (
                  <label
                    key={reason.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/70 px-3 py-2 text-sm"
                  >
                    <input
                      type="radio"
                      name="delivery-failure-reason-id-admin"
                      value={reason.id}
                      checked={deliveryFailureReasonId === reason.id}
                      onChange={() => setDeliveryFailureReasonId(reason.id)}
                      className="size-4 accent-[var(--brand-orange)]"
                    />
                    <span className="min-w-0 flex-1">{reason.label}</span>
                  </label>
                ))}
                {deliveryReasons.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Aucun motif configuré.</p>
                ) : null}
              </div>
              <textarea
                value={deliveryFailureNotes}
                onChange={(e) => setDeliveryFailureNotes(e.target.value)}
                rows={2}
                placeholder="Notes (optionnel)"
                className="mt-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/30">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDeliveryFailureAction(null)
                  setDeliveryFailureReasonId('')
                  setDeliveryFailureNotes('')
                }}
                disabled={Boolean(savingPackId)}
              >
                Annuler
              </Button>
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass)}
                onClick={() => void submitDeliveryFailure()}
                disabled={!deliveryFailureReasonId || savingPackId === deliveryFailureAction.row.id}
              >
                {savingPackId === deliveryFailureAction.row.id ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : null}
                Enregistrer
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {scheduleModal}
    </div>
  )
}
