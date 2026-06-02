import {
  AlertTriangle,
  CalendarClock,
  Clock,
  CheckCircle2,
  ChevronDown,
  History,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  Columns2,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  ListFilter,
  Loader2,
  Lock,
  PhoneCall,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  StickyNote,
  Plus,
  Trash2,
  Package,
  Truck,
  UserRound,
  Wallet,
  X,
} from 'lucide-react'
import {
  startTransition,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useOutletContext } from 'react-router-dom'

import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { CreateManualCodOrderActions } from '@/components/cod/create-manual-cod-order'
import { CodOrderDetailsDialog } from '@/components/cod-order-details-dialog'
import { Dialog as DialogPrimitive } from 'radix-ui'

import type { AuthUser } from '@/auth/types'
import { useAuth } from '@/auth/auth-context'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { Badge } from '@/components/ui/badge'
import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { ErpPageLoadingCard } from '@/components/shared/after-lead-loading'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton, SkeletonTable, SkeletonText } from '@/components/ui/Skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { getActiveShopifyShopDomain, setActiveShopifyShopDomain } from '@/lib/active-shopify-shop'
import { onFulfillmentChanged } from '@/lib/fulfillment-events'
import {
  CHANNEL_INTEGRATIONS_STALE_MS,
  channelIntegrationsQueryKey,
  listInventoryChannelIntegrations,
} from '@/lib/inventory-api'
import {
  COD_COLUMN_META,
  type CodColumnId,
  useCodTableColumnLayout,
} from '@/lib/cod-table-column-layout'
import {
  academyPrimarySolidButtonClass,
  academySuccessBgSoft,
  academySuccessBorderMid,
  academySuccessBorderStrong,
  academySuccessInteractiveChip,
  academySuccessItemInteractive,
  academySuccessText,
  academySuccessTint,
} from '@/lib/academy-ui'
import {
  COD_PAGE_SIZE_OPTIONS,
  getStoredCodPageSize,
  normalizeCodPageSize,
  persistCodPagePrefs,
  type CodPageSize,
} from '@/lib/cod-page-prefs'
import { getShopifyStoresSessionCache, setShopifyStoresSessionCache } from '@/lib/shopify-stores-session-cache'
import {
  type CodAppSettings,
  type CodDisqualReasonItem,
  type FulfillmentAppSettings,
  type CodMarkMenuItem,
  type CodPurchaseReasonOption,
  codAppSettingsCacheIsFresh,
  getCodAppSettings,
  getFulfillmentAppSettings,
  patchCodAppSettings,
} from '@/lib/app-settings-api'
import {
  deriveManualOrderSourcesForUi,
  isCodBuiltInManualOrderSourceId,
  serializeManualOrderSourcesForCompare,
  type ManualOrderSourceOption,
} from '@/lib/cod-manual-order-sources-ui'
import { deriveCodPurchaseReasonsForUi, isCodBuiltInPurchaseReasonId } from '@/lib/cod-purchase-reasons-ui'
import { COD_FLAGGED_CLIENT_TEXT_CLASS } from '@/lib/cod-blacklist-ui'
import {
  codDeliveryColumnUiLabel,
  getCodDeliveryColumnDisplay,
  isCodDeliveryFulfillmentCenter,
  orderFulfillmentConfigTypeForLabels,
} from '@/lib/cod-delivery-column-display'
import { codDeliveryTypeUiLabel } from '@/lib/cod-delivery-ui-labels'
import {
  codStockPreviewCacheKey,
  getCachedCodStockPreview,
  invalidateCodStockPreview,
  setCachedCodStockPreview,
} from '@/lib/cod-stock-preview-cache'
import { ApiError } from '@/lib/api'
import { setCustomerBlacklist } from '@/lib/crm-api'
import {
  codOrderPrimaryPhoneForDoublon,
  orderDialablePhone,
  phonesMatchForBlacklist,
  customerLabel,
  listCodConfirmations,
  listCodOrdersTablePage,
  listShopifyStores,
  normalizeCodPhone1ForDoublon,
  phoneFromOrder,
  listCodPreparationWarehouses,
  previewCodConfirmationStock,
  upsertCodConfirmation,
  type CodConfirmationStatus,
  type CodDeliveryType,
  type CodInternalDeliveryStatus,
  type CodOrderConfirmation,
  type CodOrdersPageResponse,
  COD_FULFILLMENT_ERROR_CODES,
  codFulfillmentErrorCodeFromBody,
  type ShopifyOrder,
  type ShopifyStore,
} from '@/lib/shopify-api'
import { createdAtRangeForApi, defaultCodPeriodYmd } from '@/lib/shopify-created-at-range'
import {
  codConfirmDeliveryUiOptionsForOrder,
  codConfirmForcedUiOptionForOrder,
  codConfirmRequiresInternalPrep,
  codConfirmRequiresWarehousePrepAtConfirm,
  codDeliveryForcedUiOptionForOrder,
  orderFulfillmentDeliveryContext,
  tenantDefersInterneExterneChoiceToPackPick,
  codPrepStockPreviewOpts,
  tenantCodDeliveryNavOptions,
} from '@/lib/order-fulfillment-delivery-options'
import { cn } from '@/lib/utils'
import { invalidatePackPickAfterCodConfirm } from '@/lib/pack-pick-queries'
import { CodConfirmOrderDialog } from '@/components/cod-confirm-order-dialog'
import {
  isCodRealInsufficientStockFailure,
  type CodInsufficientStockFailure,
} from '@/components/cod-confirm-order-dialog'
import {
  type CodConfirmDraft,
  type CodPreparationWarehouseOption,
  type DeliveryUiOption,
  deliveryOptionToType,
} from '@/lib/cod-confirm-draft'

const dtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

type ExportRow = Record<string, string | number>

function toCsvCell(v: string | number): string {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

function downloadTextFile(filename: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function exportRowsCsv(rows: ExportRow[], filename: string) {
  if (rows.length === 0) return
  const headers = Object.keys(rows[0])
  const body = rows.map((r) => headers.map((h) => toCsvCell(r[h] ?? '')).join(',')).join('\n')
  downloadTextFile(filename, 'text/csv;charset=utf-8', `\uFEFF${headers.join(',')}\n${body}\n`)
}

async function exportRowsXlsx(rows: ExportRow[], filename: string) {
  if (rows.length === 0) return
  const XLSX = await import('xlsx')
  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Confirmations')
  XLSX.writeFile(wb, filename)
}

async function exportRowsPdf(rows: ExportRow[], filename: string, title: string) {
  if (rows.length === 0) return
  const jsPDF = (await import('jspdf')).default
  const autoTable = (await import('jspdf-autotable')).default
  const headers = Object.keys(rows[0])
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  doc.setFontSize(12)
  doc.text(title, 40, 36)
  autoTable(doc, {
    startY: 48,
    head: [headers],
    body: rows.map((r) => headers.map((h) => String(r[h] ?? ''))),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [58, 82, 38] },
  })
  doc.save(filename)
}

function padTimePart(n: number): string {
  return String(n).padStart(2, '0')
}

/** Valeur pour `<input type="datetime-local" />` interprétée en fuseau local. */
function toDatetimeLocalValue(d: Date): string {
  return `${d.getFullYear()}-${padTimePart(d.getMonth() + 1)}-${padTimePart(d.getDate())}T${padTimePart(d.getHours())}:${padTimePart(d.getMinutes())}`
}

function defaultScheduleDatetimeLocal(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(10, 0, 0, 0)
  return toDatetimeLocalValue(d)
}

function parseCodCallHistory(
  raw: CodOrderConfirmation['callHistory'],
): { at: string; byName: string }[] {
  const hist: { at: string; byName: string }[] = []
  if (!Array.isArray(raw)) return hist
  for (const e of raw) {
    if (e && typeof e === 'object' && typeof (e as { at?: unknown }).at === 'string') {
      const o = e as { at: string; byName?: unknown }
      hist.push({
        at: o.at,
        byName:
          typeof o.byName === 'string' && o.byName.trim() !== '' ? o.byName : '—',
      })
    }
  }
  return hist
}

function parseCodStatusHistory(
  raw: CodOrderConfirmation['statusHistory'],
): { at: string; byName: string; status: string }[] {
  const out: { at: string; byName: string; status: string }[] = []
  if (!Array.isArray(raw)) return out
  for (const e of raw) {
    if (e && typeof e === 'object' && typeof (e as { at?: unknown }).at === 'string') {
      const o = e as { at: string; byName?: unknown; status?: unknown }
      if (typeof o.status !== 'string') continue
      out.push({
        at: o.at,
        byName:
          typeof o.byName === 'string' && o.byName.trim() !== '' ? o.byName : '—',
        status: o.status,
      })
    }
  }
  return out
}

/** Statuts + tentatives d’appel (même statut, nouveau bump) — le plus récent d’abord. */
type CodActivityPopoverRow =
  | { kind: 'status'; at: string; byName: string; status: string }
  | { kind: 'call'; at: string; byName: string }

function mergeCodActivityNewestFirst(conf: CodOrderConfirmation | undefined): CodActivityPopoverRow[] {
  if (!conf) return []
  const rows: CodActivityPopoverRow[] = []
  for (const s of parseCodStatusHistory(conf.statusHistory)) {
    rows.push({ kind: 'status', at: s.at, byName: s.byName, status: s.status })
  }
  for (const c of parseCodCallHistory(conf.callHistory)) {
    rows.push({ kind: 'call', at: c.at, byName: c.byName })
  }
  const atMs = (iso: string) => {
    const t = new Date(iso).getTime()
    return Number.isNaN(t) ? 0 : t
  }
  /** Même requête : ligne « tentative » redondante si un statut existe déjà au même instant. */
  const withoutDupCalls = rows.filter((row, i) => {
    if (row.kind !== 'call') return true
    return !rows.some(
      (other, j) =>
        j !== i &&
        other.kind === 'status' &&
        other.at === row.at &&
        other.byName === row.byName,
    )
  })
  withoutDupCalls.sort((a, b) => {
    const d = atMs(b.at) - atMs(a.at)
    if (d !== 0) return d
    return a.kind === 'status' ? -1 : 1
  })
  return withoutDupCalls
}

const markOptions: Array<{ value: CodConfirmationStatus; label: string }> = [
  { value: 'called', label: 'Appelé' },
  { value: 'callback_scheduled', label: 'Rappel planifié…' },
  { value: 'unreachable', label: 'Injoignable' },
  { value: 'busy', label: 'Occupé' },
  { value: 'wrong_number', label: 'Mauvais numéro' },
  { value: 'other', label: 'Autre' },
  { value: 'disqualified', label: 'Annulée' },
  { value: 'duplicate', label: 'Doublon' },
]

const COD_MARK_MENU_BUILTIN_IDS = new Set(markOptions.map((o) => `m_${o.value}`))

function isCodBuiltInMarkMenuId(id: string): boolean {
  return COD_MARK_MENU_BUILTIN_IDS.has(id.trim())
}

const COD_SETTINGS_SLUG_RE = /^[a-z][a-z0-9_]{0,62}$/

function isValidCodSettingsSlug(raw: string): boolean {
  const s = raw.trim()
  return s.length > 0 && s.length <= 64 && COD_SETTINGS_SLUG_RE.test(s)
}

/** Id de ligne (JSON) — affichage UI. */
function newCodSettingsRowId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

/** Valeur technique stockée sur la commande (slug unique, jamais saisie par l’utilisateur). */
function newCodMarkMenuStoredValue(): string {
  const hex =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
  return `m_${hex}`.slice(0, 64)
}

function newCodDisqualMenuStoredSlug(): string {
  const hex =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
  return `d_${hex}`.slice(0, 64)
}

/** Aligné sur `cod-disqualification-reason-presets` (backend). */
const codDisqualificationReasonOptions: Array<{ slug: string; label: string }> = [
  {
    slug: 'contre_indication',
    label:
      'Contre-indication : maladie cardiovasculaire, asthme, sous anti-dépresseurs, femme enceinte et allaitante, maladie gastrique',
  },
  { slug: 'commande_test', label: 'Commande test' },
  { slug: 'client_annule_commande', label: 'Le client a annulé la commande' },
  { slug: 'produit_hors_stock', label: 'Produit hors stock' },
  { slug: 'client_non_serieux', label: "Client n'est pas sérieux" },
  { slug: 'client_change_davis', label: "Client a changé d'avis" },
  { slug: 'produit_non_conforme', label: 'Produit non conforme à ses besoins' },
  { slug: 'tentatives_appel_max', label: "Tentatives d'appel maximum atteintes" },
]

const COD_DISQUAL_MENU_BUILTIN_IDS = new Set(
  codDisqualificationReasonOptions.map((o) => `d_${o.slug}`.slice(0, 64)),
)

function isCodBuiltInDisqualReasonId(id: string): boolean {
  return COD_DISQUAL_MENU_BUILTIN_IDS.has(id.trim())
}

function labelForDisqualReasonSlug(
  slug: string | null | undefined,
  custom?: ReadonlyArray<CodDisqualReasonItem> | null,
): string {
  if (!slug?.trim()) return '—'
  const fromCustom = custom?.find((o) => o.slug === slug)
  if (fromCustom) return fromCustom.label
  return codDisqualificationReasonOptions.find((o) => o.slug === slug)?.label ?? slug
}

/** Statut logistique interne (file Préparation). */
function internalDeliveryPipelineLabel(
  s: CodInternalDeliveryStatus | null | undefined,
): string {
  const v = s ?? 'pending'
  if (v === 'pending') return 'À préparer'
  if (v === 'scheduled') return 'Livraison planifiée'
  if (v === 'out_for_delivery') return 'En route'
  if (v === 'delivered') return 'Livré'
  if (v === 'failed') return 'Échec'
  return v
}

/** Bouton Confirmer : masqué une fois la commande confirmée ou annulée côté COD. */
function canShowCodConfirmButton(status: CodConfirmationStatus): boolean {
  return (
    status !== 'confirmed' &&
    status !== 'cancelled' &&
    status !== 'returned' &&
    status !== 'shipped'
  )
}

function statusLabel(status: CodConfirmationStatus): string {
  if (status === 'pending') return 'En attente'
  if (status === 'called') return 'Appelé'
  if (status === 'callback_scheduled') return 'Rappel planifié'
  if (status === 'unreachable') return 'Injoignable'
  if (status === 'busy') return 'Occupé'
  if (status === 'wrong_number') return 'Mauvais numéro'
  if (status === 'other') return 'Autre'
  if (status === 'disqualified') return 'Annulée'
  if (status === 'duplicate') return 'Doublon'
  if (status === 'confirmed') return 'Confirmé'
  if (status === 'cancelled') return 'Annulé'
  if (status === 'returned') return 'Retour'
  if (status === 'shipped') return 'Expédié'
  return 'Pas de réponse'
}

function statusLabelFromHistorySlug(raw: string): string {
  const s = raw.trim()
  if (!s) return '—'
  const known: CodConfirmationStatus[] = [
    'pending',
    'called',
    'callback_scheduled',
    'unreachable',
    'busy',
    'wrong_number',
    'other',
    'disqualified',
    'duplicate',
    'confirmed',
    'cancelled',
    'no_answer',
    'returned',
    'shipped',
  ]
  if (known.includes(s as CodConfirmationStatus)) {
    return statusLabel(s as CodConfirmationStatus)
  }
  return s
}

/** File Préparation : badge pipeline interne seulement après confirmation COD. */
function codShowsInternalDeliveryPipeline(
  codStatus: CodConfirmationStatus | null | undefined,
): boolean {
  return codStatus === 'confirmed' || codStatus === 'shipped' || codStatus === 'returned'
}

/** Livraison externe (transporteur) — pas FC. */
function isExternalCarrierPipeline(
  orderFulfillmentConfigType?: string | null,
  orderExecutionFulfillmentType?: string | null,
): boolean {
  return (
    orderExecutionFulfillmentType === 'LIVRAISON_EXTERNE' ||
    orderFulfillmentConfigType === 'LIVRAISON_EXTERNE'
  )
}

/** Colis remis au transporteur depuis Pack & Pick (`handToCarrier` → ERP SHIPPED). */
function externalHandedToCarrier(erpOrderStatus?: string | null): boolean {
  return erpOrderStatus === 'SHIPPED'
}

function deliveryStatusBadgeClass(
  deliveryType: CodDeliveryType | null | undefined,
  internalStatus: CodInternalDeliveryStatus | null | undefined,
  codStatus?: CodConfirmationStatus | null,
  opts?: {
    erpOrderStatus?: string | null
    orderFulfillmentConfigType?: string | null
    orderExecutionFulfillmentType?: string | null
  },
): string {
  if (deliveryType === 'shipper') {
    if (
      isExternalCarrierPipeline(
        opts?.orderFulfillmentConfigType,
        opts?.orderExecutionFulfillmentType,
      ) &&
      !externalHandedToCarrier(opts?.erpOrderStatus) &&
      codShowsInternalDeliveryPipeline(codStatus)
    ) {
      return 'bg-amber-100 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
    }
    return 'bg-sky-100 text-sky-900 dark:bg-sky-950/35 dark:text-sky-100'
  }
  if (deliveryType !== 'internal') {
    return 'bg-slate-100 text-slate-700 dark:bg-muted dark:text-muted-foreground'
  }
  if (!codShowsInternalDeliveryPipeline(codStatus)) {
    return 'bg-slate-100 text-slate-700 dark:bg-muted dark:text-muted-foreground'
  }
  const s = internalStatus ?? 'pending'
  if (s === 'delivered') return academySuccessBgSoft
  if (s === 'scheduled') return 'bg-violet-100 text-violet-900 dark:bg-violet-950/35 dark:text-violet-100'
  if (s === 'out_for_delivery') return 'bg-blue-100 text-blue-900 dark:bg-blue-950/35 dark:text-blue-100'
  if (s === 'returned') return 'bg-orange-100 text-orange-900 dark:bg-orange-950/35 dark:text-orange-100'
  if (s === 'cancelled' || s === 'failed') return 'bg-rose-100 text-rose-900 dark:bg-rose-950/35 dark:text-rose-100'
  return 'bg-amber-100 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
}

function deliveryStatusLabel(
  deliveryType: CodDeliveryType | null | undefined,
  internalStatus: CodInternalDeliveryStatus | null | undefined,
  fulfillmentSettings: FulfillmentAppSettings | null,
  orderFulfillmentConfigType?: string | null,
  codStatus?: CodConfirmationStatus | null,
  opts?: {
    erpOrderStatus?: string | null
    orderExecutionFulfillmentType?: string | null
  },
): string {
  if (deliveryType === 'internal') {
    if (!codShowsInternalDeliveryPipeline(codStatus)) return '—'
    return internalDeliveryPipelineLabel(internalStatus)
  }
  if (deliveryType === 'shipper') {
    if (
      isExternalCarrierPipeline(
        orderFulfillmentConfigType,
        opts?.orderExecutionFulfillmentType,
      )
    ) {
      if (externalHandedToCarrier(opts?.erpOrderStatus)) {
        return 'Chez transporteur'
      }
      if (codShowsInternalDeliveryPipeline(codStatus)) {
        return 'À préparer'
      }
      return '—'
    }
    if (codStatus === 'shipped') {
      return 'Expédié'
    }
    return codDeliveryTypeUiLabel(
      deliveryType,
      fulfillmentSettings,
      orderFulfillmentConfigType,
      opts?.orderExecutionFulfillmentType,
    )
  }
  return '—'
}

function optionToneClass(status: string): string {
  if (status === 'shipped')
    return 'border-sky-300/90 bg-sky-100/95 text-sky-950 dark:border-sky-900/55 dark:bg-sky-950/45 dark:text-sky-50'
  if (status === 'confirmed') return academySuccessBorderStrong
  if (status === 'called') return academySuccessBorderMid
  if (status === 'callback_scheduled')
    return 'border-violet-200/90 bg-violet-200/85 text-violet-950 dark:border-violet-900/50 dark:bg-violet-950/45 dark:text-violet-100'
  if (status === 'unreachable' || status === 'busy')
    return 'border-amber-200/90 bg-amber-200/85 text-amber-950 dark:border-amber-900/55 dark:bg-amber-950/45 dark:text-amber-100'
  if (status === 'wrong_number' || status === 'disqualified')
    return 'border-rose-200/90 bg-rose-200/85 text-rose-950 dark:border-rose-900/55 dark:bg-rose-950/45 dark:text-rose-100'
  if (status === 'returned')
    return 'border-orange-200/90 bg-orange-100/95 text-orange-950 dark:border-orange-900/50 dark:bg-orange-950/45 dark:text-orange-50'
  if (status === 'cancelled')
    return 'border-rose-200/90 bg-rose-200/85 text-rose-950 dark:border-rose-900/50 dark:bg-rose-950/45 dark:text-rose-100'
  if (status === 'other')
    return 'border-sky-200/90 bg-sky-200/85 text-sky-950 dark:border-sky-900/55 dark:bg-sky-950/45 dark:text-sky-100'
  if (status === 'duplicate')
    return 'border-red-200/90 bg-red-200/85 text-red-950 dark:border-red-900/55 dark:bg-red-950/45 dark:text-red-100'
  return 'border-slate-200/90 bg-slate-200/85 text-slate-800 hover:bg-slate-200 dark:border-zinc-600 dark:bg-zinc-800/75 dark:text-zinc-100 dark:hover:bg-zinc-700/80'
}

function deliveryMenuToneClass(
  d: CodDeliveryType | null,
  opts?: { fulfillmentCenter?: boolean },
): string {
  if (d == null) {
    return 'border-slate-200/80 bg-slate-100/90 text-slate-600 dark:border-border dark:bg-muted/50 dark:text-muted-foreground'
  }
  if (d === 'internal') {
    return 'border-violet-200/80 bg-violet-50/90 text-violet-950 hover:bg-violet-100 dark:border-violet-900/50 dark:bg-violet-950/40 dark:text-violet-100'
  }
  if (opts?.fulfillmentCenter) {
    return 'border-blue-200/80 bg-blue-50/90 text-blue-950 hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-100'
  }
  if (d === 'shipper') {
    return 'border-sky-200/80 bg-sky-50/90 text-sky-950 hover:bg-sky-100 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-100'
  }
  return 'border-slate-200/80 bg-slate-50/90 text-slate-700 hover:bg-slate-100 dark:border-border dark:bg-muted/60 dark:text-foreground'
}

function optionItemToneClass(status: string): string {
  if (status === 'called') return academySuccessItemInteractive
  if (status === 'callback_scheduled')
    return 'border-violet-200/80 bg-violet-200/70 text-violet-950 hover:bg-violet-200 dark:border-violet-900/45 dark:bg-violet-950/40 dark:text-violet-100 dark:hover:bg-violet-950/55'
  if (status === 'unreachable' || status === 'busy')
    return 'border-amber-200/80 bg-amber-200/70 text-amber-950 hover:bg-amber-200 dark:border-amber-900/45 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/55'
  if (status === 'wrong_number' || status === 'disqualified')
    return 'border-rose-200/80 bg-rose-200/70 text-rose-950 hover:bg-rose-200 dark:border-rose-900/45 dark:bg-rose-950/40 dark:text-rose-100 dark:hover:bg-rose-950/55'
  if (status === 'other')
    return 'border-sky-200/80 bg-sky-200/70 text-sky-950 hover:bg-sky-200 dark:border-sky-900/45 dark:bg-sky-950/40 dark:text-sky-100 dark:hover:bg-sky-950/55'
  if (status === 'duplicate')
    return 'border-red-200/80 bg-red-200/70 text-red-950 hover:bg-red-200 dark:border-red-900/45 dark:bg-red-950/40 dark:text-red-100 dark:hover:bg-red-950/55'
  return 'border-slate-200/80 bg-slate-200/70 text-slate-800 hover:bg-slate-200 dark:border-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-100 dark:hover:bg-zinc-700/75'
}

function orderedProductLabel(order: ShopifyOrder): string {
  if (!order.line_items || order.line_items.length === 0) return '—'
  const firstRaw = order.line_items[0]?.title?.trim() || 'Produit'
  const extra = order.line_items.length - 1
  return extra > 0 ? `${firstRaw} +${extra}` : firstRaw
}

function orderSourceLabel(order: ShopifyOrder): string {
  const s = order.manual_source_label?.trim()
  if (s) return s
  // Shopify checkout orders don't carry manual_source_label; COD table mirrors Sales → Orders column.
  if (order.id > 0) return 'Shopify'
  return 'Manuel'
}

function formatOrderTotal(order: ShopifyOrder): string {
  const n = Number.parseFloat(order.total_price)
  if (Number.isNaN(n)) return `${order.total_price} ${order.currency}`
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: order.currency || 'TND',
    }).format(n)
  } catch {
    return `${order.total_price} ${order.currency}`
  }
}

/** Montant tableau COD : nombre uniquement (devise indiquée dans l’en-tête de colonne). */
function formatOrderTotalAmountOnly(order: ShopifyOrder): string {
  const n = Number.parseFloat(order.total_price)
  if (Number.isNaN(n)) return order.total_price
  try {
    return new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 3,
    }).format(n)
  } catch {
    return order.total_price
  }
}

function orderLineItemsTotalQty(order: ShopifyOrder): number {
  if (!order.line_items?.length) return 0
  return order.line_items.reduce((sum, li) => sum + (Number(li.quantity) || 0), 0)
}

/** Début de journée locale (00:00) pour comparer des dates de rappel au calendrier. */
function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** Rappel COD planifié : jour J ou en retard (toujours en tête tant que le statut reste `callback_scheduled`). */
function isCodScheduledCallbackDueOrOverdue(scheduledIso: string): boolean {
  const d = new Date(scheduledIso.trim())
  const t = d.getTime()
  if (!Number.isFinite(t)) return false
  return startOfLocalDay(d).getTime() <= startOfLocalDay(new Date()).getTime()
}

function codTableRowPinnedForDueCallback(
  row: CodTableRow,
  confirmationsByOrderId: Record<string, CodOrderConfirmation>,
): boolean {
  const orders = row.type === 'doublon_group' ? row.orders : [row.order]
  for (const o of orders) {
    const c = confirmationsByOrderId[String(o.id)]
    if (
      c?.status === 'callback_scheduled' &&
      typeof c.scheduledCallAt === 'string' &&
      c.scheduledCallAt.trim() !== '' &&
      isCodScheduledCallbackDueOrOverdue(c.scheduledCallAt)
    ) {
      return true
    }
  }
  return false
}

type CodTableRow =
  | { type: 'single'; order: ShopifyOrder }
  | { type: 'doublon_group'; orders: ShopifyOrder[]; representative: ShopifyOrder }

/** Hauteur / rayon homogènes pour la colonne Confirmer (évite le mélange badge vs bouton). */
const COD_CONFIRM_ROW_H = 'h-8 rounded-md'

/** Statut lecture seule — aspect « info », pas cliquable (pas de bordure type bouton). */
const codConfirmStateInfoClass = cn(
  COD_CONFIRM_ROW_H,
  'flex min-w-0 flex-1 basis-0 cursor-default select-none items-center justify-center gap-1.5 px-2 text-[11px] font-medium',
  academySuccessTint,
)

const codConfirmCancelledInfoClass = cn(
  COD_CONFIRM_ROW_H,
  'flex min-w-0 flex-1 basis-0 cursor-default select-none items-center justify-center gap-1.5 px-2 text-[11px] font-medium',
  'bg-rose-600/[0.09] text-rose-900 ring-1 ring-inset ring-rose-600/18',
  'dark:bg-rose-400/[0.09] dark:text-rose-100 dark:ring-rose-400/22',
)

/** Action principale — interaction claire (bordure, hover, curseur). */
const codConfirmActionBtnClass = cn(
  COD_CONFIRM_ROW_H,
  academySuccessInteractiveChip,
  'disabled:pointer-events-none disabled:opacity-50',
)

const codConfirmIconBtnMutedClass = cn(
  'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border-2 border-border/80 bg-card shadow-sm transition-[background-color,box-shadow,transform]',
  'text-muted-foreground hover:bg-muted hover:text-foreground hover:shadow-md active:translate-y-px',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
  'disabled:pointer-events-none disabled:opacity-50',
  'dark:border-input dark:hover:bg-muted/60',
)

const COD_SHOP_NONE = '__cod_shop_none__'

type CodStatusFilter = 'all' | CodConfirmationStatus

type CodOrdersQueryData = CodOrdersPageResponse & {
  confirmations: Record<string, CodOrderConfirmation>
}

type OptimisticCodUpdates = {
  status?: CodConfirmationStatus
  deliveryType?: CodDeliveryType | null
  disqualifiedReasonSlug?: string | null
  scheduledCallAt?: string | null
  bumpCallAttempt?: boolean
  customerName?: string | null
  customerPhone?: string | null
  secondaryPhone?: string | null
  addressLine2?: string | null
  notes?: string | null
  purchaseReason?: string | null
  deliveryAvailableFrom?: string | null
  deliveryAvailableTo?: string | null
  deliveryAvailableNote?: string | null
  confirmedAtSetNow?: boolean
}

/** Fusion locale pour feedback instantané avant la réponse API. */
function mergeOptimisticCodConfirmation(
  prev: CodOrderConfirmation | undefined,
  order: ShopifyOrder,
  shopDomain: string,
  updates: OptimisticCodUpdates,
): CodOrderConfirmation {
  const now = new Date().toISOString()
  if (!prev) {
    const dt = updates.deliveryType ?? null
    const internalAvail = dt === 'internal'
    return {
      id: `optimistic-${order.id}`,
      shopDomain,
      orderId: String(order.id),
      status: updates.status ?? 'pending',
      deliveryType: dt,
      customerName: updates.customerName ?? customerLabel(order),
      customerPhone: updates.customerPhone ?? null,
      secondaryPhone: updates.secondaryPhone ?? null,
      addressLine2: updates.addressLine2 ?? null,
      notes: updates.notes ?? null,
      purchaseReason: updates.purchaseReason ?? null,
      deliveryAvailableFrom: internalAvail ? updates.deliveryAvailableFrom ?? null : null,
      deliveryAvailableTo: internalAvail ? updates.deliveryAvailableTo ?? null : null,
      deliveryAvailableNote: internalAvail ? updates.deliveryAvailableNote ?? null : null,
      calledAt: updates.bumpCallAttempt ? now : null,
      scheduledCallAt: updates.scheduledCallAt ?? null,
      confirmedAt: updates.confirmedAtSetNow ? now : null,
      updatedById: null,
      updatedByName: null,
      callAttempts: updates.bumpCallAttempt ? 1 : 0,
      callHistory: undefined,
      statusHistory: undefined,
      disqualifiedReasonSlug: updates.disqualifiedReasonSlug ?? null,
      createdAt: now,
      updatedAt: now,
    }
  }
  let callAttempts = prev.callAttempts ?? 0
  let calledAt = prev.calledAt
  if (updates.bumpCallAttempt) {
    callAttempts += 1
    calledAt = now
  }
  const nextStatus = updates.status ?? prev.status
  let confirmedAt = prev.confirmedAt
  if (nextStatus === 'cancelled') {
    confirmedAt = null
  } else if (updates.confirmedAtSetNow || nextStatus === 'confirmed') {
    confirmedAt = confirmedAt ?? now
  }
  const nextDeliveryType =
    updates.deliveryType !== undefined ? updates.deliveryType : prev.deliveryType
  const clearClientAvail =
    updates.deliveryType !== undefined && updates.deliveryType !== 'internal'
  const keepInternalAvail = nextDeliveryType === 'internal'
  return {
    ...prev,
    status: nextStatus,
    deliveryType: nextDeliveryType,
    disqualifiedReasonSlug:
      updates.disqualifiedReasonSlug !== undefined
        ? updates.disqualifiedReasonSlug
        : prev.disqualifiedReasonSlug,
    scheduledCallAt:
      updates.scheduledCallAt !== undefined ? updates.scheduledCallAt : prev.scheduledCallAt,
    customerName:
      updates.customerName !== undefined ? updates.customerName : prev.customerName,
    customerPhone:
      updates.customerPhone !== undefined ? updates.customerPhone : prev.customerPhone,
    secondaryPhone:
      updates.secondaryPhone !== undefined ? updates.secondaryPhone : prev.secondaryPhone,
    addressLine2: updates.addressLine2 !== undefined ? updates.addressLine2 : prev.addressLine2,
    notes: updates.notes !== undefined ? updates.notes : prev.notes,
    purchaseReason:
      updates.purchaseReason !== undefined ? updates.purchaseReason : prev.purchaseReason ?? null,
    deliveryAvailableFrom: clearClientAvail
      ? null
      : keepInternalAvail
        ? updates.deliveryAvailableFrom !== undefined
          ? updates.deliveryAvailableFrom
          : prev.deliveryAvailableFrom ?? null
        : null,
    deliveryAvailableTo: clearClientAvail
      ? null
      : keepInternalAvail
        ? updates.deliveryAvailableTo !== undefined
          ? updates.deliveryAvailableTo
          : prev.deliveryAvailableTo ?? null
        : null,
    deliveryAvailableNote: clearClientAvail
      ? null
      : keepInternalAvail
        ? updates.deliveryAvailableNote !== undefined
          ? updates.deliveryAvailableNote
          : prev.deliveryAvailableNote ?? null
        : null,
    callAttempts,
    calledAt,
    confirmedAt,
    updatedAt: now,
  }
}

const COD_STATUS_FILTER_VALUES: CodStatusFilter[] = [
  'all',
  'pending',
  ...markOptions.map((o) => o.value),
  'confirmed',
  'cancelled',
  'no_answer',
  'returned',
  'shipped',
]

/** Libellés filtres toolbar — « planifier » explicite pour le rappel planifié (statut `callback_scheduled`). */
function codStatusFilterOptionLabel(value: CodStatusFilter): string {
  if (value === 'all') return 'Tous les statuts'
  if (value === 'callback_scheduled') return 'Rappel à planifier'
  return statusLabel(value)
}

function codStatusFilterTriggerLabel(value: CodStatusFilter): string {
  if (value === 'all') return 'Statut'
  if (value === 'callback_scheduled') return 'À planifier'
  return statusLabel(value)
}

type FinancialFilter = 'all' | 'pending' | 'authorized'
type CodPaymentFilter = 'all' | 'cod' | 'prepaid'

function financialFilterLabel(value: FinancialFilter): string {
  if (value === 'all') return 'Paiement'
  if (value === 'pending') return 'Paiement en attente'
  return 'Paiement autorisé'
}

function codPaymentFilterLabel(value: CodPaymentFilter): string {
  if (value === 'cod') return 'COD'
  if (value === 'prepaid') return 'Prépayé'
  return 'Tous'
}

function formatPhoneForTable(raw: string): { href: string; prefix: string | null; number: string } | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '—') return null
  const digits = trimmed.replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('216') && digits.length >= 11) {
    const national = digits.slice(3, 11)
    return {
      href: `tel:+216${national}`,
      prefix: '+216',
      number: `${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5, 8)}`,
    }
  }
  return {
    href: `tel:${trimmed.replace(/\s/g, '')}`,
    prefix: null,
    number: trimmed,
  }
}

/** Même source que la colonne « Téléphone » du tableau COD. */
function codRowEffectivePhoneRaw(order: ShopifyOrder, conf: CodOrderConfirmation | undefined): string {
  return conf?.customerPhone?.trim() || phoneFromOrder(order)
}

/** Numéro exploitable pour un lien `tel:` — sinon pas d’« Appelé » ni de « Confirmer » depuis le tableau. */
function codRowHasDialablePhone(order: ShopifyOrder, conf: CodOrderConfirmation | undefined): boolean {
  return formatPhoneForTable(codRowEffectivePhoneRaw(order, conf)) !== null
}

const COD_SKELETON_KIND: Record<
  CodColumnId,
  'short' | 'medium' | 'long' | 'badge' | 'icon' | 'money' | 'date'
> = {
  order: 'short',
  orderTotal: 'money',
  qty: 'short',
  client: 'long',
  source: 'medium',
  call: 'medium',
  confirm: 'short',
  attempts: 'short',
  phone: 'short',
  product: 'long',
  delivery: 'medium',
  created: 'date',
  status: 'badge',
  details: 'icon',
}

function isCodColumnId(raw: string): raw is CodColumnId {
  return raw in COD_COLUMN_META
}

/** Match header label edge with cell text (tabular columns right-aligned). */
function codColumnTextAlign(colId: CodColumnId): 'left' | 'right' | 'center' {
  switch (colId) {
    case 'confirm':
      return 'center'
    case 'orderTotal':
    case 'qty':
    case 'attempts':
    case 'phone':
    case 'created':
    case 'status':
      return 'right'
    case 'details':
      return 'center'
    default:
      return 'left'
  }
}

/** Single source of truth for confirmation toolbar controls (a11y + visual consistency). */
const COD_TOOLBAR_LABEL = 'Confirmation — boutique, filtres et actions'

const COD_TOOLBAR_MENU_CONTENT_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 text-popover-foreground shadow-xl backdrop-blur-sm dark:border-border dark:bg-popover dark:shadow-2xl'

function codToolbarFilterPillClass(active: boolean): string {
  return cn(
    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    active && 'border-[#1F2937]/30 bg-[#1F2937]/[0.06]',
  )
}

function codToolbarShopTriggerClass(disabled: boolean): string {
  return cn(
    'inline-flex h-9 min-w-[180px] max-w-[260px] items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    disabled && 'pointer-events-none opacity-50',
  )
}

function visiblePageItems(
  totalPages: number,
  currentZeroBased: number,
  /** Au-delà de ce seuil, on affiche 1 … fenêtre … dernière (sinon toutes les pages). */
  compactThreshold = 6,
): Array<number | 'ellipsis'> {
  if (totalPages <= 0) return []
  if (totalPages <= compactThreshold) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  const current = currentZeroBased + 1
  const pages = new Set<number>([1, totalPages])
  for (let d = -2; d <= 2; d += 1) {
    const p = current + d
    if (p >= 1 && p <= totalPages) pages.add(p)
  }
  const sorted = [...pages].sort((a, b) => a - b)
  const out: Array<number | 'ellipsis'> = []
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('ellipsis')
    out.push(sorted[i])
  }
  return out
}

function codShopDisplayLabel(domain: string | null, list: ShopifyStore[]): string {
  if (!domain) return 'Choisir…'
  const row = list.find((s) => s.shopDomain === domain)
  if (!row) return 'Choisir…'
  return row.storeName?.trim() || row.shopDomain.split('.')[0]
}

function serializePurchaseReasonsForCompare(list: CodPurchaseReasonOption[]): string {
  return JSON.stringify(
    list.map((r) => ({ id: r.id.trim(), label: r.label.trim() })),
  )
}

function serializeMarkMenuForCompare(list: CodMarkMenuItem[]): string {
  return JSON.stringify(
    list.map((r) => ({
      id: r.id.trim(),
      value: r.value.trim(),
      label: r.label.trim(),
    })),
  )
}

function serializeDisqualMenuForCompare(list: CodDisqualReasonItem[]): string {
  return JSON.stringify(
    list.map((r) => ({
      id: r.id.trim(),
      slug: r.slug.trim(),
      label: r.label.trim(),
    })),
  )
}

function deriveCodMarkMenuItemsForUi(s: CodAppSettings): CodMarkMenuItem[] {
  if (s.codMarkMenuItems?.length) {
    return s.codMarkMenuItems.map((r) => ({
      id: r.id?.trim() || `m_${r.value}`,
      value: r.value,
      label: r.label,
    }))
  }
  const list = s.codEnabledMarkStatuses
  if (!list?.length) {
    return markOptions.map((o) => ({
      id: `m_${o.value}`,
      value: o.value,
      label: o.label,
    }))
  }
  const enabled = new Set(list)
  return markOptions
    .filter((o) => enabled.has(o.value))
    .map((o) => ({ id: `m_${o.value}`, value: o.value, label: o.label }))
}

function deriveCodDisqualReasonItemsForUi(s: CodAppSettings): CodDisqualReasonItem[] {
  if (s.codDisqualReasonItems?.length) {
    return s.codDisqualReasonItems.map((r) => ({
      id: r.id?.trim() || `d_${r.slug}`.slice(0, 64),
      slug: r.slug,
      label: r.label,
    }))
  }
  const list = s.codDisqualificationReasonSlugs
  if (!list?.length) {
    return codDisqualificationReasonOptions.map((o) => ({
      id: `d_${o.slug}`.slice(0, 64),
      slug: o.slug,
      label: o.label,
    }))
  }
  const enabled = new Set(list)
  return codDisqualificationReasonOptions
    .filter((o) => enabled.has(o.slug))
    .map((o) => ({ id: `d_${o.slug}`.slice(0, 64), slug: o.slug, label: o.label }))
}

function mergeCodAppSettingsForUi(s: CodAppSettings): CodAppSettings {
  return {
    ...s,
    codMarkMenuItems: deriveCodMarkMenuItemsForUi(s),
    codDisqualReasonItems: deriveCodDisqualReasonItemsForUi(s),
    codPurchaseReasons: deriveCodPurchaseReasonsForUi(s),
  }
}

type CodSettingsMenuScrollSection = 'mark' | 'disqual' | 'purchase'

const COD_SETTINGS_ROW_DATA_ATTR: Record<CodSettingsMenuScrollSection, string> = {
  mark: 'data-cod-mark-row',
  disqual: 'data-cod-disqual-row',
  purchase: 'data-cod-purchase-row',
}

/** Réponse HTTP 409 `INSUFFICIENT_STOCK` du backend (formats Nest / enveloppe Conflict). */
function parseInsufficientStockPayload(body: unknown): CodInsufficientStockFailure[] | null {
  if (!body || typeof body !== 'object') return null
  const root = body as Record<string, unknown>
  const candidates: Record<string, unknown>[] = [root]
  if (typeof root.message === 'object' && root.message !== null && !Array.isArray(root.message)) {
    candidates.push(root.message as Record<string, unknown>)
  }
  let o: Record<string, unknown> | null = null
  for (const c of candidates) {
    if (c.error === 'INSUFFICIENT_STOCK' && Array.isArray(c.failures)) {
      o = c
      break
    }
  }
  if (!o) return null
  const failuresRaw = o.failures as unknown[]
  const out: CodInsufficientStockFailure[] = []
  for (const row of failuresRaw) {
    if (!row || typeof row !== 'object') continue
    const r = row as Record<string, unknown>
    if (typeof r.designation !== 'string') continue
    const requested = typeof r.requested === 'number' ? r.requested : Number(r.requested)
    const available = typeof r.available === 'number' ? r.available : Number(r.available)
    if (!Number.isFinite(requested) || !Number.isFinite(available)) continue
    const sku = typeof r.sku === 'string' && r.sku.trim() ? r.sku.trim() : undefined
    const reason =
      r.reason === 'INSUFFICIENT_STOCK' ? ('INSUFFICIENT_STOCK' as const) : undefined
    const availableInBestWarehouseRaw = r.availableInBestWarehouse
    const availableInBestWarehouse =
      typeof availableInBestWarehouseRaw === 'number'
        ? availableInBestWarehouseRaw
        : Number(availableInBestWarehouseRaw)
    const warehousesRaw = r.warehouses
    let warehouses: CodInsufficientStockFailure['warehouses']
    if (Array.isArray(warehousesRaw)) {
      warehouses = []
      for (const w of warehousesRaw) {
        if (!w || typeof w !== 'object') continue
        const wo = w as Record<string, unknown>
        const name = typeof wo.name === 'string' ? wo.name : ''
        const av = typeof wo.available === 'number' ? wo.available : Number(wo.available)
        if (!name.trim() || !Number.isFinite(av)) continue
        warehouses.push({ name: name.trim(), available: av })
      }
      if (warehouses.length === 0) warehouses = undefined
    }
    out.push({
      ...(sku ? { sku } : {}),
      designation: r.designation,
      requested,
      available,
      ...(reason ? { reason } : {}),
      ...(Number.isFinite(availableInBestWarehouse)
        ? { availableInBestWarehouse: availableInBestWarehouse as number }
        : {}),
      ...(warehouses?.length ? { warehouses } : {}),
    })
  }
  const real = out.filter((f) => isCodRealInsufficientStockFailure(f))
  if (real.length === 0) {
    return null
  }
  return real
}

function parseCustomerBlacklistedPayload(body: unknown): {
  customerName: string | null
  customerPhone: string | null
} | null {
  if (!body || typeof body !== 'object') return null
  let o = body as Record<string, unknown>
  if (
    typeof o.message === 'object' &&
    o.message !== null &&
    !Array.isArray(o.message) &&
    o.error === undefined
  ) {
    o = o.message as Record<string, unknown>
  }
  if (o.error !== 'CUSTOMER_BLACKLISTED') return null
  return {
    customerName: typeof o.customerName === 'string' ? o.customerName : null,
    customerPhone: typeof o.customerPhone === 'string' ? o.customerPhone : null,
  }
}

function userCanForceBlacklistConfirm(user: AuthUser | null): boolean {
  if (!user) return false
  if (user.isSuperAdmin) return true
  return user.roles.some((r) => /admin/i.test(r.slug))
}

export function CodConfirmationsPage() {
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const { token, user } = useAuth()
  const {
    isReady: fulfillmentNavReady,
    hasConnectedStore,
    showConfirmationPage,
    deliveryDropdownOptions,
  } = useFulfillmentNavigation()
  const codMaxAttemptsInputId = useId()
  const codManualOrderSettingsFormId = useId()
  const scheduleCallbackFormId = useId()
  const disqualifyFormId = useId()
  const {
    order: columnOrder,
    visibleColumnOrder,
    setColumnHidden,
    widthOf,
    moveColumn,
    beginResize,
    clearColumnWidth,
    resetLayout,
    isCustomLayout,
    skeletonColumnWidths,
    skeletonTableMinWidth,
  } = useCodTableColumnLayout()
  const [draggingColumnId, setDraggingColumnId] = useState<CodColumnId | null>(null)
  const [dragOverColumnId, setDragOverColumnId] = useState<CodColumnId | null>(null)
  const queryClient = useQueryClient()
  const [stores, setStores] = useState<ShopifyStore[]>([])
  const [selectedShopDomain, setSelectedShopDomain] = useState<string | null>(getActiveShopifyShopDomain())
  const [confirmationsByOrderId, setConfirmationsByOrderId] = useState<Record<string, CodOrderConfirmation>>({})
  const confirmationsSnapshotRef = useRef(confirmationsByOrderId)
  useEffect(() => {
    confirmationsSnapshotRef.current = confirmationsByOrderId
  }, [confirmationsByOrderId])
  const [loadingStores, setLoadingStores] = useState(true)
  const [savingOrderId, setSavingOrderId] = useState<number | null>(null)
  /** Menu « Marquer… » (colonne statut) : contrôlé pour se fermer tout de suite au clic (moins de sensation de blocage). */
  const [markStatusMenuOrderId, setMarkStatusMenuOrderId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stockMappingWarning, setStockMappingWarning] = useState<string | null>(null)
  const [pageSize, setPageSize] = useState<CodPageSize>(() => getStoredCodPageSize(25))
  const [page, setPage] = useState(0)
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([])
  const [pageCursor, setPageCursor] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const initialCodPeriod = useMemo(() => defaultCodPeriodYmd(), [])
  const [periodFrom, setPeriodFrom] = useState(initialCodPeriod.from)
  const [periodTo, setPeriodTo] = useState(initialCodPeriod.to)
  const [codStatusFilter, setCodStatusFilter] = useState<CodStatusFilter>('all')
  const [financialFilter, setFinancialFilter] = useState<FinancialFilter>('all')
  const [codPaymentFilter, setCodPaymentFilter] = useState<CodPaymentFilter>('all')
  const [selectedRowIds, setSelectedRowIds] = useState<Set<number>>(new Set())

  const [codSettings, setCodSettings] = useState<CodAppSettings | null>(null)
  const [codDraft, setCodDraft] = useState('')
  const [purchaseReasonsLocal, setPurchaseReasonsLocal] = useState<CodPurchaseReasonOption[]>([])
  const [manualSourcesLocal, setManualSourcesLocal] = useState<ManualOrderSourceOption[]>([])
  const [markMenuLocal, setMarkMenuLocal] = useState<CodMarkMenuItem[]>([])
  const [disqualMenuLocal, setDisqualMenuLocal] = useState<CodDisqualReasonItem[]>([])
  const purchaseReasonsHydratedRef = useRef(false)
  const manualOrderSettingsHydratedRef = useRef(false)
  const markMenuHydratedRef = useRef(false)
  const disqualMenuHydratedRef = useRef(false)
  const markMenuScrollRef = useRef<HTMLDivElement>(null)
  const disqualMenuScrollRef = useRef<HTMLDivElement>(null)
  const purchaseReasonsScrollRef = useRef<HTMLDivElement>(null)
  const codSettingsRowFocusRef = useRef<{ section: CodSettingsMenuScrollSection; id: string } | null>(
    null,
  )
  const stockPreviewSeqRef = useRef(0)
  /** Évite les doubles clics sur « Marquer » sans verrouiller toute la ligne (perception lente). */
  const codMarkMenuSaveInFlightRef = useRef<Set<number>>(new Set())
  /** Après `patchCodOrdersQueryCache` / revert sur le cache « cod-orders », évite un second `setConfirmationsByOrderId` depuis l’effet de sync (double rendu + recalcul lourd de la table). */
  const skipNextCodConfirmationsSyncFromQueryRef = useRef(false)
  const [codSettingsLoading, setCodSettingsLoading] = useState(true)
  const [codSettingsError, setCodSettingsError] = useState<string | null>(null)
  const [fulfillmentSettings, setFulfillmentSettings] = useState<FulfillmentAppSettings | null>(null)
  const [fulfillmentSettingsLoading, setFulfillmentSettingsLoading] = useState(true)
  const [fulfillmentSettingsRefresh, setFulfillmentSettingsRefresh] = useState(0)

  const channelIntegrationsQ = useQuery({
    queryKey: channelIntegrationsQueryKey(user?.tenantId),
    queryFn: () => listInventoryChannelIntegrations(token!, user?.tenantId),
    enabled: Boolean(token),
    staleTime: CHANNEL_INTEGRATIONS_STALE_MS,
    refetchOnWindowFocus: false,
  })

  const fulfillmentChannelIntegrationId = useMemo(() => {
    const domain = selectedShopDomain?.trim().toLowerCase()
    if (!domain || !channelIntegrationsQ.data?.length) return undefined
    return channelIntegrationsQ.data.find(
      (i) => i.type === 'SHOPIFY' && (i.shopDomain ?? '').trim().toLowerCase() === domain,
    )?.id
  }, [channelIntegrationsQ.data, selectedShopDomain])
  const [codSettingsSaving, setCodSettingsSaving] = useState(false)
  const [codSettingsFeedback, setCodSettingsFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [codSettingsModalOpen, setCodSettingsModalOpen] = useState(false)
  const [confirmModalOrder, setConfirmModalOrder] = useState<ShopifyOrder | null>(null)
  /** Incrémenté à chaque ouverture de la modale de confirmation (réhydratation du brouillon dans le sous-arbre isolé). */
  const [confirmOpenSeq, setConfirmOpenSeq] = useState(0)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [confirmInsufficientStock, setConfirmInsufficientStock] = useState<
    CodInsufficientStockFailure[] | null
  >(null)
  const [confirmStockPreviewLoading, setConfirmStockPreviewLoading] = useState(false)
  const [confirmWarehouseOptions, setConfirmWarehouseOptions] = useState<
    CodPreparationWarehouseOption[]
  >([])
  const [confirmWarehouseLoading, setConfirmWarehouseLoading] = useState(false)
  const [codBlacklistWarn, setCodBlacklistWarn] = useState<{
    customerName: string | null
    customerPhone: string | null
  } | null>(null)
  const [scheduleModalOrder, setScheduleModalOrder] = useState<ShopifyOrder | null>(null)
  const [scheduleDraftAt, setScheduleDraftAt] = useState('')
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const [disqualifyModalOrder, setDisqualifyModalOrder] = useState<ShopifyOrder | null>(null)
  const [disqualifyReasonSlug, setDisqualifyReasonSlug] = useState('')
  const [disqualifyModalError, setDisqualifyModalError] = useState<string | null>(null)
  const [orderDetailsModalOrder, setOrderDetailsModalOrder] = useState<ShopifyOrder | null>(null)
  const [blacklistBusy, setBlacklistBusy] = useState(false)

  const loadCodSettings = useCallback(async (force = false) => {
    if (!token) {
      setCodSettings(null)
      setCodSettingsError(null)
      setCodDraft('')
      setCodSettingsLoading(false)
      return
    }
    const cacheHit = !force && codAppSettingsCacheIsFresh(token)
    setCodSettingsLoading(!cacheHit)
    setCodSettingsError(null)
    try {
      const data = await getCodAppSettings(token, { force })
      const base: CodAppSettings = {
        codMaxCallAttempts: data.codMaxCallAttempts,
        codMarkMenuItems: data.codMarkMenuItems,
        codDisqualReasonItems: data.codDisqualReasonItems,
        codEnabledMarkStatuses:
          data.codEnabledMarkStatuses?.length > 0
            ? data.codEnabledMarkStatuses
            : markOptions.map((o) => o.value),
        codDisqualificationReasonSlugs:
          data.codDisqualificationReasonSlugs?.length > 0
            ? data.codDisqualificationReasonSlugs
            : codDisqualificationReasonOptions.map((o) => o.slug),
        codPurchaseReasons: data.codPurchaseReasons ?? [],
        codManualOrderSources: data.codManualOrderSources,
      }
      setCodSettings(mergeCodAppSettingsForUi(base))
      setCodDraft(String(data.codMaxCallAttempts))
    } catch (e) {
      setCodSettingsError(e instanceof ApiError ? e.message : 'Chargement impossible')
      setCodSettings(null)
    } finally {
      setCodSettingsLoading(false)
    }
  }, [token])

  useEffect(() => {
    return onFulfillmentChanged(() => {
      setFulfillmentSettingsRefresh((n) => n + 1)
    })
  }, [])

  useEffect(() => {
    if (!token) {
      setFulfillmentSettings(null)
      setFulfillmentSettingsLoading(false)
      return
    }
    if (channelIntegrationsQ.isLoading) return
    setFulfillmentSettingsLoading(true)
    let cancelled = false
    ;(async () => {
      try {
        const data = await getFulfillmentAppSettings(token, {
          force: fulfillmentSettingsRefresh > 0,
          channelIntegrationId: fulfillmentChannelIntegrationId,
        })
        if (!cancelled) setFulfillmentSettings(data)
      } catch {
        if (!cancelled) setFulfillmentSettings(null)
      } finally {
        if (!cancelled) setFulfillmentSettingsLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    token,
    fulfillmentChannelIntegrationId,
    fulfillmentSettingsRefresh,
    channelIntegrationsQ.isLoading,
  ])

  const tenantCodDeliveryOptions = useMemo(
    () => tenantCodDeliveryNavOptions(fulfillmentSettings, deliveryDropdownOptions),
    [fulfillmentSettings, deliveryDropdownOptions],
  )

  const enabledMarkOptions = useMemo(() => {
    const rows = codSettings?.codMarkMenuItems?.length
      ? codSettings.codMarkMenuItems
      : codSettings
        ? deriveCodMarkMenuItemsForUi(codSettings)
        : null
    if (rows?.length) {
      return rows.map((r) => ({
        value: r.value as CodConfirmationStatus,
        label: r.label,
      }))
    }
    const list = codSettings?.codEnabledMarkStatuses
    if (!list?.length) return markOptions
    const enabled = new Set(list)
    return markOptions.filter((o) => enabled.has(o.value))
  }, [codSettings])

  const enabledDisqualReasonOptions = useMemo(() => {
    const rows = codSettings?.codDisqualReasonItems?.length
      ? codSettings.codDisqualReasonItems
      : codSettings
        ? deriveCodDisqualReasonItemsForUi(codSettings)
        : null
    if (rows?.length) {
      return rows.map((r) => ({ slug: r.slug, label: r.label }))
    }
    const list = codSettings?.codDisqualificationReasonSlugs
    if (!list?.length) return codDisqualificationReasonOptions
    const enabled = new Set(list)
    return codDisqualificationReasonOptions.filter((o) => enabled.has(o.slug))
  }, [codSettings])

  const purchaseReasonsDirty = useMemo(() => {
    if (!codSettings) return false
    return (
      serializePurchaseReasonsForCompare(purchaseReasonsLocal) !==
      serializePurchaseReasonsForCompare(deriveCodPurchaseReasonsForUi(codSettings))
    )
  }, [purchaseReasonsLocal, codSettings])

  const markMenuDirty = useMemo(() => {
    if (!codSettings) return false
    return (
      serializeMarkMenuForCompare(markMenuLocal) !==
      serializeMarkMenuForCompare(deriveCodMarkMenuItemsForUi(codSettings))
    )
  }, [markMenuLocal, codSettings])

  const disqualMenuDirty = useMemo(() => {
    if (!codSettings) return false
    return (
      serializeDisqualMenuForCompare(disqualMenuLocal) !==
      serializeDisqualMenuForCompare(deriveCodDisqualReasonItemsForUi(codSettings))
    )
  }, [disqualMenuLocal, codSettings])

  const manualOrderSettingsDirty = useMemo(() => {
    if (!codSettings) return false
    return (
      serializeManualOrderSourcesForCompare(manualSourcesLocal) !==
      serializeManualOrderSourcesForCompare(deriveManualOrderSourcesForUi(codSettings))
    )
  }, [manualSourcesLocal, codSettings])

  useEffect(() => {
    if (!codSettingsModalOpen) {
      purchaseReasonsHydratedRef.current = false
      manualOrderSettingsHydratedRef.current = false
      markMenuHydratedRef.current = false
      disqualMenuHydratedRef.current = false
      return
    }
    if (!codSettings) return
    if (!purchaseReasonsHydratedRef.current) {
      setPurchaseReasonsLocal(deriveCodPurchaseReasonsForUi(codSettings).map((r) => ({ ...r })))
      purchaseReasonsHydratedRef.current = true
    }
    if (!manualOrderSettingsHydratedRef.current) {
      setManualSourcesLocal(deriveManualOrderSourcesForUi(codSettings).map((r) => ({ ...r })))
      manualOrderSettingsHydratedRef.current = true
    }
    if (!markMenuHydratedRef.current) {
      setMarkMenuLocal(deriveCodMarkMenuItemsForUi(codSettings).map((r) => ({ ...r })))
      markMenuHydratedRef.current = true
    }
    if (!disqualMenuHydratedRef.current) {
      setDisqualMenuLocal(deriveCodDisqualReasonItemsForUi(codSettings).map((r) => ({ ...r })))
      disqualMenuHydratedRef.current = true
    }
  }, [codSettingsModalOpen, codSettings])

  useLayoutEffect(() => {
    const pending = codSettingsRowFocusRef.current
    if (!pending) return
    const scrollEl =
      pending.section === 'mark'
        ? markMenuScrollRef.current
        : pending.section === 'disqual'
          ? disqualMenuScrollRef.current
          : purchaseReasonsScrollRef.current
    const attr = COD_SETTINGS_ROW_DATA_ATTR[pending.section]
    const row = scrollEl?.querySelector<HTMLElement>(`[${attr}="${CSS.escape(pending.id)}"]`)
    codSettingsRowFocusRef.current = null
    if (!row) return
    row.scrollIntoView({ block: 'end', behavior: 'smooth' })
    const input = row.querySelector<HTMLInputElement>('input:not([disabled])')
    input?.focus({ preventScroll: true })
  }, [markMenuLocal, disqualMenuLocal, purchaseReasonsLocal])

  useEffect(() => {
    if (!disqualifyModalOrder) return
    const first = enabledDisqualReasonOptions[0]?.slug ?? ''
    setDisqualifyReasonSlug(first)
    setDisqualifyModalError(null)
  }, [disqualifyModalOrder, enabledDisqualReasonOptions])

  const loadStores = useCallback(
    async (force = false) => {
      if (!token) return
      if (!force) {
        const hit = getShopifyStoresSessionCache()
        if (hit) {
          setStores(hit)
          if (!selectedShopDomain && hit.length === 1) {
            setSelectedShopDomain(hit[0].shopDomain)
            setActiveShopifyShopDomain(hit[0].shopDomain)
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
        if (!selectedShopDomain && rows.length === 1) {
          setSelectedShopDomain(rows[0].shopDomain)
          setActiveShopifyShopDomain(rows[0].shopDomain)
        }
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Chargement des boutiques impossible.')
        setStores([])
      } finally {
        setLoadingStores(false)
      }
    },
    [token, selectedShopDomain],
  )

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300)
    return () => clearTimeout(t)
  }, [searchQuery])

  const codOrdersQueryKey = useMemo(
    () =>
      [
        'cod-orders',
        selectedShopDomain,
        page,
        pageCursor,
        pageSize,
        debouncedSearch,
        codStatusFilter,
        financialFilter,
        codPaymentFilter,
        periodFrom,
        periodTo,
      ] as const,
    [
      selectedShopDomain,
      page,
      pageCursor,
      pageSize,
      debouncedSearch,
      codStatusFilter,
      financialFilter,
      codPaymentFilter,
      periodFrom,
      periodTo,
    ],
  )

  const patchCodOrdersQueryCache = useCallback(
    (orderId: number, row: CodOrderConfirmation) => {
      skipNextCodConfirmationsSyncFromQueryRef.current = true
      queryClient.setQueryData<CodOrdersQueryData>(codOrdersQueryKey, (old) => {
        if (!old) return old
        const key = String(orderId)
        const confirmations = { ...old.confirmations, [key]: row }
        const dropsOffFilteredView =
          codStatusFilter !== 'all' && row.status !== codStatusFilter
        if (!dropsOffFilteredView) {
          return { ...old, confirmations }
        }
        const nextData = old.data.filter((o) => o.id !== orderId)
        const newTotal = Math.max(0, old.pagination.total - 1)
        const perPage = old.pagination.per_page
        const lastPage = Math.max(1, Math.ceil(newTotal / perPage))
        return {
          ...old,
          data: nextData,
          confirmations,
          pagination: {
            ...old.pagination,
            total: newTotal,
            last_page: lastPage,
          },
        }
      })
    },
    [queryClient, codOrdersQueryKey, codStatusFilter],
  )

  const patchOrderWarehouseInCodCache = useCallback(
    (orderId: number, warehouseId: string, warehouseName: string | null) => {
      queryClient.setQueryData<CodOrdersQueryData>(codOrdersQueryKey, (old) => {
        if (!old) return old
        return {
          ...old,
          data: old.data.map((o) =>
            o.id === orderId ? { ...o, warehouseId, warehouseName: warehouseName ?? o.warehouseName } : o,
          ),
        }
      })
    },
    [queryClient, codOrdersQueryKey],
  )

  /** Annule une mise à jour optimiste sans refetch complet (sauf si aucune conf précédente). */
  const revertCodOptimisticOnError = useCallback(
    (order: ShopifyOrder, prevSnapshot: CodOrderConfirmation | undefined) => {
      const key = String(order.id)
      if (!prevSnapshot) {
        void queryClient.invalidateQueries({ queryKey: codOrdersQueryKey })
        return
      }
      setConfirmationsByOrderId((p) => ({ ...p, [key]: prevSnapshot }))
      skipNextCodConfirmationsSyncFromQueryRef.current = true
      queryClient.setQueryData<CodOrdersQueryData>(codOrdersQueryKey, (old) => {
        if (!old) return old
        const confirmations = { ...old.confirmations, [key]: prevSnapshot }
        const matchesFilter =
          codStatusFilter === 'all' || prevSnapshot.status === codStatusFilter
        const idx = old.data.findIndex((o) => o.id === order.id)
        if (matchesFilter && idx < 0) {
          const newTotal = old.pagination.total + 1
          const perPage = old.pagination.per_page
          const lastPage = Math.max(1, Math.ceil(newTotal / perPage))
          return {
            ...old,
            data: [...old.data, order],
            confirmations,
            pagination: {
              ...old.pagination,
              total: newTotal,
              last_page: lastPage,
            },
          }
        }
        return { ...old, confirmations }
      })
    },
    [queryClient, codOrdersQueryKey, codStatusFilter],
  )

  const ordersQuery = useQuery({
    queryKey: codOrdersQueryKey,
    enabled: !!token && !!selectedShopDomain,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const range = createdAtRangeForApi(periodFrom, periodTo)
      const tenantId = user?.tenantId ?? undefined
      const pageRes = await listCodOrdersTablePage(token!, {
        shopDomain: selectedShopDomain!,
        page: page + 1,
        per_page: pageSize,
        cursor: pageCursor,
        search: debouncedSearch || undefined,
        ...(codStatusFilter !== 'all' ? { cod_status: codStatusFilter } : {}),
        financial: financialFilter,
        payment_type: codPaymentFilter,
        ...range,
        tenantId,
      })
      const ids = pageRes.data.map((o) => o.id)
      const confs =
        ids.length > 0
          ? await listCodConfirmations(token!, selectedShopDomain!, ids, tenantId)
          : []
      const confirmations = Object.fromEntries(confs.map((c) => [c.orderId, c]))
      return { ...pageRes, confirmations }
    },
    staleTime: 30_000,
    gcTime: 5 * 60_000,
  })

  useEffect(() => {
    if (!ordersQuery.data?.confirmations) return
    if (skipNextCodConfirmationsSyncFromQueryRef.current) {
      skipNextCodConfirmationsSyncFromQueryRef.current = false
      return
    }
    setConfirmationsByOrderId(ordersQuery.data.confirmations)
  }, [ordersQuery.data?.confirmations])

  const pagination = ordersQuery.data?.pagination
  const hasNextCodPage = Boolean(ordersQuery.data?.hasMore && ordersQuery.data?.nextCursor)
  const totalOrders = pagination?.total ?? 0
  const perPageResolved = Math.max(1, pagination?.per_page ?? pageSize)
  const cursorNavPageCount = Math.max(1, cursorStack.length + 1 + (hasNextCodPage ? 1 : 0))
  const inferredLastFromTotal =
    pagination && totalOrders > 0
      ? Math.max(1, Math.ceil(totalOrders / perPageResolved))
      : null
  /** Pages affichées (ellipses) : API + estimation à partir du total, sans être inférieur à la navigation par curseurs. */
  const displayPageCount = Math.max(
    1,
    inferredLastFromTotal ?? 0,
    pagination?.last_page ?? 1,
    cursorNavPageCount,
  )
  const safePage = Math.min(page, cursorNavPageCount - 1)
  const displayCurrentOneBased = Math.min(
    displayPageCount,
    Math.max(1, pagination?.current_page ?? safePage + 1),
  )
  const pagedOrders = ordersQuery.data?.data ?? []

  const codTableRows = useMemo((): CodTableRow[] => {
    const normToOrders = new Map<string, ShopifyOrder[]>()
    for (const o of pagedOrders) {
      const conf = confirmationsByOrderId[String(o.id)]
      const norm = normalizeCodPhone1ForDoublon(codOrderPrimaryPhoneForDoublon(o, conf))
      if (!norm) continue
      const list = normToOrders.get(norm) ?? []
      list.push(o)
      normToOrders.set(norm, list)
    }

    const mergeNorms = new Set<string>()
    for (const [norm, orders] of normToOrders) {
      if (orders.length >= 2 && orders.some((x) => x.is_doublon)) {
        mergeNorms.add(norm)
      }
    }

    const seenOrderIds = new Set<number>()
    const rows: CodTableRow[] = []

    for (const o of pagedOrders) {
      if (seenOrderIds.has(o.id)) continue
      const conf = confirmationsByOrderId[String(o.id)]
      const norm = normalizeCodPhone1ForDoublon(codOrderPrimaryPhoneForDoublon(o, conf))
      if (!norm || !mergeNorms.has(norm)) {
        rows.push({ type: 'single', order: o })
        continue
      }
      const group = normToOrders.get(norm) ?? [o]
      const sortedOldestFirst = [...group].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      )
      for (const x of group) seenOrderIds.add(x.id)
      rows.push({
        type: 'doublon_group',
        orders: sortedOldestFirst,
        representative: sortedOldestFirst[0]!,
      })
    }
    const indexed = rows.map((row, i) => ({ row, i }))
    indexed.sort((a, b) => {
      const pa = codTableRowPinnedForDueCallback(a.row, confirmationsByOrderId) ? 0 : 1
      const pb = codTableRowPinnedForDueCallback(b.row, confirmationsByOrderId) ? 0 : 1
      if (pa !== pb) return pa - pb
      return a.i - b.i
    })
    return indexed.map((x) => x.row)
  }, [pagedOrders, confirmationsByOrderId])
  const displayedRowIds = useMemo(
    () => codTableRows.map((r) => (r.type === 'doublon_group' ? r.representative.id : r.order.id)),
    [codTableRows],
  )
  const allDisplayedSelected =
    displayedRowIds.length > 0 && displayedRowIds.every((id) => selectedRowIds.has(id))

  const exportRows = useMemo<ExportRow[]>(
    () =>
      codTableRows.map((row) => {
        const order = row.type === 'doublon_group' ? row.representative : row.order
        const conf = confirmationsByOrderId[String(order.id)]
        const orderFc = order.fulfillmentConfigType ?? conf?.fulfillmentConfigType
        return {
          Order: order.name,
          Client: customerLabel(order),
          Paiement: order.financial_status || '—',
          Livraison:
            conf?.deliveryType == null
              ? '—'
              : codDeliveryTypeUiLabel(conf.deliveryType, fulfillmentSettings, orderFc),
          Total: `${order.total_price} ${order.currency}`,
          Statut: deliveryStatusLabel(
            conf?.deliveryType,
            conf?.internalDeliveryStatus,
            fulfillmentSettings,
            orderFc,
            conf?.status,
            {
              erpOrderStatus: order.erp_order_status,
              orderExecutionFulfillmentType: order.executionFulfillmentType,
            },
          ),
          Creee: dtf.format(new Date(order.created_at)),
        }
      }),
    [codTableRows, confirmationsByOrderId, fulfillmentSettings],
  )
  const exportRowsForAction = useMemo(() => {
    if (selectedRowIds.size === 0) return exportRows
    return codTableRows
      .map((row) => (row.type === 'doublon_group' ? row.representative : row.order))
      .filter((order) => selectedRowIds.has(order.id))
      .map((order) => {
        const conf = confirmationsByOrderId[String(order.id)]
        const orderFc = order.fulfillmentConfigType ?? conf?.fulfillmentConfigType
        return {
          Order: order.name,
          Client: customerLabel(order),
          Paiement: order.financial_status || '—',
          Livraison:
            conf?.deliveryType == null
              ? '—'
              : codDeliveryTypeUiLabel(conf.deliveryType, fulfillmentSettings, orderFc),
          Total: `${order.total_price} ${order.currency}`,
          Statut: deliveryStatusLabel(
            conf?.deliveryType,
            conf?.internalDeliveryStatus,
            fulfillmentSettings,
            orderFc,
            conf?.status,
            {
              erpOrderStatus: order.erp_order_status,
              orderExecutionFulfillmentType: order.executionFulfillmentType,
            },
          ),
          Creee: dtf.format(new Date(order.created_at)),
        }
      })
  }, [selectedRowIds, exportRows, codTableRows, confirmationsByOrderId, fulfillmentSettings])

  useEffect(() => {
    setSelectedRowIds((prev) => {
      const allowed = new Set(displayedRowIds)
      const next = new Set<number>()
      prev.forEach((id) => {
        if (allowed.has(id)) next.add(id)
      })
      if (next.size === prev.size) {
        let same = true
        for (const id of prev) {
          if (!next.has(id)) {
            same = false
            break
          }
        }
        if (same) return prev
      }
      return next
    })
  }, [displayedRowIds])

  useEffect(() => {
    const lp = ordersQuery.data?.pagination.last_page ?? 1
    setPage((p) => Math.min(p, Math.max(0, lp - 1)))
  }, [ordersQuery.data?.pagination.last_page])

  useEffect(() => {
    setPage(0)
    setPageCursor(null)
    setCursorStack([])
  }, [
    debouncedSearch,
    codStatusFilter,
    financialFilter,
    codPaymentFilter,
    periodFrom,
    periodTo,
    selectedShopDomain,
  ])

  useEffect(() => {
    setSearchQuery('')
    setPeriodFrom('')
    setPeriodTo('')
    setCodStatusFilter('all')
    setFinancialFilter('all')
    setCodPaymentFilter('all')
  }, [selectedShopDomain])

  useEffect(() => {
    if (!token) return
    void loadStores(false)
  }, [token, loadStores])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    const run = () => {
      if (!cancelled) void loadCodSettings()
    }
    let idleHandle = 0
    let timeoutHandle = 0
    if (typeof window.requestIdleCallback === 'function') {
      idleHandle = window.requestIdleCallback(run, { timeout: 2200 })
    } else {
      timeoutHandle = window.setTimeout(run, 1)
    }
    return () => {
      cancelled = true
      if (idleHandle && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleHandle)
      }
      if (timeoutHandle) window.clearTimeout(timeoutHandle)
    }
  }, [token, loadCodSettings])

  useEffect(() => {
    if (!user?.isSuperAdmin) setCodSettingsModalOpen(false)
  }, [user?.isSuperAdmin])

  useEffect(() => {
    if (!selectedShopDomain) return
    setActiveShopifyShopDomain(selectedShopDomain)
  }, [selectedShopDomain])

  const persistCodConfirmation = useCallback(
    async (
      order: ShopifyOrder,
      updates: Partial<{
        status: CodConfirmationStatus
        deliveryType: CodDeliveryType | null
        deliveryUiOption: DeliveryUiOption | null
        disqualifiedReasonSlug: string
        force?: boolean
      }>,
      /** État utilisé pour le corps de requête (ex. avant mise à jour optimiste). */
      baseConf?: CodOrderConfirmation,
    ): Promise<CodOrderConfirmation | undefined> => {
      if (!token || !selectedShopDomain) return undefined
      const key = String(order.id)
      const conf = baseConf ?? confirmationsSnapshotRef.current[key]
      const status = updates.status ?? conf?.status ?? 'pending'
      const includeDelivery = Object.prototype.hasOwnProperty.call(updates, 'deliveryType')
      const includeDeliveryUiOption = Object.prototype.hasOwnProperty.call(
        updates,
        'deliveryUiOption',
      )
      const includeDisqualReason = Object.prototype.hasOwnProperty.call(
        updates,
        'disqualifiedReasonSlug',
      )
      const includeForce = Object.prototype.hasOwnProperty.call(updates, 'force')
      const statusExplicit = Object.prototype.hasOwnProperty.call(updates, 'status')
      const bumpCallAttempt = statusExplicit && status === 'called'
      const shopPhone = phoneFromOrder(order)
      const mergedPhone = conf?.customerPhone?.trim() || (shopPhone === '—' ? '' : shopPhone)
      return await upsertCodConfirmation(token, {
        shopDomain: selectedShopDomain,
        orderId: order.id,
        status,
        customerName: conf?.customerName?.trim() || customerLabel(order),
        customerPhone: mergedPhone || undefined,
        notes: conf?.notes?.trim() || undefined,
        ...(bumpCallAttempt ? { bumpCallAttempt: true } : {}),
        ...(includeDelivery ? { deliveryType: updates.deliveryType ?? null } : {}),
        ...(includeDeliveryUiOption && updates.deliveryUiOption != null
          ? { deliveryUiOption: updates.deliveryUiOption }
          : {}),
        ...(includeDisqualReason ? { disqualifiedReasonSlug: updates.disqualifiedReasonSlug } : {}),
        ...(includeForce && updates.force === true ? { force: true } : {}),
      })
    },
    [token, selectedShopDomain],
  )

  const persistCodSnapshotRef = useRef(persistCodConfirmation)
  useEffect(() => {
    persistCodSnapshotRef.current = persistCodConfirmation
  }, [persistCodConfirmation])

  function updateStatus(order: ShopifyOrder, status: CodConfirmationStatus) {
    if (!selectedShopDomain) return
    if (codMarkMenuSaveInFlightRef.current.has(order.id)) return
    codMarkMenuSaveInFlightRef.current.add(order.id)
    const key = String(order.id)
    const prevSnapshot = confirmationsSnapshotRef.current[key]
    const bumpCallAttempt = status === 'called'
    const optimistic = mergeOptimisticCodConfirmation(prevSnapshot, order, selectedShopDomain, {
      status,
      bumpCallAttempt,
    })
    setConfirmationsByOrderId((p) => ({ ...p, [key]: optimistic }))
    patchCodOrdersQueryCache(order.id, optimistic)
    queueMicrotask(() => {
      void (async () => {
        try {
          const row = await persistCodSnapshotRef.current(order, { status }, prevSnapshot)
          if (!row) return
          setConfirmationsByOrderId((prev) => ({ ...prev, [key]: row }))
          patchCodOrdersQueryCache(order.id, row)
        } catch (e) {
          setError(e instanceof ApiError ? e.message : 'Mise à jour impossible.')
          revertCodOptimisticOnError(order, prevSnapshot)
        } finally {
          codMarkMenuSaveInFlightRef.current.delete(order.id)
        }
      })()
    })
  }

  function applyCallCapDisqualify(order: ShopifyOrder) {
    if (!selectedShopDomain) return
    if (codMarkMenuSaveInFlightRef.current.has(order.id)) return
    codMarkMenuSaveInFlightRef.current.add(order.id)
    const slug =
      enabledDisqualReasonOptions.find((o) => o.slug === 'tentatives_appel_max')?.slug ??
      enabledDisqualReasonOptions[0]?.slug ??
      ''
    if (!slug.trim()) {
      setError('Aucun motif d’annulation activé (paramètres super-admin).')
      codMarkMenuSaveInFlightRef.current.delete(order.id)
      return
    }
    const key = String(order.id)
    const prevSnapshot = confirmationsSnapshotRef.current[key]
    const optimistic = mergeOptimisticCodConfirmation(prevSnapshot, order, selectedShopDomain, {
      status: 'disqualified',
      disqualifiedReasonSlug: slug.trim(),
      bumpCallAttempt: true,
    })
    setConfirmationsByOrderId((p) => ({ ...p, [key]: optimistic }))
    patchCodOrdersQueryCache(order.id, optimistic)
    queueMicrotask(() => {
      void (async () => {
        try {
          const row = await persistCodSnapshotRef.current(
            order,
            { status: 'called', disqualifiedReasonSlug: slug.trim() },
            prevSnapshot,
          )
          if (!row) return
          setConfirmationsByOrderId((prev) => ({ ...prev, [key]: row }))
          patchCodOrdersQueryCache(order.id, row)
        } catch (e) {
          setError(e instanceof ApiError ? e.message : 'Mise à jour impossible.')
          revertCodOptimisticOnError(order, prevSnapshot)
        } finally {
          codMarkMenuSaveInFlightRef.current.delete(order.id)
        }
      })()
    })
  }

  async function submitDisqualify() {
    if (!disqualifyModalOrder || !selectedShopDomain) return
    if (!disqualifyReasonSlug) {
      setDisqualifyModalError('Choisissez un motif d’annulation.')
      return
    }
    setDisqualifyModalError(null)
    const order = disqualifyModalOrder
    const key = String(order.id)
    const prevSnapshot = confirmationsByOrderId[key]
    const optimistic = mergeOptimisticCodConfirmation(prevSnapshot, order, selectedShopDomain, {
      status: 'disqualified',
      disqualifiedReasonSlug: disqualifyReasonSlug,
    })
    setConfirmationsByOrderId((p) => ({ ...p, [key]: optimistic }))
    patchCodOrdersQueryCache(order.id, optimistic)
    setSavingOrderId(disqualifyModalOrder.id)
    try {
      const row = await persistCodConfirmation(
        order,
        {
          status: 'disqualified',
          disqualifiedReasonSlug: disqualifyReasonSlug,
        },
        prevSnapshot,
      )
      if (!row) return
      setConfirmationsByOrderId((prev) => ({ ...prev, [key]: row }))
      patchCodOrdersQueryCache(order.id, row)
      setDisqualifyModalOrder(null)
    } catch (e) {
      setDisqualifyModalError(
        e instanceof ApiError ? e.message : 'Mise à jour impossible.',
      )
      revertCodOptimisticOnError(order, prevSnapshot)
    } finally {
      setSavingOrderId(null)
    }
  }

  async function toggleCustomerBlacklist(order: ShopifyOrder, phone: string, next: boolean) {
    const dialable = orderDialablePhone(order, confirmationsByOrderId[String(order.id)])
    if (!token || !dialable || !phonesMatchForBlacklist(phone, dialable)) return
    setBlacklistBusy(true)
    setError(null)
    try {
      await setCustomerBlacklist(token, dialable, next)
      const patchOrder = (row: ShopifyOrder): ShopifyOrder => {
        const rowConf = confirmationsByOrderId[String(row.id)]
        const rowPhone = orderDialablePhone(row, rowConf)
        if (!rowPhone || !phonesMatchForBlacklist(rowPhone, dialable)) return row
        return { ...row, blacklisted_customer: next }
      }
      setOrderDetailsModalOrder((prev) => (prev ? patchOrder(prev) : prev))
      queryClient.setQueriesData<CodOrdersPageResponse>(
        { queryKey: ['cod-orders'] },
        (old) =>
          old
            ? {
                ...old,
                data: old.data.map(patchOrder),
              }
            : old,
      )
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Mise à jour du client impossible.')
    } finally {
      setBlacklistBusy(false)
    }
  }

  async function saveCodMaxCallAttempts() {
    setCodSettingsFeedback(null)
    if (!token || !user?.isSuperAdmin) return
    const n = Number.parseInt(codDraft.trim(), 10)
    if (Number.isNaN(n) || n < 0 || n > 999) {
      setCodSettingsFeedback({ type: 'err', text: 'Entrez un nombre entre 0 et 999 (0 = illimité).' })
      return
    }
    setCodSettingsSaving(true)
    try {
      const next = await patchCodAppSettings(token, { codMaxCallAttempts: n })
      setCodSettings(mergeCodAppSettingsForUi(next))
      setCodDraft(String(next.codMaxCallAttempts))
      setCodSettingsFeedback({ type: 'ok', text: 'Enregistré.' })
    } catch (err) {
      setCodSettingsFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setCodSettingsSaving(false)
    }
  }

  async function saveCodMarkMenu() {
    setCodSettingsFeedback(null)
    if (!token || !user?.isSuperAdmin || !codSettings) return
    const cleaned = markMenuLocal
      .map((r) => ({
        id: r.id.trim().slice(0, 64),
        value: r.value.trim(),
        label: r.label.trim().slice(0, 200),
      }))
      .filter((r) => r.id.length > 0 && r.value.length > 0 && r.label.length > 0)
    for (const r of cleaned) {
      if (!isValidCodSettingsSlug(r.value)) {
        setCodSettingsFeedback({
          type: 'err',
          text: `Code « ${r.value} » invalide : commencez par une lettre minuscule, puis lettres, chiffres ou _ (max 64 car.).`,
        })
        return
      }
    }
    if (cleaned.length === 0) {
      setCodSettingsFeedback({
        type: 'err',
        text: 'Au moins une ligne valide (code + libellé) est requise pour le menu « Marquer ».',
      })
      return
    }
    setCodSettingsSaving(true)
    try {
      const next = await patchCodAppSettings(token, { codMarkMenuItems: cleaned })
      setCodSettings(mergeCodAppSettingsForUi(next))
      setMarkMenuLocal(deriveCodMarkMenuItemsForUi(next).map((r) => ({ ...r })))
      setCodSettingsFeedback({ type: 'ok', text: 'Enregistré.' })
    } catch (err) {
      setCodSettingsFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setCodSettingsSaving(false)
    }
  }

  async function saveCodDisqualReasonMenu() {
    setCodSettingsFeedback(null)
    if (!token || !user?.isSuperAdmin || !codSettings) return
    const cleaned = disqualMenuLocal
      .map((r) => ({
        id: r.id.trim().slice(0, 64),
        slug: r.slug.trim(),
        label: r.label.trim().slice(0, 200),
      }))
      .filter((r) => r.id.length > 0 && r.slug.length > 0 && r.label.length > 0)
    for (const r of cleaned) {
      if (!isValidCodSettingsSlug(r.slug)) {
        setCodSettingsFeedback({
          type: 'err',
          text: `Slug « ${r.slug} » invalide : commencez par une lettre minuscule, puis lettres, chiffres ou _ (max 64 car.).`,
        })
        return
      }
    }
    if (cleaned.length === 0) {
      setCodSettingsFeedback({
        type: 'err',
        text: 'Au moins une ligne valide (code + libellé) est requise pour les motifs d’annulation.',
      })
      return
    }
    setCodSettingsSaving(true)
    try {
      const next = await patchCodAppSettings(token, { codDisqualReasonItems: cleaned })
      setCodSettings(mergeCodAppSettingsForUi(next))
      setDisqualMenuLocal(deriveCodDisqualReasonItemsForUi(next).map((r) => ({ ...r })))
      setCodSettingsFeedback({ type: 'ok', text: 'Enregistré.' })
    } catch (err) {
      setCodSettingsFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setCodSettingsSaving(false)
    }
  }

  async function saveCodManualOrderSettings() {
    setCodSettingsFeedback(null)
    if (!token || !user?.isSuperAdmin || !codSettings) return
    const cleaned = manualSourcesLocal
      .map((r) => r.label.trim())
      .filter(Boolean)
    if (cleaned.length === 0) {
      setCodSettingsFeedback({ type: 'err', text: 'Ajoutez au moins une source.' })
      return
    }
    setCodSettingsSaving(true)
    try {
      const next = await patchCodAppSettings(token, {
        codManualOrderSources: cleaned,
      })
      const merged = mergeCodAppSettingsForUi(next)
      setCodSettings(merged)
      setManualSourcesLocal(deriveManualOrderSourcesForUi(merged).map((r) => ({ ...r })))
      void queryClient.invalidateQueries({ queryKey: ['app-settings', 'cod'] })
      setCodSettingsFeedback({ type: 'ok', text: 'Enregistré.' })
    } catch (err) {
      setCodSettingsFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setCodSettingsSaving(false)
    }
  }

  async function saveCodPurchaseReasons() {
    if (!token || !user?.isSuperAdmin || !codSettings) return
    const cleaned = purchaseReasonsLocal
      .map((r) => ({
        id: r.id.trim().slice(0, 64),
        label: r.label.trim().slice(0, 200),
      }))
      .filter((r) => r.id.length > 0 && r.label.length > 0)
    setCodSettingsSaving(true)
    try {
      const next = await patchCodAppSettings(token, { codPurchaseReasons: cleaned })
      const merged = mergeCodAppSettingsForUi(next)
      setCodSettings(merged)
      setPurchaseReasonsLocal(merged.codPurchaseReasons.map((r) => ({ ...r })))
      setCodSettingsFeedback({ type: 'ok', text: 'Enregistré.' })
    } catch (err) {
      setCodSettingsFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setCodSettingsSaving(false)
    }
  }

  function onCodSettingsModalOpenChange(open: boolean) {
    setCodSettingsModalOpen(open)
    if (open) {
      void loadCodSettings()
    } else {
      setCodSettingsFeedback(null)
      if (codSettings) setCodDraft(String(codSettings.codMaxCallAttempts))
    }
  }

  useLayoutEffect(() => {
    if (stores.length === 0) {
      setPageHeaderEnd(null)
      return
    }
    setPageHeaderEnd(
      <div className="flex items-center gap-2">
        {showConfirmationPage ? (
          <CreateManualCodOrderActions
            shopDomain={selectedShopDomain}
            disabled={loadingStores || !selectedShopDomain}
            onCreated={() => void queryClient.invalidateQueries({ queryKey: codOrdersQueryKey })}
          />
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              id="cod-shop-domain"
              disabled={loadingStores || stores.length === 0}
              className={codToolbarShopTriggerClass(loadingStores || stores.length === 0)}
              aria-label="Choisir la boutique Shopify"
            >
              <span className="min-w-0 truncate">{codShopDisplayLabel(selectedShopDomain, stores)}</span>
              <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className={cn(
              'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[300px]',
              COD_TOOLBAR_MENU_CONTENT_CLASS,
            )}
          >
            <DropdownMenuRadioGroup
              value={selectedShopDomain ?? COD_SHOP_NONE}
              onValueChange={(v) => setSelectedShopDomain(v === COD_SHOP_NONE ? null : v)}
            >
              <DropdownMenuRadioItem
                value={COD_SHOP_NONE}
                className="mb-1 rounded-lg border border-transparent px-2 py-2 transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
              >
                Choisir…
              </DropdownMenuRadioItem>
              {stores.map((s) => (
                <DropdownMenuRadioItem
                  key={s.id}
                  value={s.shopDomain}
                  className="mb-1 rounded-lg border border-transparent px-2 py-2 transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                >
                  {s.storeName?.trim() || s.shopDomain.split('.')[0]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {user?.isSuperAdmin ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-9 w-9 shrink-0 border-[#E5E7EB] bg-white px-0 shadow-xs dark:border-border dark:bg-card"
            aria-label="Paramètres Confirmation"
            onClick={() => setCodSettingsModalOpen(true)}
          >
            <Settings className="size-4" aria-hidden />
          </Button>
        ) : null}
      </div>,
    )
    return () => setPageHeaderEnd(null)
  }, [
    codOrdersQueryKey,
    loadingStores,
    queryClient,
    selectedShopDomain,
    setPageHeaderEnd,
    showConfirmationPage,
    stores.length,
    user?.isSuperAdmin,
  ])

  function openScheduleCallbackModal(order: ShopifyOrder) {
    const c = confirmationsByOrderId[String(order.id)]
    setScheduleError(null)
    setScheduleModalOrder(order)
    if (c?.scheduledCallAt) {
      setScheduleDraftAt(toDatetimeLocalValue(new Date(c.scheduledCallAt)))
    } else {
      setScheduleDraftAt(defaultScheduleDatetimeLocal())
    }
  }

  async function submitScheduleCallback() {
    if (!token || !selectedShopDomain || !scheduleModalOrder) return
    const order = scheduleModalOrder
    const key = String(order.id)
    const conf = confirmationsByOrderId[key]
    const raw = scheduleDraftAt.trim()
    if (!raw) {
      setScheduleError('Choisissez une date et une heure de rappel.')
      return
    }
    const parsed = new Date(raw)
    if (Number.isNaN(parsed.getTime())) {
      setScheduleError('Date ou heure invalide.')
      return
    }
    setScheduleError(null)
    const scheduledIso = parsed.toISOString()
    const optimistic = mergeOptimisticCodConfirmation(conf, order, selectedShopDomain, {
      status: 'callback_scheduled',
      scheduledCallAt: scheduledIso,
    })
    setConfirmationsByOrderId((p) => ({ ...p, [key]: optimistic }))
    patchCodOrdersQueryCache(order.id, optimistic)
    setSavingOrderId(order.id)
    try {
      const shopPhone = phoneFromOrder(order)
      const mergedPhone = conf?.customerPhone?.trim() || (shopPhone === '—' ? '' : shopPhone)
      const row = await upsertCodConfirmation(token, {
        shopDomain: selectedShopDomain,
        orderId: order.id,
        status: 'callback_scheduled',
        scheduledCallAt: scheduledIso,
        customerName: conf?.customerName?.trim() || customerLabel(order),
        customerPhone: mergedPhone || undefined,
        secondaryPhone: conf?.secondaryPhone?.trim() || undefined,
        addressLine2: conf?.addressLine2?.trim() || undefined,
        notes: conf?.notes?.trim() || undefined,
      })
      setConfirmationsByOrderId((prev) => ({ ...prev, [key]: row }))
      patchCodOrdersQueryCache(order.id, row)
      setScheduleModalOrder(null)
    } catch (e) {
      setScheduleError(e instanceof ApiError ? e.message : 'Enregistrement impossible.')
      revertCodOptimisticOnError(order, conf)
    } finally {
      setSavingOrderId(null)
    }
  }

  const ordersFetchError = ordersQuery.isError
    ? ordersQuery.error instanceof ApiError
      ? ordersQuery.error.message
      : 'Chargement des commandes impossible.'
    : null
  const tableErrorBanner = error ?? ordersFetchError
  const isStoreConnectionBanner =
    !!tableErrorBanner &&
    (tableErrorBanner.includes('n’est pas disponible pour cet espace') ||
      tableErrorBanner.includes("n'est pas disponible pour cet espace") ||
      tableErrorBanner.includes('La boutique sélectionnée n’est pas disponible pour cet espace') ||
      tableErrorBanner.includes("La boutique sélectionnée n'est pas disponible pour cet espace") ||
      tableErrorBanner.includes('n’est pas encore connectée à l’ERP') ||
      tableErrorBanner.includes("n'est pas encore connectée à l'ERP"))
  const codDeliveryUiOptions = useMemo<DeliveryUiOption[]>(
    () => [...tenantCodDeliveryOptions],
    [tenantCodDeliveryOptions],
  )
  const codDeliveryForcedOption = useMemo<DeliveryUiOption | null>(
    () => (codDeliveryUiOptions.length === 1 ? codDeliveryUiOptions[0] : null),
    [codDeliveryUiOptions],
  )
  const deferInterneExterneToPackPick = useMemo(
    () => tenantDefersInterneExterneChoiceToPackPick(tenantCodDeliveryOptions),
    [tenantCodDeliveryOptions],
  )
  const confirmModalDeliveryUiOptions = useMemo(() => {
    if (!confirmModalOrder) return codDeliveryUiOptions
    const forOrder = codConfirmDeliveryUiOptionsForOrder(
      orderFulfillmentDeliveryContext(confirmModalOrder),
      codDeliveryUiOptions,
    )
    return forOrder.length > 0 ? forOrder : codDeliveryUiOptions
  }, [confirmModalOrder, codDeliveryUiOptions])
  const confirmModalDeliveryForcedOption = useMemo(() => {
    if (!confirmModalOrder) {
      return confirmModalDeliveryUiOptions.length === 1
        ? confirmModalDeliveryUiOptions[0]!
        : null
    }
    return codConfirmForcedUiOptionForOrder(
      orderFulfillmentDeliveryContext(confirmModalOrder),
      codDeliveryUiOptions,
    )
  }, [confirmModalOrder, codDeliveryUiOptions, confirmModalDeliveryUiOptions])

  const codPurchaseReasonOptions = useMemo(
    () => (codSettings ? deriveCodPurchaseReasonsForUi(codSettings) : []),
    [codSettings],
  )

  const applyStockPreviewResponse = useCallback(
    (res: Awaited<ReturnType<typeof previewCodConfirmationStock>>, orderId: number) => {
      if (res.checked && res.ok) {
        setConfirmInsufficientStock(null)
        return
      }
      if (res.checked === false) {
        if (
          res.reason === 'ORDER_NOT_FOUND' ||
          res.reason === 'NEED_DELIVERY_UI_OPTION' ||
          res.reason === 'MANUAL_ORDER' ||
          res.reason === 'FULFILLMENT_CENTER'
        ) {
          if (res.reason === 'ORDER_NOT_FOUND') {
            console.warn('[STOCK] Order not found for preview — skipping stock check', orderId)
          }
          setConfirmInsufficientStock(null)
          return
        }
      }
      if (res.checked && !res.ok && res.failures.length > 0) {
        const real = res.failures.filter(
          (f) => f.reason === 'INSUFFICIENT_STOCK' || isCodRealInsufficientStockFailure(f),
        )
        setConfirmInsufficientStock(real.length > 0 ? real : null)
        return
      }
      setConfirmInsufficientStock(null)
    },
    [],
  )

  const loadConfirmPreparationWarehouses = useCallback(
    async (order: ShopifyOrder) => {
      if (!token || !selectedShopDomain || order.id < 0) {
        setConfirmWarehouseOptions([])
        setConfirmWarehouseLoading(false)
        return
      }
      setConfirmWarehouseLoading(true)
      try {
        const res = await listCodPreparationWarehouses(
          token,
          selectedShopDomain,
          order.id,
          user?.tenantId ?? undefined,
        )
        setConfirmWarehouseOptions(Array.isArray(res.options) ? res.options : [])
      } catch {
        setConfirmWarehouseOptions([])
      } finally {
        setConfirmWarehouseLoading(false)
      }
    },
    [token, selectedShopDomain, user?.tenantId],
  )

  const prefetchStockForConfirm = useCallback(
    async (
      order: ShopifyOrder,
      seq: number,
      opts?: { deliveryUiOption?: DeliveryUiOption; deliveryType?: CodDeliveryType },
    ) => {
      if (!token || !selectedShopDomain) {
        if (seq === stockPreviewSeqRef.current) setConfirmStockPreviewLoading(false)
        return
      }
      if (order.id < 0) {
        setConfirmInsufficientStock(null)
        if (seq === stockPreviewSeqRef.current) setConfirmStockPreviewLoading(false)
        return
      }

      const cacheKey = codStockPreviewCacheKey(selectedShopDomain, order.id, opts)
      const cached = getCachedCodStockPreview(cacheKey)
      if (cached) {
        if (seq !== stockPreviewSeqRef.current) return
        startTransition(() => applyStockPreviewResponse(cached, order.id))
        if (seq === stockPreviewSeqRef.current) setConfirmStockPreviewLoading(false)
        return
      }

      try {
        const res = await previewCodConfirmationStock(
          token,
          selectedShopDomain,
          order.id,
          user?.tenantId ?? undefined,
          opts,
        )
        setCachedCodStockPreview(cacheKey, res)
        if (seq !== stockPreviewSeqRef.current) return
        startTransition(() => applyStockPreviewResponse(res, order.id))
      } catch {
        /* précontrôle best-effort ; la confirmation refait le contrôle serveur */
      } finally {
        if (seq === stockPreviewSeqRef.current) {
          startTransition(() => setConfirmStockPreviewLoading(false))
        }
      }
    },
    [token, selectedShopDomain, user?.tenantId, applyStockPreviewResponse],
  )

  const warmStockPreviewCache = useCallback(
    async (order: ShopifyOrder) => {
      if (!token || !selectedShopDomain || order.id < 0) return
      if (deferInterneExterneToPackPick) return
      if (!codDeliveryUiOptions.includes('internal') && !codDeliveryUiOptions.includes('externe')) {
        return
      }
      const previewOpts = codPrepStockPreviewOpts(codDeliveryUiOptions, null)
      const cacheKey = codStockPreviewCacheKey(selectedShopDomain, order.id, previewOpts)
      if (getCachedCodStockPreview(cacheKey)) return
      try {
        const res = await previewCodConfirmationStock(
          token,
          selectedShopDomain,
          order.id,
          user?.tenantId ?? undefined,
          previewOpts,
        )
        setCachedCodStockPreview(cacheKey, res)
        if (confirmModalOrder?.id === order.id) {
          applyStockPreviewResponse(res, order.id)
          setConfirmStockPreviewLoading(false)
        }
      } catch {
        /* cache warm best-effort */
      }
    },
    [
      token,
      selectedShopDomain,
      user?.tenantId,
      codDeliveryUiOptions,
      deferInterneExterneToPackPick,
      confirmModalOrder?.id,
      applyStockPreviewResponse,
    ],
  )

  const stockPrefetchHoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  function scheduleStockPreviewWarm(order: ShopifyOrder) {
    if (stockPrefetchHoverTimerRef.current) clearTimeout(stockPrefetchHoverTimerRef.current)
    stockPrefetchHoverTimerRef.current = setTimeout(() => {
      stockPrefetchHoverTimerRef.current = null
      void warmStockPreviewCache(order)
    }, 180)
  }

  function openConfirmOrderModal(order: ShopifyOrder) {
    if (stockPrefetchHoverTimerRef.current) {
      clearTimeout(stockPrefetchHoverTimerRef.current)
      stockPrefetchHoverTimerRef.current = null
    }
    stockPreviewSeqRef.current += 1
    const seq = stockPreviewSeqRef.current
    const modalOpts = codConfirmDeliveryUiOptionsForOrder(
      orderFulfillmentDeliveryContext(order),
      codDeliveryUiOptions,
    )
    const forcedOpt = codConfirmForcedUiOptionForOrder(
      orderFulfillmentDeliveryContext(order),
      codDeliveryUiOptions,
    )
    const initialSelected = forcedOpt ?? modalOpts[0] ?? null
    const needsStockPreview =
      order.id > 0 &&
      codConfirmRequiresWarehousePrepAtConfirm(initialSelected, modalOpts, codDeliveryUiOptions)
    const previewOpts = codPrepStockPreviewOpts(codDeliveryUiOptions, initialSelected)
    const cacheKey =
      needsStockPreview && selectedShopDomain
        ? codStockPreviewCacheKey(selectedShopDomain, order.id, previewOpts)
        : null
    const cachedPreview = cacheKey ? getCachedCodStockPreview(cacheKey) : null

    setConfirmModalOrder(order)
    setConfirmOpenSeq((n) => n + 1)
    setConfirmError(null)
    setConfirmInsufficientStock(null)
    setCodBlacklistWarn(null)
    setConfirmWarehouseOptions([])

    if (needsStockPreview) {
      setConfirmWarehouseLoading(true)
      void loadConfirmPreparationWarehouses(order)
    } else {
      setConfirmWarehouseLoading(false)
    }

    if (!needsStockPreview) {
      setConfirmStockPreviewLoading(false)
      return
    }

    if (cachedPreview) {
      applyStockPreviewResponse(cachedPreview, order.id)
      setConfirmStockPreviewLoading(false)
      return
    }

    setConfirmStockPreviewLoading(true)
    queueMicrotask(() => {
      void prefetchStockForConfirm(order, seq, previewOpts)
    })
  }

  function reopenConfirmModalAfterPersistFailure(order: ShopifyOrder) {
    setConfirmModalOrder(order)
    setConfirmOpenSeq((n) => n + 1)
  }

  function handleConfirmModalPersistError(
    e: unknown,
    order: ShopifyOrder,
    prevSnapshot: CodOrderConfirmation | undefined,
    deliveryOut: CodDeliveryType | null,
    force: boolean,
  ) {
    revertCodOptimisticOnError(order, prevSnapshot)
    if (e instanceof ApiError && e.status === 409 && e.body !== undefined) {
      const failures = parseInsufficientStockPayload(e.body)
      if (failures !== null) {
        reopenConfirmModalAfterPersistFailure(order)
        setConfirmInsufficientStock(failures.length > 0 ? failures : null)
        setConfirmError(null)
        return
      }
      const blacklisted = parseCustomerBlacklistedPayload(e.body)
      if (blacklisted !== null && !force) {
        reopenConfirmModalAfterPersistFailure(order)
        if (userCanForceBlacklistConfirm(user)) {
          setCodBlacklistWarn(blacklisted)
          setConfirmError(null)
          setConfirmInsufficientStock(null)
          return
        }
        setConfirmError(
          'Ce client est sur liste noire. La confirmation est bloquée — contactez un administrateur.',
        )
        return
      }
    }
    if (e instanceof ApiError && e.body !== undefined) {
      const codCode = codFulfillmentErrorCodeFromBody(e.body)
      if (codCode === COD_FULFILLMENT_ERROR_CODES.DELIVERY_UI_OPTION_REQUIRED) {
        reopenConfirmModalAfterPersistFailure(order)
        setConfirmError(
          'Choisissez « Externe » ou « Fulfillment » : les deux modes sont actifs pour ce magasin.',
        )
        return
      }
      if (codCode === COD_FULFILLMENT_ERROR_CODES.DELIVERY_TYPE_REQUIRED) {
        reopenConfirmModalAfterPersistFailure(order)
        setConfirmError('Indiquez le mode de livraison avant de confirmer.')
        return
      }
    }
    const message =
      e instanceof ApiError
        ? e.status === 500 && deliveryOut === 'internal'
          ? 'Erreur serveur lors de la confirmation en livraison interne. Vérifiez le stock et les liaisons inventaire, puis réessayez.'
          : e.message
        : 'Enregistrement impossible.'
    setError(message)
  }

  function submitConfirmModal(draft: CodConfirmDraft, force = false) {
    if (!token || !selectedShopDomain || !confirmModalOrder) return
    const name = draft.customerName.trim()
    if (!name) {
      setConfirmError('Indiquez le nom du client.')
      return
    }
    const purchaseOptions = codPurchaseReasonOptions
    let purchaseReasonLabel: string | null | undefined = undefined
    if (purchaseOptions.length > 0) {
      const id = draft.purchaseReasonId.trim()
      if (id) {
        const opt = purchaseOptions.find((o) => o.id === id)
        if (!opt) {
          setConfirmError('Motif d’achat invalide.')
          return
        }
        purchaseReasonLabel = opt.label.trim()
      } else {
        purchaseReasonLabel = null
      }
    }
    if (
      !deferInterneExterneToPackPick &&
      confirmModalDeliveryUiOptions.length === 0 &&
      codDeliveryUiOptions.length === 0
    ) {
      setConfirmError('Configurez un mode de livraison dans Paramètres → Fulfillment.')
      return
    }
    /** Interne + externe → Pack & Pick ; Fulfillment seul reste à choisir/imposer ici. */
    const packPickOnlyDeferredConfirm =
      deferInterneExterneToPackPick && confirmModalDeliveryUiOptions.length === 0
    const selectedDeliveryOption = packPickOnlyDeferredConfirm
      ? null
      : confirmModalDeliveryForcedOption ?? draft.deliveryUiOption ?? null
    if (!packPickOnlyDeferredConfirm && !selectedDeliveryOption) {
      setConfirmError('Choisissez un mode de livraison.')
      return
    }
    const warehousePrepAtConfirm = codConfirmRequiresWarehousePrepAtConfirm(
      selectedDeliveryOption,
      confirmModalDeliveryUiOptions,
      codDeliveryUiOptions,
    )
    if (
      warehousePrepAtConfirm &&
      confirmInsufficientStock != null &&
      confirmInsufficientStock.length > 0
    ) {
      return
    }
    if (
      warehousePrepAtConfirm &&
      confirmWarehouseOptions.length > 0 &&
      !draft.warehouseId.trim()
    ) {
      setConfirmError('Choisissez l’entrepôt de préparation avant de confirmer.')
      return
    }

    const order = confirmModalOrder
    const key = String(order.id)
    const prevSnapshot = confirmationsByOrderId[key]
    const nextStatus: CodConfirmationStatus = 'confirmed'
    const deliveryOut = selectedDeliveryOption ? deliveryOptionToType(selectedDeliveryOption) : null
    const internalPrepAtConfirm = codConfirmRequiresInternalPrep(
      selectedDeliveryOption,
      confirmModalDeliveryUiOptions,
      codDeliveryUiOptions,
    )
    const availFrom =
      internalPrepAtConfirm ? draft.deliveryAvailableFrom.trim() || null : null
    const availTo =
      internalPrepAtConfirm ? draft.deliveryAvailableTo.trim() || null : null
    const optimistic = mergeOptimisticCodConfirmation(prevSnapshot, order, selectedShopDomain, {
      status: 'confirmed',
      confirmedAtSetNow: true,
      deliveryType: deliveryOut,
      customerName: name,
      customerPhone: draft.customerPhone.trim(),
      secondaryPhone: draft.secondaryPhone.trim(),
      addressLine2: draft.addressLine2.trim(),
      notes: draft.notes.trim(),
      deliveryAvailableFrom: availFrom,
      deliveryAvailableTo: availTo,
      deliveryAvailableNote: null,
      ...(purchaseOptions.length > 0 ? { purchaseReason: purchaseReasonLabel ?? null } : {}),
    })

    setConfirmationsByOrderId((p) => ({ ...p, [key]: optimistic }))
    patchCodOrdersQueryCache(order.id, optimistic)
    setConfirmError(null)
    setCodBlacklistWarn(null)
    setConfirmInsufficientStock(null)
    setConfirmModalOrder(null)
    setSavingOrderId(order.id)

    queueMicrotask(() => {
      void (async () => {
        try {
          const row = await upsertCodConfirmation(token, {
            shopDomain: selectedShopDomain,
            orderId: order.id,
            status: nextStatus,
            deliveryType: deliveryOut,
            customerName: name,
            customerPhone: draft.customerPhone.trim(),
            secondaryPhone: draft.secondaryPhone.trim(),
            addressLine2: draft.addressLine2.trim(),
            notes: draft.notes.trim(),
            ...(internalPrepAtConfirm
              ? {
                  deliveryAvailableFrom: availFrom,
                  deliveryAvailableTo: availTo,
                  deliveryAvailableNote: null,
                }
              : {
                  deliveryAvailableFrom: null,
                  deliveryAvailableTo: null,
                  deliveryAvailableNote: null,
                }),
            ...(purchaseOptions.length > 0
              ? { purchaseReason: purchaseReasonLabel ?? null }
              : purchaseReasonLabel
                ? { purchaseReason: purchaseReasonLabel }
                : {}),
            ...(force ? { force: true } : {}),
            ...(selectedDeliveryOption ? { deliveryUiOption: selectedDeliveryOption } : {}),
            ...(internalPrepAtConfirm && draft.warehouseId.trim()
              ? { warehouseId: draft.warehouseId.trim() }
              : {}),
          })
          setConfirmationsByOrderId((prev) => ({ ...prev, [key]: row }))
          patchCodOrdersQueryCache(order.id, row)
          if (internalPrepAtConfirm && draft.warehouseId.trim()) {
            const whId = draft.warehouseId.trim()
            const whName =
              confirmWarehouseOptions.find((o) => o.warehouseId === whId)?.name?.trim() ?? null
            patchOrderWarehouseInCodCache(order.id, whId, whName)
          }
          invalidateCodStockPreview(order.id, selectedShopDomain)
          invalidatePackPickAfterCodConfirm(queryClient)
          if (row.unmappedSkus?.length) {
            setStockMappingWarning(
              `Stock non tracé pour: ${row.unmappedSkus.join(', ')} — configurez le mapping produit dans Inventaire.`,
            )
          } else {
            setStockMappingWarning(null)
          }
        } catch (e) {
          handleConfirmModalPersistError(e, order, prevSnapshot, deliveryOut, force)
        } finally {
          setSavingOrderId((current) => (current === order.id ? null : current))
        }
      })()
    })
  }

  const pagedOrderIdsKey = useMemo(() => pagedOrders.map((o) => o.id).join(','), [pagedOrders])

  useEffect(() => {
    if (!token || !selectedShopDomain || fulfillmentSettingsLoading) return

    let cancelled = false
    void (async () => {
      for (const order of pagedOrders) {
        if (cancelled) return
        const forcedOpt = codDeliveryForcedUiOptionForOrder(
          orderFulfillmentDeliveryContext(order),
          deliveryDropdownOptions,
        )
        if (!forcedOpt) continue
        const forced = deliveryOptionToType(forcedOpt)
        const key = String(order.id)
        const prev = confirmationsSnapshotRef.current[key]
        if (!prev || prev.deliveryType === forced) continue
        /** Ne pas persister le mode livraison avant confirmation — sinon statut interne « À préparer » trop tôt. */
        if (
          prev.status !== 'confirmed' &&
          prev.status !== 'returned' &&
          prev.status !== 'shipped'
        ) {
          continue
        }
        const optimistic = mergeOptimisticCodConfirmation(
          prev,
          order,
          selectedShopDomain,
          { deliveryType: forced },
        )
        confirmationsSnapshotRef.current = { ...confirmationsSnapshotRef.current, [key]: optimistic }
        setConfirmationsByOrderId((p) => ({ ...p, [key]: optimistic }))
        patchCodOrdersQueryCache(order.id, optimistic)
        try {
          const row = await persistCodSnapshotRef.current(
            order,
            {
              deliveryType: forced,
              deliveryUiOption: forcedOpt,
            },
            prev,
          )
          if (!row || cancelled) continue
          confirmationsSnapshotRef.current = { ...confirmationsSnapshotRef.current, [key]: row }
          setConfirmationsByOrderId((p) => ({ ...p, [key]: row }))
          patchCodOrdersQueryCache(order.id, row)
        } catch {
          if (!cancelled) revertCodOptimisticOnError(order, prev)
        }
      }
    })()

    return () => {
      cancelled = true
    }
    // Omit confirmationsByOrderId from deps: ref holds latest state; avoids re-entry loops during PATCH.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync when page/refetch changes, not each confirmation PATCH
  }, [
    token,
    selectedShopDomain,
    fulfillmentSettingsLoading,
    tenantCodDeliveryOptions,
    pagedOrderIdsKey,
    ordersQuery.dataUpdatedAt,
  ])

  if (!fulfillmentNavReady || fulfillmentSettingsLoading) {
    return <ErpPageLoadingCard />
  }

  if (loadingStores) {
    return <ErpPageLoadingCard />
  }

  if (!showConfirmationPage) {
    if (!hasConnectedStore) {
      return (
        <div className="space-y-6">
          <StoreConnectionCallout />
        </div>
      )
    }
    const hasAnyActiveFulfillmentMode = deliveryDropdownOptions.length > 0
    const confirmationManagedByFulfillmentCenter =
      hasAnyActiveFulfillmentMode &&
      deliveryDropdownOptions.includes('fulfillment') &&
      !deliveryDropdownOptions.includes('internal') &&
      !deliveryDropdownOptions.includes('externe')
    return (
      <div className="space-y-6">
        <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
          <CardContent className="px-6 py-10">
            <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50 via-white to-indigo-50 shadow-sm dark:border-sky-800/70 dark:from-sky-950/30 dark:via-card dark:to-indigo-950/20">
              <div className="flex items-start gap-3 border-b border-sky-100/80 px-5 py-4 dark:border-sky-900/40">
                <div className="mt-0.5 rounded-lg bg-sky-100 p-1.5 text-sky-700 dark:bg-sky-900/50 dark:text-sky-200">
                  <Info className="size-4" aria-hidden />
                </div>
                <div>
                  <p className="text-sm font-semibold text-sky-900 dark:text-sky-100">
                    {confirmationManagedByFulfillmentCenter
                      ? 'Confirmation gérée par le fulfillment center'
                      : 'Aucune méthode de fulfillment active'}
                  </p>
                  <p className="mt-1 text-xs text-sky-700/90 dark:text-sky-200/90">
                    {confirmationManagedByFulfillmentCenter
                      ? 'Cette section est désactivée car la validation des commandes est automatisée.'
                      : 'Cette section est désactivée tant qu’aucun mode de fulfillment n’est activé pour cette boutique.'}
                  </p>
                </div>
              </div>
              <div className="space-y-3 px-5 py-4 text-sm text-slate-700 dark:text-slate-200">
                <p>
                  {confirmationManagedByFulfillmentCenter
                    ? 'Vous n’avez aucune action manuelle à effectuer ici dans cette configuration.'
                    : 'Activez un mode dans Settings → Fulfillment (/settings?section=fulfillment) pour utiliser les confirmations COD.'}
                </p>
                <Link
                  to="/settings?section=fulfillment"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-50 dark:border-sky-700 dark:bg-transparent dark:text-sky-200 dark:hover:bg-sky-950/30"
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
    <>
    <DialogPrimitive.Root open={codSettingsModalOpen} onOpenChange={onCodSettingsModalOpenChange}>
      <div className="space-y-6">
        <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
        <CardHeader className="space-y-2 border-b border-slate-100 pb-2 dark:border-border/80">
          {stores.length === 0 ? (
            <StoreConnectionCallout className="mx-0" />
          ) : (
            <div
              role="toolbar"
              aria-label={COD_TOOLBAR_LABEL}
              className="grid gap-2"
            >
              {selectedShopDomain ? (
                <div
                  className="flex w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-1.5 dark:border-border dark:bg-muted/20"
                  role="group"
                  aria-label="Filtres et recherche"
                >
                  <div className="relative h-9 w-[min(100%,216px)] shrink-0 sm:w-[min(100%,238px)]">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 size-[15px] -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                      strokeWidth={2.25}
                    />
                    <Input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Rechercher nº commande, client, téléphone, produit…"
                      autoComplete="off"
                      aria-label="Filtrer les commandes"
                      className={cn(
                        'h-9 border-[#E5E7EB] bg-white py-0 pl-9 pr-2.5 text-sm leading-9 shadow-xs dark:border-border dark:bg-card',
                        'placeholder:text-muted-foreground/80',
                      )}
                    />
                  </div>
                  <CodPeriodRangePicker
                    periodFrom={periodFrom}
                    periodTo={periodTo}
                    onApply={(from, to) => {
                      setPeriodFrom(from)
                      setPeriodTo(to)
                    }}
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className={codToolbarFilterPillClass(codStatusFilter !== 'all')}
                        aria-label="Filtrer par statut de confirmation"
                      >
                        <ListFilter className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                        <span className="max-w-[min(132px,calc(100vw-12rem))] truncate">{codStatusFilterTriggerLabel(codStatusFilter)}</span>
                        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className={cn('w-[min(calc(100vw-2rem),260px)]', COD_TOOLBAR_MENU_CONTENT_CLASS)}
                    >
                      <DropdownMenuRadioGroup
                        value={codStatusFilter}
                        onValueChange={(v) => setCodStatusFilter(v as CodStatusFilter)}
                      >
                        {COD_STATUS_FILTER_VALUES.map((value) => (
                          <DropdownMenuRadioItem
                            key={value}
                            value={value}
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                          >
                            {codStatusFilterOptionLabel(value)}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className={codToolbarFilterPillClass(codPaymentFilter !== 'all')}
                        aria-label="Filtrer par type de paiement COD/prépayé"
                      >
                        <Wallet
                          className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary"
                          aria-hidden
                        />
                        <span className="max-w-[min(132px,calc(100vw-12rem))] truncate">
                          {codPaymentFilterLabel(codPaymentFilter)}
                        </span>
                        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className={cn(
                        'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[220px]',
                        COD_TOOLBAR_MENU_CONTENT_CLASS,
                      )}
                    >
                      <DropdownMenuRadioGroup
                        value={codPaymentFilter}
                        onValueChange={(v) => setCodPaymentFilter(v as CodPaymentFilter)}
                      >
                        {(
                          [
                            ['all', 'Tous'],
                            ['cod', 'COD'],
                            ['prepaid', 'Prépayé'],
                          ] as const
                        ).map(([value, label]) => (
                          <DropdownMenuRadioItem
                            key={value}
                            value={value}
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                          >
                            {label}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className={codToolbarFilterPillClass(financialFilter !== 'all')}
                        aria-label="Filtrer par statut de paiement Shopify"
                      >
                        <Wallet className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                        <span className="max-w-[min(152px,calc(100vw-12rem))] truncate">{financialFilterLabel(financialFilter)}</span>
                        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className={cn(
                        'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[252px]',
                        COD_TOOLBAR_MENU_CONTENT_CLASS,
                      )}
                    >
                      <DropdownMenuRadioGroup
                        value={financialFilter}
                        onValueChange={(v) => setFinancialFilter(v as FinancialFilter)}
                      >
                        {(
                          [
                            ['all', 'Toutes les commandes'],
                            ['pending', 'Paiement en attente'],
                            ['authorized', 'Paiement autorisé'],
                          ] as const
                        ).map(([value, label]) => (
                          <DropdownMenuRadioItem
                            key={value}
                            value={value}
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                          >
                            {label}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <div
                    className="ml-auto flex flex-wrap items-center gap-2 pl-2 sm:justify-end"
                    role="group"
                    aria-label="Affichage et actualisation"
                  >
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className={codToolbarFilterPillClass(false)}
                        aria-label="Choisir les colonnes affichées dans le tableau"
                      >
                        <Columns2 className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className={cn('w-[min(calc(100vw-2rem),260px)]', COD_TOOLBAR_MENU_CONTENT_CLASS)}
                    >
                      {columnOrder.map((colId) => {
                        const meta = COD_COLUMN_META[colId]
                        const checked = visibleColumnOrder.includes(colId)
                        const lockLast = visibleColumnOrder.length <= 1 && checked
                        return (
                          <DropdownMenuCheckboxItem
                            key={colId}
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm last:mb-0 focus:border-[#1F2937]/15 focus:bg-[#1F2937]/10 data-disabled:opacity-50"
                            checked={checked}
                            disabled={lockLast}
                            onCheckedChange={(on) => setColumnHidden(colId, !on)}
                            onSelect={(e) => e.preventDefault()}
                          >
                            {meta.label}
                          </DropdownMenuCheckboxItem>
                        )
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {isCustomLayout ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-lg"
                        className="shrink-0 text-muted-foreground hover:text-foreground"
                        onClick={() => resetLayout()}
                        aria-label="Réinitialiser les colonnes (visibilité, ordre et largeurs)"
                      >
                        <RotateCcw className="size-4" aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-[260px] text-center">
                      Rétablir colonnes visibles, ordre et largeurs par défaut (mémorisés dans ce navigateur).
                    </TooltipContent>
                  </Tooltip>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="border-[#E5E7EB] bg-white shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
                    onClick={() => void ordersQuery.refetch()}
                    disabled={ordersQuery.isFetching || !selectedShopDomain}
                    aria-label="Actualiser"
                  >
                    {ordersQuery.isFetching ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <RefreshCw className="size-4" aria-hidden />
                    )}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className="border-[#E5E7EB] bg-white shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
                        disabled={exportRowsForAction.length === 0}
                      >
                        <Download className="size-4" aria-hidden />
                        <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className={cn('w-[220px]', COD_TOOLBAR_MENU_CONTENT_CLASS)}>
                      <button
                        type="button"
                        className="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                        onClick={() => exportRowsCsv(exportRowsForAction, 'cod-confirmations.csv')}
                      >
                        <FileText className="size-4" aria-hidden />
                        Export CSV
                      </button>
                      <button
                        type="button"
                        className="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                        onClick={() => void exportRowsXlsx(exportRowsForAction, 'cod-confirmations.xlsx')}
                      >
                        <FileSpreadsheet className="size-4" aria-hidden />
                        Export Excel
                      </button>
                      <button
                        type="button"
                        className="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                        onClick={() =>
                          void exportRowsPdf(exportRowsForAction, 'cod-confirmations.pdf', 'COD Confirmations')
                        }
                      >
                        <FileText className="size-4" aria-hidden />
                        Export PDF
                      </button>
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                        onClick={() => window.print()}
                      >
                        <Printer className="size-4" aria-hidden />
                        Print
                      </button>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </CardHeader>
        <CardContent className="max-w-full overflow-hidden px-3 pt-2 sm:px-4">
          {tableErrorBanner ? (
            isStoreConnectionBanner ? (
              <StoreConnectionCallout
                className="mb-4"
                title="Boutique indisponible"
                description={tableErrorBanner}
              />
            ) : (
              <p className="mb-4 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{tableErrorBanner}</p>
            )
          ) : null}
          {stockMappingWarning ? (
            <p
              className="mb-4 rounded-lg border border-amber-200/80 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
              role="status"
            >
              {stockMappingWarning}
            </p>
          ) : null}
          {!selectedShopDomain ? null : ordersQuery.isPending && !ordersQuery.data ? (
            <SkeletonTable
              rows={Math.min(8, pageSize)}
              columns={visibleColumnOrder.length}
              columnWidths={skeletonColumnWidths}
              minWidth={skeletonTableMinWidth}
              cellKinds={visibleColumnOrder.map((id) => COD_SKELETON_KIND[id])}
              doubleLineColumns={[visibleColumnOrder.indexOf('call')].filter((i) => i >= 0)}
            />
          ) : ordersFetchError ? null : totalOrders === 0 ? (
            <p className="text-sm text-muted-foreground">
              {debouncedSearch.trim()
                ? (
                    <>
                      Aucun résultat pour « {debouncedSearch.trim()} »
                      {codStatusFilter !== 'all' ||
                      financialFilter !== 'all' ||
                      codPaymentFilter !== 'all'
                        ? ' avec les filtres actifs'
                        : ''}
                      .{' '}
                    </>
                  )
                : (
                    <>Aucune commande ouverte à confirmer (ou aucune ne correspond aux critères). </>
                  )}
              <button
                type="button"
                className="font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-2 hover:decoration-foreground"
                onClick={() => {
                  setSearchQuery('')
                  setCodStatusFilter('all')
                  setFinancialFilter('all')
                  setCodPaymentFilter('all')
                }}
              >
                Réinitialiser recherche et filtres
              </button>
            </p>
          ) : (
            <>
            {ordersQuery.isFetching ? (
              <SkeletonTable
                rows={Math.min(8, pageSize)}
                columns={visibleColumnOrder.length}
                columnWidths={skeletonColumnWidths}
                minWidth={skeletonTableMinWidth}
                cellKinds={visibleColumnOrder.map((id) => COD_SKELETON_KIND[id])}
                doubleLineColumns={[visibleColumnOrder.indexOf('call')].filter((i) => i >= 0)}
              />
            ) : (
            <div className="overflow-x-auto rounded-lg ring-1 ring-slate-900/[0.06] dark:ring-border">
              <Table className="w-full table-fixed text-xs">
                <TableHeader>
                  <TableRow className="group/cod-head border-b border-slate-200/90 bg-slate-50/90 hover:bg-slate-50/90 dark:border-border dark:bg-muted/35 dark:hover:bg-muted/35">
                    <TableHead className="w-10 px-2 text-center">
                      <input
                        type="checkbox"
                        aria-label="Selectionner toutes les commandes"
                        className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                        checked={allDisplayedSelected}
                        onChange={(e) => {
                          setSelectedRowIds(() =>
                            e.currentTarget.checked ? new Set(displayedRowIds) : new Set(),
                          )
                        }}
                      />
                    </TableHead>
                    {visibleColumnOrder.map((colId) => {
                      const meta = COD_COLUMN_META[colId]
                      const colAlign = codColumnTextAlign(colId)
                      const w = widthOf(colId)
                      const isDragging = draggingColumnId === colId
                      const isDropTarget =
                        dragOverColumnId === colId &&
                        draggingColumnId !== null &&
                        draggingColumnId !== colId
                      return (
                        <TableHead
                          key={colId}
                          scope="col"
                          style={{
                            width: w,
                            minWidth: meta.minWidth,
                            maxWidth: meta.maxWidth,
                          }}
                          className={cn(
                            'relative min-h-9 h-auto min-w-0 px-1.5 py-1.5 align-middle text-xs font-semibold leading-none text-slate-600 transition-[opacity,box-shadow,background-color] duration-150 dark:text-muted-foreground [&:has([role=checkbox])]:pr-0',
                            isDragging && 'opacity-45',
                            isDropTarget &&
                              'bg-primary/[0.06] ring-2 ring-inset ring-primary/35 dark:bg-primary/10',
                          )}
                          onDragOver={(e) => {
                            e.preventDefault()
                            e.dataTransfer.dropEffect = 'move'
                            setDragOverColumnId(colId)
                          }}
                          onDrop={(e) => {
                            e.preventDefault()
                            setDragOverColumnId(null)
                            setDraggingColumnId(null)
                            const raw =
                              e.dataTransfer.getData('application/x-cod-column') ||
                              e.dataTransfer.getData('text/plain')
                            if (!isCodColumnId(raw)) return
                            moveColumn(raw, colId)
                          }}
                        >
                          <div className="flex min-h-9 w-full min-w-0 items-stretch gap-0">
                            <div
                              className={cn(
                                'flex min-h-0 min-w-0 flex-1 items-center',
                                colAlign === 'right' && 'justify-end text-right tabular-nums',
                                colAlign === 'center' && 'justify-center text-center',
                                colAlign === 'left' && 'justify-start text-left',
                              )}
                            >
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  {colId === 'orderTotal' ? (
                                    <span
                                      draggable
                                      onDragStart={(e) => {
                                        setDraggingColumnId(colId)
                                        e.dataTransfer.setData('application/x-cod-column', colId)
                                        e.dataTransfer.setData('text/plain', colId)
                                        e.dataTransfer.effectAllowed = 'move'
                                      }}
                                      onDragEnd={() => {
                                        setDraggingColumnId(null)
                                        setDragOverColumnId(null)
                                      }}
                                      className={cn(
                                        'inline-flex max-w-full cursor-grab touch-none flex-row flex-nowrap items-baseline justify-end gap-1 rounded px-0.5 -mx-0.5 select-none active:cursor-grabbing',
                                        'hover:bg-slate-200/70 dark:hover:bg-muted/70',
                                      )}
                                      aria-label="Glisser le titre pour réorganiser la colonne « Montant (TND) »"
                                    >
                                      <span className="truncate text-[13px] font-semibold tracking-tight text-slate-800 dark:text-foreground">
                                        {meta.label}
                                      </span>
                                      <span className="text-[10px] font-medium leading-none text-muted-foreground">
                                        (TND)
                                      </span>
                                    </span>
                                  ) : (
                                    <span
                                      draggable
                                      onDragStart={(e) => {
                                        setDraggingColumnId(colId)
                                        e.dataTransfer.setData('application/x-cod-column', colId)
                                        e.dataTransfer.setData('text/plain', colId)
                                        e.dataTransfer.effectAllowed = 'move'
                                      }}
                                      onDragEnd={() => {
                                        setDraggingColumnId(null)
                                        setDragOverColumnId(null)
                                      }}
                                      className={cn(
                                        'block max-w-full truncate text-[13px] font-semibold tracking-tight text-slate-800 dark:text-foreground',
                                        'cursor-grab touch-none select-none rounded px-0.5 -mx-0.5 active:cursor-grabbing',
                                        'hover:bg-slate-200/70 dark:hover:bg-muted/70',
                                      )}
                                      aria-label={`Glisser le titre pour réorganiser la colonne « ${meta.label} »`}
                                    >
                                      {meta.label}
                                    </span>
                                  )}
                                </TooltipTrigger>
                                <TooltipContent side="bottom" className="max-w-[216px]">
                                  Glisser le titre pour déplacer la colonne. Bord droit : redimensionner.
                                </TooltipContent>
                              </Tooltip>
                            </div>
                            <div className="flex min-h-9 w-3 shrink-0 items-stretch justify-end self-stretch">
                              <div
                                title="Glisser pour redimensionner · double-clic : largeur par défaut"
                                className="z-10 min-h-9 w-3 shrink-0 cursor-col-resize touch-none select-none rounded-sm hover:bg-[#1F2937]/12 dark:hover:bg-primary/20"
                                onMouseDown={(e) => {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  if (e.detail > 1) return
                                  beginResize(colId, e.clientX)
                                }}
                                onDoubleClick={(e) => {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  clearColumnWidth(colId)
                                }}
                                aria-hidden
                              />
                            </div>
                          </div>
                        </TableHead>
                      )
                    })}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {codTableRows.map((row) => {
                    const order = row.type === 'doublon_group' ? row.representative : row.order
                    const doublonGroupOrders = row.type === 'doublon_group' ? row.orders : null
                    const key = String(order.id)
                    const conf = confirmationsByOrderId[key]
                    const status: CodConfirmationStatus = conf?.status ?? 'pending'
                    const orderFulfillmentCtx = orderFulfillmentConfigTypeForLabels(order, conf)
                    const radioGroupValue: CodConfirmationStatus | undefined =
                      status === 'pending' ? undefined : status
                    const hasDialablePhone = codRowHasDialablePhone(order, conf)

                    function cellClass(colId: CodColumnId): string {
                      switch (colId) {
                        case 'order':
                          return 'font-mono text-[11px] font-medium tabular-nums leading-tight'
                        case 'orderTotal':
                          return 'whitespace-nowrap text-right text-[11px] tabular-nums font-medium leading-tight text-foreground'
                        case 'qty':
                          return 'whitespace-nowrap text-right text-[11px] tabular-nums text-muted-foreground leading-tight'
                        case 'client':
                          return 'truncate text-xs leading-tight'
                        case 'source':
                          return 'truncate text-[11px] text-muted-foreground leading-tight'
                        case 'call':
                          return 'whitespace-normal align-top'
                        case 'confirm':
                          return 'whitespace-normal align-middle px-0.5'
                        case 'attempts':
                          return 'whitespace-nowrap text-right text-[11px] tabular-nums text-muted-foreground leading-tight'
                        case 'phone':
                          return 'whitespace-nowrap text-right text-[11px] tabular-nums leading-tight'
                        case 'product':
                          return 'truncate text-[11px] text-muted-foreground leading-tight'
                        case 'delivery':
                          return 'min-w-0 align-middle whitespace-normal'
                        case 'created':
                          return 'whitespace-nowrap text-right text-[10px] tabular-nums text-muted-foreground leading-tight'
                        case 'status':
                          return 'text-right'
                        case 'details':
                          return 'text-center align-middle'
                        default:
                          return ''
                      }
                    }

                    function cellContent(colId: CodColumnId) {
                      switch (colId) {
                        case 'order': {
                          const popoverOrders = doublonGroupOrders
                            ? doublonGroupOrders
                            : order.is_doublon
                              ? [order]
                              : null
                          const offPageOnly = !doublonGroupOrders && !!order.is_doublon
                          return (
                            <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
                              <span className="min-w-0 font-mono tabular-nums">{order.name}</span>
                              {order.id < 0 ? (
                                <Badge
                                  variant="secondary"
                                  className="h-5 shrink-0 border-sky-500/40 bg-sky-50 text-[10px] font-medium text-sky-900 dark:border-sky-500/30 dark:bg-sky-950/50 dark:text-sky-200"
                                >
                                  {(order.manual_source_label ?? '').trim() || 'Manuel'}
                                </Badge>
                              ) : null}
                              {order.isCod === true ? (
                                <Badge
                                  variant="secondary"
                                  className="h-5 shrink-0 border-amber-500/40 bg-amber-50 text-[10px] font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200"
                                >
                                  COD
                                </Badge>
                              ) : null}
                              {popoverOrders ? (
                                <Popover>
                                  <PopoverTrigger asChild>
                                    <button
                                      type="button"
                                      title="Même numéro qu’une autre commande récente (7 j.) — cliquer pour la liste"
                                      aria-label={
                                        doublonGroupOrders
                                          ? `Doublon : ${doublonGroupOrders.length} commandes liées`
                                          : 'Doublon : voir le détail'
                                      }
                                      className={cn(
                                        'inline-flex h-5 shrink-0 items-center justify-center rounded-md border px-1.5 text-[10px] font-semibold leading-none',
                                        'border-amber-500/60 bg-amber-50 text-amber-800',
                                        'cursor-pointer transition-colors hover:bg-amber-100/90',
                                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45',
                                        'dark:border-amber-500/50 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950/70',
                                      )}
                                    >
                                      {doublonGroupOrders
                                        ? `Doublon (${doublonGroupOrders.length})`
                                        : 'Doublon'}
                                    </button>
                                  </PopoverTrigger>
                                  <PopoverContent
                                    align="start"
                                    side="bottom"
                                    className="w-[min(22rem,calc(100vw-2rem))] p-3 text-xs"
                                  >
                                    <p className="mb-2 font-medium text-foreground">
                                      Commandes avec le même numéro
                                    </p>
                                    {offPageOnly ? (
                                      <p className="mb-2 text-[11px] leading-snug text-muted-foreground">
                                        Une autre commande du groupe peut être hors de cette page (filtre /
                                        pagination).
                                      </p>
                                    ) : null}
                                    <ul className="max-h-[min(260px,44vh)] space-y-2 overflow-y-auto pr-0.5">
                                      {popoverOrders.map((o) => (
                                        <li
                                          key={o.id}
                                          className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 pb-2 last:border-0 last:pb-0"
                                        >
                                          <div className="min-w-0">
                                            <p className="font-mono text-[11px] font-semibold tabular-nums text-foreground">
                                              {o.name}
                                            </p>
                                            <p className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">
                                              {dtf.format(new Date(o.created_at))} · {formatOrderTotal(o)}
                                            </p>
                                          </div>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 shrink-0 px-2 text-[11px]"
                                            onClick={() => setOrderDetailsModalOrder(o)}
                                          >
                                            Détails
                                          </Button>
                                        </li>
                                      ))}
                                    </ul>
                                  </PopoverContent>
                                </Popover>
                              ) : null}
                            </span>
                          )
                        }
                        case 'orderTotal':
                          return formatOrderTotalAmountOnly(order)
                        case 'qty':
                          return orderLineItemsTotalQty(order)
                        case 'client': {
                          const flagged = Boolean(order.blacklisted_customer)
                          return (
                            <span className="inline-flex min-w-0 max-w-full items-center gap-1">
                              {flagged ? (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span
                                      className={cn(
                                        'shrink-0 cursor-default',
                                        COD_FLAGGED_CLIENT_TEXT_CLASS,
                                      )}
                                      aria-label="Client blacklisté"
                                    >
                                      ⛔
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent side="bottom">Client blacklisté</TooltipContent>
                                </Tooltip>
                              ) : null}
                              <span
                                className={cn(
                                  'min-w-0 truncate',
                                  flagged && COD_FLAGGED_CLIENT_TEXT_CLASS,
                                )}
                              >
                                {customerLabel(order)}
                              </span>
                            </span>
                          )
                        }
                        case 'source':
                          return orderSourceLabel(order)
                        case 'call':
                          return (
                            <div className="min-w-0">
                              <div className="min-w-0 flex-1 rounded-lg border border-[#E8EAEF] bg-[#FAFBFC] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-white/10 dark:bg-zinc-900/40 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
                                {status === 'cancelled' ? (
                                  <div
                                    role="status"
                                    title="COD annulé — le statut d’appel n’est plus modifiable ici"
                                    className={cn(
                                      'flex h-8 w-full min-w-0 cursor-default select-none items-center px-2 text-[11px] font-semibold shadow-xs',
                                      optionToneClass('cancelled'),
                                    )}
                                  >
                                    <span className="min-w-0 truncate text-left">{statusLabel('cancelled')}</span>
                                  </div>
                                ) : status === 'returned' || status === 'shipped' ? (
                                  <div
                                    role="status"
                                    title={
                                      status === 'returned'
                                        ? 'Retour enregistré — appel / Marquer figés'
                                        : 'Expédition enregistrée — appel / Marquer figés'
                                    }
                                    className={cn(
                                      'flex h-8 w-full min-w-0 cursor-default select-none items-center px-2 text-[11px] font-semibold shadow-xs',
                                      optionToneClass(status),
                                    )}
                                  >
                                    <span className="min-w-0 truncate text-left">{statusLabel(status)}</span>
                                  </div>
                                ) : status === 'confirmed' ? (
                                  <div
                                    role="status"
                                    title={
                                      conf?.confirmedAt
                                        ? `Confirmé le ${dtf.format(new Date(conf.confirmedAt))} — appel/Marquer figés`
                                        : 'Confirmé — appel / Marquer figés'
                                    }
                                    className={cn(
                                      'flex h-8 w-full min-w-0 cursor-default select-none items-center gap-1.5 px-2 text-[11px] font-semibold shadow-xs',
                                      optionToneClass('confirmed'),
                                    )}
                                  >
                                    <CheckCircle2 className="size-3 shrink-0 opacity-95" aria-hidden />
                                    <span className="min-w-0 truncate text-left">
                                      {statusLabel('confirmed')}
                                    </span>
                                  </div>
                                ) : (
                                  <DropdownMenu
                                    open={markStatusMenuOrderId === order.id}
                                    onOpenChange={(open) =>
                                      setMarkStatusMenuOrderId(open ? order.id : null)
                                    }
                                  >
                                    <DropdownMenuTrigger asChild>
                                      <button
                                        type="button"
                                        className={cn(
                                          'flex w-full min-w-0 items-center justify-between gap-1.5 rounded-md border px-2 font-semibold shadow-xs transition-colors',
                                          status === 'callback_scheduled' && conf?.scheduledCallAt
                                            ? 'min-h-[2.75rem] py-1 text-[11px]'
                                            : 'h-8 text-[11px]',
                                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35',
                                          optionToneClass(status),
                                        )}
                                        disabled={savingOrderId === order.id}
                                      >
                                        <span className="min-w-0 truncate text-left">
                                          {status === 'pending' ? (
                                            'Marquer…'
                                          ) : status === 'callback_scheduled' ? (
                                            <span className="flex min-w-0 flex-col gap-0 leading-tight">
                                              <span className="truncate">{statusLabel(status)}</span>
                                              {conf?.scheduledCallAt ? (
                                                <span className="truncate text-[10px] font-normal opacity-90 tabular-nums">
                                                  {dtf.format(new Date(conf.scheduledCallAt))}
                                                </span>
                                              ) : null}
                                            </span>
                                          ) : (
                                            statusLabel(status)
                                          )}
                                        </span>
                                        <ChevronDown
                                          className="size-3 shrink-0 opacity-60 dark:opacity-80"
                                          aria-hidden
                                        />
                                      </button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                      align="start"
                                      className="min-w-[184px] rounded-xl border border-slate-200/80 bg-white/90 p-1 text-xs text-popover-foreground shadow-xl backdrop-blur-sm data-[state=open]:slide-in-from-top-1 dark:border-border dark:bg-popover dark:shadow-2xl"
                                    >
                                      <DropdownMenuRadioGroup
                                        value={radioGroupValue}
                                        onValueChange={(value) => {
                                          setMarkStatusMenuOrderId(null)
                                          if (value === 'called' && !hasDialablePhone) {
                                            setError(
                                              'Aucun numéro de téléphone sur la commande : complétez-le dans Shopify (livraison / facturation) ou via Détails avant de marquer Appelé.',
                                            )
                                            return
                                          }
                                          if (value === 'callback_scheduled') {
                                            openScheduleCallbackModal(order)
                                            return
                                          }
                                          if (value === 'disqualified') {
                                            if (enabledDisqualReasonOptions.length === 0) {
                                              setError(
                                                'Aucun motif d’annulation activé (paramètres super-admin).',
                                              )
                                              return
                                            }
                                            setDisqualifyModalOrder(order)
                                            return
                                          }
                                          if (value === 'called') {
                                            const maxA = codSettings?.codMaxCallAttempts ?? 0
                                            const att = conf?.callAttempts ?? 0
                                            const curStatus = conf?.status ?? 'pending'
                                            if (
                                              maxA > 0 &&
                                              att + 1 >= maxA &&
                                              curStatus !== 'confirmed'
                                            ) {
                                              if (enabledDisqualReasonOptions.length === 0) {
                                                setError(
                                                  'Aucun motif d’annulation activé (paramètres super-admin).',
                                                )
                                                return
                                              }
                                              void applyCallCapDisqualify(order)
                                              return
                                            }
                                          }
                                          void updateStatus(order, value as CodConfirmationStatus)
                                        }}
                                      >
                                        {enabledMarkOptions.map((opt) => (
                                          <DropdownMenuRadioItem
                                            key={opt.value}
                                            value={opt.value}
                                            disabled={opt.value === 'called' && !hasDialablePhone}
                                            title={
                                              opt.value === 'called' && !hasDialablePhone
                                                ? 'Ajoutez un numéro (Shopify ou fiche commande) pour marquer Appelé.'
                                                : undefined
                                            }
                                            className={cn(
                                              'mb-0.5 rounded-md border px-1.5 py-1 text-[11px] font-medium transition-all duration-200 ease-out hover:-translate-y-px hover:shadow-sm focus:-translate-y-px focus:shadow-sm last:mb-0',
                                              optionItemToneClass(opt.value),
                                            )}
                                          >
                                            {opt.value === 'callback_scheduled' ? (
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
                                )}
                              </div>
                            </div>
                          )
                        case 'confirm':
                          if (status === 'confirmed') {
                            return (
                              <div className="flex w-full min-w-0 flex-row items-stretch gap-1 py-0.5">
                                <div
                                  role="status"
                                  title={
                                    conf?.confirmedAt
                                      ? `Confirmé le ${dtf.format(new Date(conf.confirmedAt))}`
                                      : 'Confirmé'
                                  }
                                  className={codConfirmStateInfoClass}
                                >
                                  <CheckCircle2 className="size-3 shrink-0 opacity-95" aria-hidden />
                                  <span className="min-w-0 truncate">Confirmé</span>
                                </div>
                              </div>
                            )
                          }
                          if (status === 'returned') {
                            return (
                              <div className="flex w-full min-w-0 flex-row items-stretch gap-1 py-0.5">
                                <div
                                  role="status"
                                  title="Retour client enregistré"
                                  className={cn(
                                    COD_CONFIRM_ROW_H,
                                    'flex min-w-0 flex-1 basis-0 cursor-default select-none items-center justify-center gap-1.5 px-2 text-[11px] font-semibold shadow-xs',
                                    optionToneClass('returned'),
                                  )}
                                >
                                  <RotateCcw className="size-3 shrink-0 opacity-95" aria-hidden />
                                  <span className="min-w-0 truncate">{statusLabel('returned')}</span>
                                </div>
                              </div>
                            )
                          }
                          if (status === 'cancelled') {
                            const statusHist = parseCodStatusHistory(conf?.statusHistory)
                            const statusHistNewestFirst = [...statusHist].reverse()
                            return (
                              <div className="flex w-full min-w-0 flex-row items-stretch gap-1 py-0.5">
                                <div
                                  role="status"
                                  title="Confirmation COD annulée"
                                  className={codConfirmCancelledInfoClass}
                                >
                                  <X className="size-3 shrink-0 opacity-95" aria-hidden />
                                  <span className="min-w-0 truncate">Annulé</span>
                                </div>
                                <Popover>
                                  <PopoverTrigger asChild>
                                    <button
                                      type="button"
                                      className={codConfirmIconBtnMutedClass}
                                      aria-label="Historique des statuts COD"
                                      title="Voir tous les changements de statut enregistrés"
                                    >
                                      <History className="size-4" aria-hidden />
                                    </button>
                                  </PopoverTrigger>
                                  <PopoverContent
                                    align="end"
                                    side="bottom"
                                    className="w-[min(20rem,calc(100vw-1.5rem))] p-3 text-xs"
                                  >
                                    <p className="mb-2 font-medium text-foreground">
                                      Historique des statuts COD
                                    </p>
                                    {statusHistNewestFirst.length === 0 ? (
                                      <p className="text-[11px] leading-snug text-muted-foreground">
                                        Aucune entrée pour l’instant. Les changements de statut à partir de maintenant
                                        seront listés ici.
                                      </p>
                                    ) : (
                                      <ul className="max-h-[min(260px,44vh)] space-y-2 overflow-y-auto pr-0.5">
                                        {statusHistNewestFirst.map((e, i) => (
                                          <li
                                            key={`${e.at}-${e.status}-${i}`}
                                            className="border-b border-border/70 pb-2 last:border-0 last:pb-0"
                                          >
                                            <p className="text-[11px] font-semibold leading-snug text-foreground">
                                              {statusLabel(e.status as CodConfirmationStatus)}
                                            </p>
                                            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                                              <span className="font-medium text-foreground/90">{e.byName}</span>
                                              <span className="tabular-nums">
                                                {' '}
                                                · {dtf.format(new Date(e.at))}
                                              </span>
                                            </p>
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </PopoverContent>
                                </Popover>
                              </div>
                            )
                          }
                          return canShowCodConfirmButton(status) ? (
                            <div className="flex w-full min-w-0 justify-center py-0.5">
                              <button
                                type="button"
                                title={
                                  !hasDialablePhone
                                    ? 'Aucun numéro sur la commande : ajoutez-le dans Shopify (adresses) ou complétez la fiche avant de confirmer.'
                                    : status === 'called'
                                      ? 'Valider avec nom, téléphones et adresse'
                                      : 'Passer en confirmé : saisir ou compléter les coordonnées (sans avoir à marquer Appelé avant)'
                                }
                                className={codConfirmActionBtnClass}
                                disabled={savingOrderId === order.id || !hasDialablePhone}
                                onPointerEnter={() => scheduleStockPreviewWarm(order)}
                                onFocus={() => scheduleStockPreviewWarm(order)}
                                onClick={() => openConfirmOrderModal(order)}
                              >
                                <CheckCircle2 className="size-3.5 shrink-0 opacity-95" aria-hidden />
                                <span className="truncate">Confirmer</span>
                              </button>
                            </div>
                          ) : (
                            <span className="block text-center text-[11px] text-muted-foreground">—</span>
                          )
                        case 'attempts': {
                          const n = conf?.callAttempts ?? 0
                          const maxAttempts = codSettings?.codMaxCallAttempts ?? 0
                          const callHist = parseCodCallHistory(conf?.callHistory)
                          const mergedActivity = mergeCodActivityNewestFirst(conf ?? undefined)
                          const legacyExtra = Math.max(0, n - callHist.length)
                          const showCapBanner = maxAttempts > 0 && n >= maxAttempts
                          return (
                            <Popover>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  className={cn(
                                    '-m-0.5 inline-flex min-h-7 w-full min-w-0 items-center justify-end gap-0.5 rounded-md px-1 py-0.5 text-right text-[11px] tabular-nums text-muted-foreground outline-none',
                                    'underline decoration-dotted decoration-muted-foreground/70 underline-offset-2',
                                    'hover:bg-muted/45 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
                                  )}
                                  aria-label={`${n} tentative(s) — ouvrir l’historique des actions COD`}
                                >
                                  {n}
                                  <ChevronDown className="size-3 shrink-0 opacity-45" aria-hidden />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent
                                align="end"
                                side="bottom"
                                className="max-h-[min(252px,55vh)] w-[min(18rem,calc(100vw-1.5rem))] overflow-y-auto p-3 text-xs"
                              >
                                {showCapBanner ? (
                                  <div className="mb-3 rounded-lg border border-amber-200/90 bg-amber-50/95 px-2.5 py-2 text-[11px] leading-snug text-amber-950 dark:border-amber-900/45 dark:bg-amber-950/35 dark:text-amber-100">
                                    <p className="font-semibold text-foreground dark:text-amber-50">
                                      Plafond de tentatives atteint ({maxAttempts})
                                    </p>
                                    {conf?.disqualifiedReasonSlug ? (
                                      <p className="mt-1 text-muted-foreground dark:text-amber-200/90">
                                        Motif enregistré :{' '}
                                        <span className="font-medium text-foreground dark:text-amber-50">
                                          {labelForDisqualReasonSlug(
                                            conf.disqualifiedReasonSlug,
                                            codSettings?.codDisqualReasonItems,
                                          )}
                                        </span>
                                      </p>
                                    ) : (
                                      <p className="mt-1 text-muted-foreground dark:text-amber-200/90">
                                        Le nombre maximal de passages «&nbsp;Appelé&nbsp;» défini par l’administrateur
                                        est atteint ; la fiche peut passer en annulée automatiquement.
                                      </p>
                                    )}
                                  </div>
                                ) : null}
                                {mergedActivity.length > 0 ? (
                                  <ul className="list-none space-y-2.5 text-left">
                                    {mergedActivity.map((row, i) => (
                                      <li
                                        key={`${row.kind}-${row.at}-${i}`}
                                        className="border-b border-border/70 pb-2.5 text-[11px] leading-snug last:border-0 last:pb-0"
                                      >
                                        {row.kind === 'status' ? (
                                          <>
                                            <p className="font-semibold text-foreground">
                                              {statusLabelFromHistorySlug(row.status)}
                                            </p>
                                            <p className="mt-0.5 text-muted-foreground">
                                              <span className="font-medium text-foreground/90">{row.byName}</span>
                                              <span className="tabular-nums">
                                                {' '}
                                                · {dtf.format(new Date(row.at))}
                                              </span>
                                            </p>
                                          </>
                                        ) : (
                                          <>
                                            <p className="font-semibold text-foreground">
                                              Tentative d’appel (compteur)
                                            </p>
                                            <p className="mt-0.5 text-muted-foreground">
                                              <span className="font-medium text-foreground/90">{row.byName}</span>
                                              <span className="tabular-nums">
                                                {' '}
                                                · {dtf.format(new Date(row.at))}
                                              </span>
                                            </p>
                                          </>
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                ) : n === 0 ? (
                                  <p className="text-[11px] text-muted-foreground">Aucune action enregistrée.</p>
                                ) : (
                                  <p className="text-[11px] text-muted-foreground">
                                    Détail indisponible — données antérieures à l’historique détaillé.
                                  </p>
                                )}
                                {legacyExtra > 0 ? (
                                  <p className="mt-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
                                    {legacyExtra} tentative(s) antérieure(s) sans détail dans l’historique.
                                  </p>
                                ) : null}
                              </PopoverContent>
                            </Popover>
                          )
                        }
                        case 'phone': {
                          const phone = codRowEffectivePhoneRaw(order, conf)
                          const formatted = formatPhoneForTable(phone)
                          const flagged = Boolean(order.blacklisted_customer)
                          if (!formatted) {
                            return <span className="text-muted-foreground">—</span>
                          }
                          return (
                            <a
                              href={formatted.href}
                              className={cn(
                                'inline-flex max-w-full items-center justify-end gap-1 font-mono text-[11px] font-semibold tabular-nums underline-offset-2 hover:underline',
                                flagged
                                  ? cn(
                                      COD_FLAGGED_CLIENT_TEXT_CLASS,
                                      'hover:text-[#C25555] dark:hover:text-[#F0B8B8]',
                                    )
                                  : 'text-slate-900 hover:text-[#1F2937] dark:text-foreground dark:hover:text-primary',
                              )}
                              title={phone}
                            >
                              {formatted.prefix ? (
                                <span
                                  className={cn(
                                    'text-[10px] font-medium',
                                    flagged
                                      ? COD_FLAGGED_CLIENT_TEXT_CLASS
                                      : 'text-[#1F2937] dark:text-primary',
                                  )}
                                >
                                  {formatted.prefix}
                                </span>
                              ) : null}
                              <span>{formatted.number}</span>
                            </a>
                          )
                        }
                        case 'product':
                          return orderedProductLabel(order)
                        case 'delivery': {
                          const d = getCodDeliveryColumnDisplay(
                            order,
                            conf,
                            deliveryDropdownOptions,
                          )
                          const deliveryFc = isCodDeliveryFulfillmentCenter(
                            order,
                            d,
                            deliveryDropdownOptions,
                          )
                          const deliveryLabel = codDeliveryColumnUiLabel(
                            d,
                            order,
                            conf,
                            fulfillmentSettings,
                          )
                          const availFrom = conf?.deliveryAvailableFrom?.trim()
                          const availTo = conf?.deliveryAvailableTo?.trim()
                          const availNote = conf?.deliveryAvailableNote?.trim()
                          const hasAvailRange = Boolean(availFrom && availTo)
                          const noteOnlyInternal =
                            d === 'internal' && !hasAvailRange && Boolean(availNote)
                          const showNoteHint =
                            d === 'internal' && Boolean(availNote) && (hasAvailRange || noteOnlyInternal)
                          const displayClass = cn(
                            'inline-flex min-h-7 min-w-[108px] max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium shadow-xs',
                            'cursor-default opacity-95',
                            deliveryMenuToneClass(d, { fulfillmentCenter: deliveryFc }),
                          )
                          const labelInner = (
                            <span className="inline-flex min-w-0 items-center gap-1 truncate">
                              {d === 'internal' ? (
                                <UserRound className="size-3 shrink-0 opacity-80" aria-hidden />
                              ) : deliveryFc ? (
                                <Package className="size-3 shrink-0 opacity-80" aria-hidden />
                              ) : d === 'shipper' ? (
                                <Truck className="size-3 shrink-0 opacity-80" aria-hidden />
                              ) : null}
                              <span className="truncate">{deliveryLabel}</span>
                              {d === 'internal' && hasAvailRange ? (
                                <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-normal text-muted-foreground">
                                  <Clock className="size-3 opacity-90" aria-hidden />
                                  <span className="tabular-nums">
                                    {availFrom}–{availTo}
                                  </span>
                                </span>
                              ) : null}
                              {showNoteHint && availNote ? (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <button
                                      type="button"
                                      tabIndex={0}
                                      className="inline-flex shrink-0 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
                                      aria-label={`Note client : ${availNote}`}
                                    >
                                      <StickyNote className="size-3" aria-hidden />
                                    </button>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" className="max-w-[252px] text-xs">
                                    {availNote}
                                  </TooltipContent>
                                </Tooltip>
                              ) : null}
                            </span>
                          )
                          const availSuffix =
                            d === 'internal' && hasAvailRange
                              ? ` Créneau client ${availFrom}–${availTo}.`
                              : d === 'internal' && noteOnlyInternal && availNote
                                ? ` Note client : ${availNote}.`
                                : ''
                          const deliveryAriaLabel =
                            status === 'confirmed'
                              ? `Livraison figée : commande COD confirmée. ${d == null ? 'À définir.' : deliveryLabel}${availSuffix}`
                              : d == null
                                ? 'Mode de livraison à définir au stade Pack & Pick (plusieurs modes actifs)'
                                : `Mode de livraison : ${deliveryLabel} (lecture seule dans le tableau)${availSuffix}`
                          return (
                            <div className="flex min-w-0 max-w-[min(100%,252px)] flex-row flex-nowrap items-center gap-x-1.5 py-0.5">
                              <div className="shrink-0">
                                <div className={displayClass} role="status" aria-label={deliveryAriaLabel}>
                                  {labelInner}
                                </div>
                              </div>
                            </div>
                          )
                        }
                        case 'created':
                          return dtf.format(new Date(order.created_at))
                        case 'status':
                          return (
                            <div className="flex min-w-0 flex-col items-end gap-0.5 py-0.5 leading-tight">
                              <Badge
                                variant="secondary"
                                className={cn(
                                  'inline-flex h-5 max-w-[148px] truncate border-0 px-1.5 py-0 text-[10px] font-normal leading-none',
                                  deliveryStatusBadgeClass(
                                    conf?.deliveryType,
                                    conf?.internalDeliveryStatus,
                                    status,
                                    {
                                      erpOrderStatus: order.erp_order_status,
                                      orderFulfillmentConfigType: orderFulfillmentCtx,
                                      orderExecutionFulfillmentType: order.executionFulfillmentType,
                                    },
                                  ),
                                )}
                              >
                                {deliveryStatusLabel(
                                  conf?.deliveryType,
                                  conf?.internalDeliveryStatus,
                                  fulfillmentSettings,
                                  orderFulfillmentCtx,
                                  status,
                                  {
                                    erpOrderStatus: order.erp_order_status,
                                    orderExecutionFulfillmentType: order.executionFulfillmentType,
                                  },
                                )}
                              </Badge>
                              {codShowsInternalDeliveryPipeline(status) &&
                              conf?.deliveryType === 'internal' &&
                              conf.internalDeliveryStatus === 'scheduled' &&
                              conf.scheduledDeliveryAt ? (
                                <span
                                  className="inline-flex w-max max-w-[132px] items-center justify-end gap-1 whitespace-nowrap text-[10px] font-medium tabular-nums text-violet-700 dark:text-violet-200"
                                  title={dtf.format(new Date(conf.scheduledDeliveryAt))}
                                >
                                  <CalendarClock className="size-3 shrink-0 opacity-80" aria-hidden />
                                  <span>{dtf.format(new Date(conf.scheduledDeliveryAt))}</span>
                                </span>
                              ) : null}
                            </div>
                          )
                        case 'details':
                          return (
                            <div className="flex justify-center py-0.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 gap-1 px-2 text-[11px]"
                                aria-label={`Détails de la commande ${order.name}`}
                                onClick={() => setOrderDetailsModalOrder(order)}
                              >
                                <Info className="size-3.5 shrink-0 opacity-90" aria-hidden />
                                Détails
                              </Button>
                            </div>
                          )
                        default:
                          return null
                      }
                    }

                    return (
                      <TableRow
                        key={
                          row.type === 'doublon_group'
                            ? `doublon-${row.orders.map((o) => o.id).join('-')}`
                            : order.id
                        }
                      >
                        <TableCell className="w-10 px-2 align-middle">
                          <input
                            type="checkbox"
                            aria-label={`Selectionner la commande ${order.name}`}
                            data-row-select="true"
                            checked={selectedRowIds.has(order.id)}
                            onChange={(e) =>
                              setSelectedRowIds((prev) => {
                                const next = new Set(prev)
                                if (e.currentTarget.checked) next.add(order.id)
                                else next.delete(order.id)
                                return next
                              })
                            }
                            className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                          />
                        </TableCell>
                        {visibleColumnOrder.map((colId) => {
                          const meta = COD_COLUMN_META[colId]
                          return (
                            <TableCell
                              key={colId}
                              className={cn('min-w-0 px-1.5 py-1', cellClass(colId))}
                              style={{
                                width: widthOf(colId),
                                minWidth: meta.minWidth,
                                maxWidth: meta.maxWidth,
                              }}
                            >
                              {cellContent(colId)}
                            </TableCell>
                          )
                        })}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
            )}
            <div className="mt-4 flex min-w-0 flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4">
              <p className="min-w-0 text-xs tabular-nums text-muted-foreground sm:min-h-[2rem] sm:max-w-[min(100%,28rem)]">
                {totalOrders === 0
                  ? '—'
                  : `Affichage ${safePage * perPageResolved + 1}–${Math.min(totalOrders, (safePage + 1) * perPageResolved)} sur ${totalOrders} commande${totalOrders > 1 ? 's' : ''}`}
              </p>
              <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="whitespace-nowrap">Par page</span>
                  <select
                    value={pageSize}
                    aria-label="Nombre de commandes par page"
                    onChange={(e) => {
                      const n = normalizeCodPageSize(Number(e.target.value), 25)
                      setPageSize(n)
                      setPage(0)
                      setPageCursor(null)
                      setCursorStack([])
                      persistCodPagePrefs({ pageSize: n })
                    }}
                    className={cn(
                      'h-8 rounded-lg border border-input bg-background px-2 py-1 text-xs font-medium text-foreground shadow-xs outline-none',
                      'focus-visible:ring-2 focus-visible:ring-ring/40',
                    )}
                  >
                    {COD_PAGE_SIZE_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <nav
                  className="flex max-w-full flex-wrap items-center gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:pb-0"
                  aria-label={`Pagination, page ${displayCurrentOneBased} sur ${displayPageCount}`}
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2"
                    disabled={cursorStack.length === 0 && page === 0}
                    onClick={() => {
                      setPage(0)
                      setPageCursor(null)
                      setCursorStack([])
                    }}
                    aria-label="Première page"
                    title="Revenir à la première page"
                  >
                    <ChevronsLeft className="size-4" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2"
                    disabled={cursorStack.length === 0}
                    onClick={() => {
                      setCursorStack((stack) => {
                        const next = stack.slice(0, -1)
                        setPageCursor(next[next.length - 1] ?? null)
                        setPage((p) => Math.max(0, p - 1))
                        return next
                      })
                    }}
                    aria-label="Page précédente"
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                  </Button>
                  <span className="flex h-8 min-w-[2.75rem] items-center justify-center px-1.5 text-xs font-medium tabular-nums text-muted-foreground">
                    <span className="text-foreground">{displayCurrentOneBased}</span>
                    <span className="mx-0.5 text-muted-foreground/70" aria-hidden>
                      /
                    </span>
                    <span>{displayPageCount}</span>
                  </span>
                  {visiblePageItems(displayPageCount, displayCurrentOneBased - 1).map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        className="flex h-8 min-w-8 select-none items-center justify-center px-1 font-medium leading-none tracking-[0.2em] text-muted-foreground"
                        aria-hidden
                      >
                        ···
                      </span>
                    ) : (
                      <Button
                        key={item}
                        type="button"
                        variant={item === displayCurrentOneBased ? 'default' : 'outline'}
                        size="sm"
                        className="h-8 min-w-8 px-2"
                        disabled={
                          ordersQuery.isFetching ||
                          item === displayCurrentOneBased ||
                          item > cursorNavPageCount
                        }
                        title={
                          item > cursorNavPageCount
                            ? 'Avancez page par page pour atteindre cette page (navigation par curseur).'
                            : undefined
                        }
                        onClick={() => {
                          const targetIndex = item - 1
                          if (targetIndex === safePage) return
                          if (targetIndex === safePage + 1) {
                            const next = ordersQuery.data?.nextCursor
                            if (!next) return
                            setCursorStack((stack) => [...stack, pageCursor])
                            setPageCursor(next)
                            setPage(targetIndex)
                            return
                          }
                          if (targetIndex <= cursorStack.length) {
                            setPageCursor(cursorStack[targetIndex] ?? null)
                            setCursorStack((stack) => stack.slice(0, targetIndex))
                            setPage(targetIndex)
                          }
                        }}
                        aria-label={
                          item === displayCurrentOneBased ? `Page ${item}` : `Aller à la page ${item}`
                        }
                        aria-current={item === displayCurrentOneBased ? 'page' : undefined}
                      >
                        {item}
                      </Button>
                    ),
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2"
                    disabled={!ordersQuery.data?.hasMore || !ordersQuery.data?.nextCursor}
                    onClick={() => {
                      const next = ordersQuery.data?.nextCursor
                      if (!next) return
                      setCursorStack((stack) => [...stack, pageCursor])
                      setPageCursor(next)
                      setPage((p) => p + 1)
                    }}
                    aria-label="Page suivante"
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </Button>
                </nav>
              </div>
            </div>
            </>
          )}
        </CardContent>
      </Card>
      </div>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-50 bg-black/50',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          )}
        />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 grid max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-lg outline-none sm:p-8',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-150',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-150',
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <PhoneCall className="mt-0.5 size-5 shrink-0 text-[#00897B]" aria-hidden />
              <div className="min-w-0 space-y-1">
                <DialogPrimitive.Title className="text-lg font-semibold leading-tight text-foreground">
                  Paramètres Confirmation
                </DialogPrimitive.Title>
                <p className="text-sm text-muted-foreground">
                  Appels COD, menus, motifs et commandes manuelles.
                </p>
              </div>
            </div>
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="ghost" size="icon-sm" className="shrink-0" aria-label="Fermer">
                <X className="size-4" aria-hidden />
              </Button>
            </DialogPrimitive.Close>
          </div>

          <div className="space-y-4">
            {codSettingsError ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-destructive">{codSettingsError}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => void loadCodSettings(true)}
                >
                  Réessayer
                </Button>
              </div>
            ) : null}
            {codSettingsLoading || !codSettings ? (
              <div className="space-y-3">
                <SkeletonText lines={2} className="w-3/4" />
                <Skeleton className="h-11 max-w-xs rounded-lg" />
              </div>
            ) : (
              <div className="space-y-6">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">Appels COD</h3>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="min-w-[12rem] py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Réglage
                          </TableHead>
                          <TableHead className="min-w-[8rem] py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Valeur
                          </TableHead>
                          <TableHead className="w-[11rem] py-2 text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Action
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        <TableRow className="hover:bg-muted/40">
                          <TableCell className="align-top text-sm">
                            <span className="font-medium text-foreground">Tentatives «&nbsp;Appelé&nbsp;» max.</span>
                            <p className="mt-1 text-xs text-muted-foreground">
                              <strong>0</strong> = illimité (pas de bascule auto en annulée).
                            </p>
                          </TableCell>
                          <TableCell className="align-top">
                            <Input
                              id={codMaxAttemptsInputId}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={999}
                              value={codDraft}
                              onChange={(e) => setCodDraft(e.target.value)}
                              className="h-10 w-full max-w-[10rem] rounded-lg font-mono tabular-nums"
                              disabled={codSettingsSaving}
                              aria-label="Tentatives maximum"
                            />
                          </TableCell>
                          <TableCell className="align-top text-end">
                            <Button
                              type="button"
                              size="sm"
                              className={cn(academyPrimarySolidButtonClass, 'px-4')}
                              disabled={codSettingsSaving}
                              onClick={() => void saveCodMaxCallAttempts()}
                            >
                              {codSettingsSaving ? (
                                <>
                                  <Loader2 className="size-4 animate-spin" aria-hidden />
                                  …
                                </>
                              ) : (
                                'Enregistrer'
                              )}
                            </Button>
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-5">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-foreground">Menu «&nbsp;Marquer&nbsp;»</h3>
                    <p className="text-xs text-muted-foreground">
                      Libellés affichés aux agents. Les statuts intégrés
                      (cadenas) ont un libellé et une ligne fixes ; ajoutez des entrées personnalisées avec «
                      Ajouter ».
                    </p>
                  </div>
                  <div
                    ref={markMenuScrollRef}
                    className="max-h-[min(360px,50vh)] overflow-auto rounded-xl border border-border/90 bg-muted/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] dark:bg-muted/10 dark:shadow-none"
                  >
                    <Table>
                      <TableHeader>
                        <TableRow className="sticky top-0 z-10 border-b bg-muted/90 backdrop-blur-sm hover:bg-muted/90 dark:bg-muted/80">
                          <TableHead className="min-w-[14rem] py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Libellé
                          </TableHead>
                          <TableHead className="w-[4rem] py-2.5 text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <span className="sr-only">Actions</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {markMenuLocal.length === 0 ? (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={2} className="py-8 text-center text-sm text-muted-foreground">
                              Aucune ligne — ajoutez puis enregistrez.
                            </TableCell>
                          </TableRow>
                        ) : (
                          markMenuLocal.map((row, i) => {
                            const isBuiltIn = isCodBuiltInMarkMenuId(row.id)
                            return (
                            <TableRow
                              key={row.id}
                              data-cod-mark-row={row.id}
                              className={cn(
                                'border-border/60 hover:bg-background/80 dark:hover:bg-muted/30',
                                isBuiltIn && 'bg-muted/[0.12] dark:bg-muted/15',
                              )}
                            >
                              <TableCell className="py-2.5">
                                <Input
                                  type="text"
                                  value={row.label}
                                  onChange={(e) => {
                                    const next = [...markMenuLocal]
                                    next[i] = { ...next[i], label: e.target.value }
                                    setMarkMenuLocal(next)
                                  }}
                                  disabled={codSettingsSaving || isBuiltIn}
                                  className={cn(
                                    'h-9 min-w-0 border-border/80 text-sm shadow-xs',
                                    isBuiltIn ? 'bg-muted/30 text-foreground' : 'bg-card',
                                  )}
                                  maxLength={200}
                                  placeholder="Libellé dans le menu"
                                  aria-label={
                                    isBuiltIn ? `Libellé intégré : ${row.label}` : `Libellé ligne ${i + 1}`
                                  }
                                />
                              </TableCell>
                              <TableCell className="py-2.5 text-end align-middle">
                                {isBuiltIn ? (
                                  <span
                                    className="inline-flex size-9 items-center justify-center text-muted-foreground"
                                    title="Statut intégré (non modifiable)"
                                  >
                                    <Lock className="size-4 shrink-0" aria-hidden />
                                    <span className="sr-only">Statut intégré, non supprimable</span>
                                  </span>
                                ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-destructive hover:text-destructive"
                                  disabled={codSettingsSaving}
                                  onClick={() => {
                                    setMarkMenuLocal((prev) => prev.filter((_, j) => j !== i))
                                  }}
                                  aria-label="Retirer cette ligne"
                                >
                                  <Trash2 className="size-4" aria-hidden />
                                </Button>
                                )}
                              </TableCell>
                            </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5 sm:w-auto"
                      disabled={codSettingsSaving}
                      onClick={() => {
                        setCodSettingsFeedback(null)
                        const id = newCodSettingsRowId()
                        const value = newCodMarkMenuStoredValue()
                        codSettingsRowFocusRef.current = { section: 'mark', id }
                        setMarkMenuLocal((prev) => [...prev, { id, value, label: '' }])
                      }}
                    >
                      <Plus className="size-4" aria-hidden />
                      Ajouter
                    </Button>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={codSettingsSaving || !markMenuDirty}
                        onClick={() => {
                          if (!codSettings) return
                          setMarkMenuLocal(deriveCodMarkMenuItemsForUi(codSettings).map((r) => ({ ...r })))
                          setCodSettingsFeedback(null)
                        }}
                      >
                        Réinitialiser
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className={cn(academyPrimarySolidButtonClass, 'w-full px-4 sm:w-auto')}
                        disabled={codSettingsSaving || !markMenuDirty}
                        onClick={() => void saveCodMarkMenu()}
                      >
                        {codSettingsSaving ? (
                          <>
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                            Enregistrement…
                          </>
                        ) : (
                          'Enregistrer le menu'
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-5">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-foreground">Motifs d’annulation</h3>
                    <p className="text-xs text-muted-foreground">
                      Libellés du menu annulation. Les motifs intégrés
                      (cadenas) sont fixes ; utilisez « Ajouter » pour les vôtres.
                    </p>
                  </div>
                  <div
                    ref={disqualMenuScrollRef}
                    className="max-h-[min(360px,50vh)] overflow-auto rounded-xl border border-border/90 bg-muted/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] dark:bg-muted/10 dark:shadow-none"
                  >
                    <Table>
                      <TableHeader>
                        <TableRow className="sticky top-0 z-10 border-b bg-muted/90 backdrop-blur-sm hover:bg-muted/90 dark:bg-muted/80">
                          <TableHead className="min-w-[14rem] py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Libellé
                          </TableHead>
                          <TableHead className="w-[4rem] py-2.5 text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <span className="sr-only">Actions</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {disqualMenuLocal.length === 0 ? (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={2} className="py-8 text-center text-sm text-muted-foreground">
                              Aucune ligne — ajoutez puis enregistrez.
                            </TableCell>
                          </TableRow>
                        ) : (
                          disqualMenuLocal.map((row, i) => {
                            const isBuiltIn = isCodBuiltInDisqualReasonId(row.id)
                            return (
                            <TableRow
                              key={row.id}
                              data-cod-disqual-row={row.id}
                              className={cn(
                                'border-border/60 hover:bg-background/80 dark:hover:bg-muted/30',
                                isBuiltIn && 'bg-muted/[0.12] dark:bg-muted/15',
                              )}
                            >
                              <TableCell className="py-2.5">
                                <Input
                                  type="text"
                                  value={row.label}
                                  onChange={(e) => {
                                    const next = [...disqualMenuLocal]
                                    next[i] = { ...next[i], label: e.target.value }
                                    setDisqualMenuLocal(next)
                                  }}
                                  disabled={codSettingsSaving || isBuiltIn}
                                  className={cn(
                                    'h-9 min-w-0 border-border/80 text-sm shadow-xs',
                                    isBuiltIn ? 'bg-muted/30 text-foreground' : 'bg-card',
                                  )}
                                  maxLength={200}
                                  placeholder="Libellé dans le menu"
                                  aria-label={
                                    isBuiltIn ? `Motif intégré : ${row.label}` : `Libellé motif ${i + 1}`
                                  }
                                />
                              </TableCell>
                              <TableCell className="py-2.5 text-end align-middle">
                                {isBuiltIn ? (
                                  <span
                                    className="inline-flex size-9 items-center justify-center text-muted-foreground"
                                    title="Motif intégré (non modifiable)"
                                  >
                                    <Lock className="size-4 shrink-0" aria-hidden />
                                    <span className="sr-only">Motif intégré, non supprimable</span>
                                  </span>
                                ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-destructive hover:text-destructive"
                                  disabled={codSettingsSaving}
                                  onClick={() => {
                                    setDisqualMenuLocal((prev) => prev.filter((_, j) => j !== i))
                                  }}
                                  aria-label="Retirer cette ligne"
                                >
                                  <Trash2 className="size-4" aria-hidden />
                                </Button>
                                )}
                              </TableCell>
                            </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5 sm:w-auto"
                      disabled={codSettingsSaving}
                      onClick={() => {
                        setCodSettingsFeedback(null)
                        const id = newCodSettingsRowId()
                        const slug = newCodDisqualMenuStoredSlug()
                        codSettingsRowFocusRef.current = { section: 'disqual', id }
                        setDisqualMenuLocal((prev) => [...prev, { id, slug, label: '' }])
                      }}
                    >
                      <Plus className="size-4" aria-hidden />
                      Ajouter
                    </Button>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={codSettingsSaving || !disqualMenuDirty}
                        onClick={() => {
                          if (!codSettings) return
                          setDisqualMenuLocal(
                            deriveCodDisqualReasonItemsForUi(codSettings).map((r) => ({ ...r })),
                          )
                          setCodSettingsFeedback(null)
                        }}
                      >
                        Réinitialiser
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className={cn(academyPrimarySolidButtonClass, 'w-full px-4 sm:w-auto')}
                        disabled={codSettingsSaving || !disqualMenuDirty}
                        onClick={() => void saveCodDisqualReasonMenu()}
                      >
                        {codSettingsSaving ? (
                          <>
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                            Enregistrement…
                          </>
                        ) : (
                          'Enregistrer les motifs'
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-5">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-foreground">Motifs d’achat</h3>
                    <p className="text-xs text-muted-foreground">
                      Suggestions dans « Confirmer la commande ». Liste vide = champ masqué pour les agents. Les
                      suggestions intégrées (cadenas) sont fixes ; utilisez « Ajouter » pour les vôtres.
                    </p>
                  </div>
                  <div
                    ref={purchaseReasonsScrollRef}
                    className="max-h-[min(360px,50vh)] overflow-auto rounded-xl border border-border/90 bg-muted/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] dark:bg-muted/10 dark:shadow-none"
                  >
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="min-w-[16rem] py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Libellé
                          </TableHead>
                          <TableHead className="w-[4rem] py-2.5 text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <span className="sr-only">Actions</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {purchaseReasonsLocal.length === 0 ? (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={2} className="py-8 text-center text-sm text-muted-foreground">
                              Aucun motif — champ masqué pour les agents. Utilisez « Ajouter » pour en proposer.
                            </TableCell>
                          </TableRow>
                        ) : (
                          purchaseReasonsLocal.map((row, i) => {
                            const isBuiltIn = isCodBuiltInPurchaseReasonId(row.id)
                            return (
                            <TableRow
                              key={row.id}
                              data-cod-purchase-row={row.id}
                              className={cn(
                                'border-border/60 hover:bg-background/80 dark:hover:bg-muted/30',
                                isBuiltIn && 'bg-muted/[0.12] dark:bg-muted/15',
                              )}
                            >
                              <TableCell className="py-2.5">
                                <Input
                                  type="text"
                                  value={row.label}
                                  onChange={(e) => {
                                    const next = [...purchaseReasonsLocal]
                                    next[i] = { ...next[i], label: e.target.value }
                                    setPurchaseReasonsLocal(next)
                                  }}
                                  placeholder="Ex. Cadeau, besoin urgent…"
                                  disabled={codSettingsSaving || isBuiltIn}
                                  className={cn(
                                    'h-9 min-w-0 border-border/80 text-sm shadow-xs',
                                    isBuiltIn ? 'bg-muted/30 text-foreground' : 'bg-card',
                                  )}
                                  maxLength={200}
                                  aria-label={
                                    isBuiltIn ? `Motif d’achat intégré : ${row.label}` : `Motif d’achat ${i + 1}`
                                  }
                                />
                              </TableCell>
                              <TableCell className="py-2.5 text-end align-middle">
                                {isBuiltIn ? (
                                  <span
                                    className="inline-flex size-9 items-center justify-center text-muted-foreground"
                                    title="Suggestion intégrée (non modifiable)"
                                  >
                                    <Lock className="size-4 shrink-0" aria-hidden />
                                    <span className="sr-only">Suggestion intégrée, non supprimable</span>
                                  </span>
                                ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-destructive hover:text-destructive"
                                  disabled={codSettingsSaving}
                                  onClick={() => {
                                    setPurchaseReasonsLocal((prev) => prev.filter((_, j) => j !== i))
                                  }}
                                  aria-label="Retirer ce motif"
                                >
                                  <Trash2 className="size-4" aria-hidden />
                                </Button>
                                )}
                              </TableCell>
                            </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full gap-1.5 sm:w-auto"
                        disabled={codSettingsSaving}
                        onClick={() => {
                          setCodSettingsFeedback(null)
                          const id = newCodSettingsRowId()
                          codSettingsRowFocusRef.current = { section: 'purchase', id }
                          setPurchaseReasonsLocal((prev) => [...prev, { id, label: '' }])
                        }}
                      >
                        <Plus className="size-4" aria-hidden />
                        Ajouter
                      </Button>
                    </div>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={codSettingsSaving || !purchaseReasonsDirty}
                        onClick={() => {
                          setPurchaseReasonsLocal(
                            deriveCodPurchaseReasonsForUi(codSettings).map((r) => ({ ...r })),
                          )
                          setCodSettingsFeedback(null)
                        }}
                      >
                        Réinitialiser
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className={cn(academyPrimarySolidButtonClass, 'w-full px-4 sm:w-auto')}
                        disabled={codSettingsSaving || !purchaseReasonsDirty}
                        onClick={() => void saveCodPurchaseReasons()}
                      >
                        {codSettingsSaving ? (
                          <>
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                            Enregistrement…
                          </>
                        ) : (
                          'Enregistrer les motifs'
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-5">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-foreground">Commandes manuelles</h3>
                    <p className="text-xs text-muted-foreground">
                      Sources proposées dans « Créer commande ». Les sources intégrées (cadenas) sont fixes ;
                      utilisez « Ajouter » pour les vôtres.
                    </p>
                  </div>
                  <div className="max-h-[min(360px,50vh)] overflow-auto rounded-xl border border-border/90 bg-muted/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] dark:bg-muted/10 dark:shadow-none">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="min-w-[16rem] py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Libellé
                          </TableHead>
                          <TableHead className="w-[4rem] py-2.5 text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <span className="sr-only">Actions</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {manualSourcesLocal.length === 0 ? (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={2} className="py-8 text-center text-sm text-muted-foreground">
                              Aucune source — utilisez « Ajouter » pour en proposer.
                            </TableCell>
                          </TableRow>
                        ) : (
                          manualSourcesLocal.map((row, i) => {
                            const isBuiltIn = isCodBuiltInManualOrderSourceId(row.id)
                            return (
                              <TableRow
                                key={row.id}
                                className={cn(
                                  'border-border/60 hover:bg-background/80 dark:hover:bg-muted/30',
                                  isBuiltIn && 'bg-muted/[0.12] dark:bg-muted/15',
                                )}
                              >
                                <TableCell className="py-2.5">
                                  <Input
                                    id={`${codManualOrderSettingsFormId}-src-${row.id}`}
                                    type="text"
                                    value={row.label}
                                    onChange={(e) => {
                                      const next = [...manualSourcesLocal]
                                      next[i] = { ...next[i], label: e.target.value }
                                      setManualSourcesLocal(next)
                                    }}
                                    placeholder="Ex. Boutique physique"
                                    disabled={codSettingsSaving || isBuiltIn}
                                    className={cn(
                                      'h-9 min-w-0 border-border/80 text-sm shadow-xs',
                                      isBuiltIn ? 'bg-muted/30 text-foreground' : 'bg-card',
                                    )}
                                    maxLength={120}
                                    autoComplete="off"
                                    aria-label={
                                      isBuiltIn
                                        ? `Source intégrée : ${row.label}`
                                        : `Source personnalisée ${i + 1}`
                                    }
                                  />
                                </TableCell>
                                <TableCell className="py-2.5 text-end align-middle">
                                  {isBuiltIn ? (
                                    <span
                                      className="inline-flex size-9 items-center justify-center text-muted-foreground"
                                      title="Suggestion intégrée (non modifiable)"
                                    >
                                      <Lock className="size-4 shrink-0" aria-hidden />
                                      <span className="sr-only">Suggestion intégrée, non supprimable</span>
                                    </span>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="text-destructive hover:text-destructive"
                                      disabled={codSettingsSaving}
                                      onClick={() => {
                                        setManualSourcesLocal((prev) => prev.filter((_, j) => j !== i))
                                      }}
                                      aria-label="Retirer cette source"
                                    >
                                      <Trash2 className="size-4" aria-hidden />
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5 sm:w-auto"
                      disabled={codSettingsSaving}
                      onClick={() => {
                        setCodSettingsFeedback(null)
                        setManualSourcesLocal((prev) => [
                          ...prev,
                          { id: newCodSettingsRowId(), label: '' },
                        ])
                      }}
                    >
                      <Plus className="size-4" aria-hidden />
                      Ajouter
                    </Button>
                  </div>
                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full sm:w-auto"
                      disabled={codSettingsSaving || !manualOrderSettingsDirty}
                      onClick={() => {
                        if (!codSettings) return
                        setManualSourcesLocal(deriveManualOrderSourcesForUi(codSettings).map((r) => ({ ...r })))
                        setCodSettingsFeedback(null)
                      }}
                    >
                      Réinitialiser
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className={cn(academyPrimarySolidButtonClass, 'w-full px-4 sm:w-auto')}
                      disabled={codSettingsSaving || !manualOrderSettingsDirty}
                      onClick={() => void saveCodManualOrderSettings()}
                    >
                      {codSettingsSaving ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                          Enregistrement…
                        </>
                      ) : (
                        'Enregistrer les commandes manuelles'
                      )}
                    </Button>
                  </div>
                </div>

                {codSettingsFeedback ? (
                  <p
                    className={cn(
                      'text-sm',
                      codSettingsFeedback.type === 'ok' ? academySuccessText : 'text-destructive',
                    )}
                    role={codSettingsFeedback.type === 'err' ? 'alert' : 'status'}
                  >
                    {codSettingsFeedback.text}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>

    <CodConfirmOrderDialog
      order={confirmModalOrder}
      confirmOpenSeq={confirmOpenSeq}
      onOpenChange={(open) => {
        if (!open) {
          setConfirmModalOrder(null)
          setConfirmError(null)
          setConfirmInsufficientStock(null)
          setCodBlacklistWarn(null)
          setConfirmStockPreviewLoading(false)
          setConfirmWarehouseOptions([])
          setConfirmWarehouseLoading(false)
        }
      }}
      codSettings={codSettings}
      fulfillmentSettings={fulfillmentSettings}
      codDeliveryUiOptions={confirmModalDeliveryUiOptions}
      tenantDeliveryUiOptions={tenantCodDeliveryOptions}
      codDeliveryForcedOption={confirmModalDeliveryForcedOption ?? codDeliveryForcedOption}
      confirmation={
        confirmModalOrder ? confirmationsByOrderId[String(confirmModalOrder.id)] : undefined
      }
      savingOrderId={savingOrderId}
      confirmError={confirmError}
      confirmInsufficientStock={confirmInsufficientStock}
      stockPreviewLoading={confirmStockPreviewLoading}
      preparationWarehouseOptions={confirmWarehouseOptions}
      preparationWarehouseLoading={confirmWarehouseLoading}
      user={user}
      codBlacklistWarn={codBlacklistWarn}
      onDismissBlacklistWarn={() => setCodBlacklistWarn(null)}
      onSubmit={(draft, force) => void submitConfirmModal(draft, force)}
      purchaseReasonOptions={codPurchaseReasonOptions}
      onDeliveryModeForStockPreview={(opt) => {
        if (!confirmModalOrder || !token || !selectedShopDomain) return
        stockPreviewSeqRef.current += 1
        const seq = stockPreviewSeqRef.current
        if (opt !== 'internal' && opt !== 'externe') {
          setConfirmInsufficientStock(null)
          setConfirmStockPreviewLoading(false)
          setConfirmWarehouseOptions([])
          setConfirmWarehouseLoading(false)
          return
        }
        setConfirmStockPreviewLoading(true)
        setConfirmWarehouseLoading(true)
        void loadConfirmPreparationWarehouses(confirmModalOrder)
        queueMicrotask(() => {
          void prefetchStockForConfirm(confirmModalOrder, seq, {
            deliveryUiOption: opt,
            deliveryType: deliveryOptionToType(opt),
          })
        })
      }}
    />

    <DialogPrimitive.Root
      open={scheduleModalOrder !== null}
      onOpenChange={(open) => {
        if (!open) {
          setScheduleModalOrder(null)
          setScheduleError(null)
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-50 bg-black/50',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          )}
        />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 grid max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-0 overflow-y-auto rounded-2xl border border-border bg-card p-0 shadow-xl outline-none ring-1 ring-black/[0.04] dark:ring-white/10',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-150',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-150',
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border bg-muted/25 px-6 pb-4 pt-5 dark:bg-muted/15">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-600/12 text-violet-700 shadow-inner dark:bg-violet-500/15 dark:text-violet-300"
                aria-hidden
              >
                <CalendarClock className="size-5" />
              </div>
              <div className="min-w-0 space-y-1.5 pt-0.5">
                <DialogPrimitive.Title className="text-lg font-semibold leading-snug tracking-tight text-foreground">
                  Rappel planifié
                </DialogPrimitive.Title>
                {scheduleModalOrder ? (
                  <p className="text-xs text-muted-foreground">
                    Commande{' '}
                    <span className="rounded-md bg-background/90 px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground ring-1 ring-black/[0.06] dark:bg-background dark:ring-white/10">
                      {scheduleModalOrder.name}
                    </span>
                  </p>
                ) : null}
              </div>
            </div>
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="ghost" size="icon-sm" className="-mr-1 shrink-0" aria-label="Fermer">
                <X className="size-4" aria-hidden />
              </Button>
            </DialogPrimitive.Close>
          </div>

          <div className="space-y-4 px-6 pb-2 pt-5">
            <div className="space-y-1.5">
              <label htmlFor={`${scheduleCallbackFormId}-dt`} className="text-sm font-medium text-foreground">
                Date et heure du rappel
              </label>
              <Input
                id={`${scheduleCallbackFormId}-dt`}
                type="datetime-local"
                value={scheduleDraftAt}
                onChange={(e) => setScheduleDraftAt(e.target.value)}
                className="h-11 bg-card font-mono text-sm tabular-nums"
              />
              <p className="text-xs text-muted-foreground">
                Fuseau horaire : celui de votre navigateur. Vous pourrez modifier le créneau en rouvrant « Rappel
                planifié… » depuis le menu Appel.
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

          <div className="flex flex-wrap justify-end gap-2 border-t border-border bg-muted/15 px-6 py-4 dark:bg-muted/10">
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="outline" disabled={savingOrderId === scheduleModalOrder?.id}>
                Annuler
              </Button>
            </DialogPrimitive.Close>
            <Button
              type="button"
              className="bg-violet-700 text-white hover:bg-violet-800 dark:bg-violet-700 dark:hover:bg-violet-600"
              disabled={savingOrderId === scheduleModalOrder?.id || !scheduleModalOrder}
              onClick={() => void submitScheduleCallback()}
            >
              {savingOrderId === scheduleModalOrder?.id ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Enregistrement…
                </>
              ) : (
                <>
                  <CalendarClock className="size-4" aria-hidden />
                  Enregistrer le rappel
                </>
              )}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>

    <DialogPrimitive.Root
      open={disqualifyModalOrder !== null}
      onOpenChange={(open) => {
        if (!open) {
          setDisqualifyModalOrder(null)
          setDisqualifyModalError(null)
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-50 bg-black/50',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          )}
        />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 grid max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-0 overflow-y-auto rounded-2xl border border-border bg-card p-0 shadow-xl outline-none ring-1 ring-black/[0.04] dark:ring-white/10',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-150',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-150',
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border bg-muted/25 px-6 pb-4 pt-5 dark:bg-muted/15">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-rose-600/12 text-rose-700 shadow-inner dark:bg-rose-500/15 dark:text-rose-300"
                aria-hidden
              >
                <AlertTriangle className="size-5" />
              </div>
              <div className="min-w-0 space-y-1.5 pt-0.5">
                <DialogPrimitive.Title className="text-lg font-semibold leading-snug tracking-tight text-foreground">
                  Motif d’annulation
                </DialogPrimitive.Title>
                {disqualifyModalOrder ? (
                  <p className="text-xs text-muted-foreground">
                    Commande{' '}
                    <span className="rounded-md bg-background/90 px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground ring-1 ring-black/[0.06] dark:bg-background dark:ring-white/10">
                      {disqualifyModalOrder.name}
                    </span>
                  </p>
                ) : null}
              </div>
            </div>
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="ghost" size="icon-sm" className="-mr-1 shrink-0" aria-label="Fermer">
                <X className="size-4" aria-hidden />
              </Button>
            </DialogPrimitive.Close>
          </div>

          <div className="space-y-3 px-6 pb-2 pt-5">
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium text-foreground">Choisissez un motif</legend>
              <div className="grid gap-2">
                {enabledDisqualReasonOptions.map((opt) => (
                  <label
                    key={opt.slug}
                    className={cn(
                      'flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/80 px-2.5 py-2.5 text-sm transition-colors',
                      disqualifyReasonSlug === opt.slug
                        ? 'border-rose-300/90 bg-rose-50/90 dark:border-rose-900/45 dark:bg-rose-950/35'
                        : 'hover:bg-muted/40',
                    )}
                  >
                    <input
                      type="radio"
                      name={disqualifyFormId}
                      className="mt-0.5 size-4 shrink-0 border-input accent-rose-700"
                      checked={disqualifyReasonSlug === opt.slug}
                      onChange={() => setDisqualifyReasonSlug(opt.slug)}
                    />
                    <span className="min-w-0 leading-snug">{opt.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {disqualifyModalError ? (
              <div
                className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {disqualifyModalError}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-border bg-muted/15 px-6 py-4 dark:bg-muted/10">
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="outline" disabled={savingOrderId === disqualifyModalOrder?.id}>
                Annuler
              </Button>
            </DialogPrimitive.Close>
            <Button
              type="button"
              className="bg-rose-700 text-white hover:bg-rose-800 dark:bg-rose-700 dark:hover:bg-rose-600"
              disabled={savingOrderId === disqualifyModalOrder?.id || !disqualifyModalOrder}
              onClick={() => void submitDisqualify()}
            >
              {savingOrderId === disqualifyModalOrder?.id ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Enregistrement…
                </>
              ) : (
                <>
                  <AlertTriangle className="size-4" aria-hidden />
                  Enregistrer
                </>
              )}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>

    <CodOrderDetailsDialog
      open={orderDetailsModalOrder !== null}
      onOpenChange={(open) => {
        if (!open) setOrderDetailsModalOrder(null)
      }}
      order={orderDetailsModalOrder}
      conf={
        orderDetailsModalOrder
          ? confirmationsByOrderId[String(orderDetailsModalOrder.id)]
          : undefined
      }
      fulfillmentSettings={fulfillmentSettings}
      blacklistBusy={blacklistBusy}
      onToggleBlacklist={toggleCustomerBlacklist}
    />
    </>
  )
}
