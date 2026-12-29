import { apiFetch } from '@/lib/api'
import { appNavigate } from '@/lib/app-navigate'
import { getApiFetchBase } from '@/lib/api-base'
import type { OrderStatusApi } from '@/lib/orders-api'
import { pdfResponseError } from '@/lib/pdf-response'
import {
  skippedFromHeader,
  type ExpectedStatusMap,
  type SkippedOrder,
} from '@/lib/skipped-orders'
import { getAppLocale, translate, type MessageKey } from '@/lib/i18n'
import {
  NO_SHIPMENT_LABEL_FRAGMENT,
  NO_SHIPMENT_LABEL_MESSAGE,
  NO_SHIPMENT_LABEL_PARCEL_FRAGMENT,
} from '@/lib/shipping-error-patterns'
import { printPickingPayload } from '@/print/run-print'
import type { PrintLabelsPayload, PrintPickingPayload } from '@afterlead/shared'
import { toast } from '@afterlead/ui'

const tr = (key: MessageKey, vars?: Record<string, string | number>) => translate(getAppLocale(), key, vars)

/** Erreur backend « pas d’étiquette » (message FR côté API). */
export function isNoShipmentLabelError(raw: string): boolean {
  return (
    raw.includes(NO_SHIPMENT_LABEL_FRAGMENT) ||
    raw.includes(NO_SHIPMENT_LABEL_MESSAGE) ||
    raw.includes(NO_SHIPMENT_LABEL_PARCEL_FRAGMENT)
  )
}

export function isNoShipmentLabelParcelError(raw: string): boolean {
  return raw.includes(NO_SHIPMENT_LABEL_PARCEL_FRAGMENT) || /Could not create the shipping label/i.test(raw)
}

export type LabelFormat = 'A6_THERMAL' | 'A4_1' | 'A4_4' | 'ZPL'
export type PrintMode = 'BROWSER' | 'PDF'

export type ShippingSettings = {
  dailyCutoffTime: string
  labelFormat: LabelFormat
  /** BROWSER = iframe ; PDF = téléchargement serveur Playwright. */
  printMode?: PrintMode
  defaultCarrierAccountId: string | null
  showHtVat: boolean
  /** MF dans le bloc Expéditeur de l'étiquette (défaut false). */
  showTaxIdOnLabel?: boolean
  packageOpenDefault: boolean
  labelDecimals: number
  costDiscrepancyThresholdTnd?: number
  lotsEnabled?: boolean
  /** false = pas de limite de colis par lot. */
  lotsCapacityLimited?: boolean
  lotsDefaultCapacity?: number
  lotsGroupByGovernorate?: boolean
  lotsAutoPrintOnClose?: boolean
  lotsVerifyRequiredOnPickup?: boolean
  /** Agents : autoriser Mettre en lot sans scan (défaut false). */
  lotsAllowManualAttachForAgents?: boolean
  /** « Colis prêts » : « Scan obligatoire avant envoi » depuis « À étiqueter » (défaut true). */
  verifyLabelsByScan?: boolean
  /** « Livrer plus tard »: held orders go to preparation this many days before the delivery day (0–7, default 1). */
  scheduledPrepLeadDays?: number
  courierNoteChips?: string[]
}

export type CarrierCapabilities = {
  labels: { provided: boolean; printedByCarrier: boolean }
  statusUpdates: 'webhook' | 'polling' | 'none'
  pickupRequest: boolean
  cashReport: 'api' | 'file' | 'none'
  batchCreate?: boolean
  labelHtml?: boolean
  changeAddress?: boolean
  changePhone?: boolean
  changePrice?: boolean
  relanceWithFee?: boolean
  reroute?: boolean
  exchange?: boolean
}

export type CarrierAccount = {
  id: string
  carrierKey: string
  displayName: string
  name: string
  isDefault: boolean
  active: boolean
  warehouseId: string | null
  warehouseName: string | null
  capabilities: CarrierCapabilities
  hasCredentials: boolean
  createdAt: string
  /** « Étiquette transporteur requise ». */
  labelRequired?: boolean
  /** « Délégation obligatoire » (default true). */
  requireDelegation?: boolean
  /** Sandbox carrier (« Mode test »). */
  testMode?: boolean
  /** Gouvernorats this livreur delivers; null = no list known (assumed everywhere). */
  coveredGovernorates?: string[] | null
  /** API key health: ok | refused | untested. */
  credentialsStatus?: 'ok' | 'refused' | 'untested'
  credentialsCheckedAt?: string | null
  credentialsLastError?: string | null
  /** Intigo only: saved Production/Staging. */
  intigoEnvironment?: 'production' | 'staging' | null
}

export type CarrierAssignmentRule = {
  id: string
  priority: number
  active: boolean
  governorate: string | null
  delegation: string | null
  warehouseId: string | null
  warehouseName: string | null
  boutiqueId: string | null
  boutiqueName: string | null
  carrierAccountId: string | null
  carrierAccountName: string | null
  carrierKey: string | null
  targetNone: boolean
  createdAt: string
  updatedAt: string
}

export type CarrierAssignmentRuleInput = {
  priority?: number
  active?: boolean
  governorate?: string | null
  delegation?: string | null
  warehouseId?: string | null
  boutiqueId?: string | null
  carrierAccountId?: string | null
  targetNone?: boolean
}

export function fetchAssignmentRules(token: string) {
  return apiFetch<{ items: CarrierAssignmentRule[] }>('/shipping/assignment-rules', { token })
}

export function createAssignmentRule(token: string, body: CarrierAssignmentRuleInput) {
  return apiFetch<CarrierAssignmentRule>('/shipping/assignment-rules', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function updateAssignmentRule(token: string, id: string, body: CarrierAssignmentRuleInput) {
  return apiFetch<CarrierAssignmentRule>(`/shipping/assignment-rules/${id}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function deleteAssignmentRule(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/shipping/assignment-rules/${id}`, {
    token,
    method: 'DELETE',
  })
}

export function reorderAssignmentRules(token: string, ids: string[]) {
  return apiFetch<{ items: CarrierAssignmentRule[] }>('/shipping/assignment-rules/reorder', {
    token,
    method: 'PUT',
    body: JSON.stringify({ ids }),
  })
}

export type SyncResult = {
  ok: Array<{
    orderId: string
    trackingNumber: string
    carrier: string
    pickupDate: string
    printedByCarrier: boolean
    externalNumber?: string | null
  }>
  failed: Array<{ orderId: string; reason: string; externalNumber?: string | null }>
  total: number
  done: number
  /** Sent with `expectedStatus`: orders whose status changed meanwhile (not processed). */
  skipped?: SkippedOrder[]
}

export type PrepareResult = SyncResult & {
  targetStatus: 'PACKING'
}

/** Async prepare job (POST /shipping/prepare returns immediately). */
export type PrepareJobStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'CANCELLED'

export type PrepareJobEnqueueResult = {
  jobId: string | null
  total: number
  status: PrepareJobStatus
  skipped?: SkippedOrder[]
}

export type PrepareJobSnapshot = {
  id: string
  status: PrepareJobStatus
  source: string
  total: number
  done: number
  okCount: number
  failCount: number
  skipCount: number
  lastError: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  carrierAccountId: string | null
  warehouseId: string | null
  failures: Array<{
    orderId: string
    reason: string
    externalNumber?: string | null
    attempts?: number
  }>
  succeededOrderIds: string[]
  succeeded: Array<{
    orderId: string
    trackingNumber?: string | null
    externalNumber?: string | null
  }>
}

export type ShippingManifestListItem = {
  id: string
  code: string
  status: string
  locked: boolean
  validatedAt: string | null
  createdAt: string
  courierLabel?: string | null
  warehouse: { id: string; name: string } | null
  carrierAccount: { id: string; name: string; carrierKey: string } | null
  _count: { items: number }
}

export function fetchShippingSettings(token: string) {
  return apiFetch<ShippingSettings>('/shipping/settings', { token })
}

export function patchShippingSettings(token: string, body: Partial<ShippingSettings>) {
  return apiFetch<ShippingSettings>('/shipping/settings', {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function fetchCarrierAccounts(token: string) {
  return apiFetch<{ items: CarrierAccount[] }>('/shipping/accounts', { token })
}

/** Carrier the order will go to and whether it needs a délégation (nothing is persisted). */
export function fetchOrderCarrierPreview(token: string, orderId: string) {
  return apiFetch<{ carrierId: string | null; carrierName: string | null; carrierKey?: string | null; requireDelegation: boolean }>(
    `/shipping/orders/${encodeURIComponent(orderId)}/carrier-preview`,
    { token },
  )
}

export function fetchCarrierAdapters(token: string) {
  return apiFetch<{
    adapters: Array<{ key: string; displayName: string; capabilities: CarrierCapabilities }>
  }>('/shipping/adapters', { token })
}

export function createCarrierAccount(
  token: string,
  body: {
    carrierKey: string
    name: string
    warehouseId?: string | null
    isDefault?: boolean
    credentials?: Record<string, unknown>
  },
) {
  return apiFetch<CarrierAccount>('/shipping/accounts', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function patchCarrierAccount(
  token: string,
  id: string,
  body: Partial<{
    name: string
    warehouseId: string | null
    isDefault: boolean
    active: boolean
    credentials: Record<string, unknown>
    labelRequired: boolean
    requireDelegation: boolean
  }>,
) {
  return apiFetch<CarrierAccount>(`/shipping/accounts/${id}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

/** « Tester la connexion » — persists credentialsStatus on the account. */
export function testCarrierConnection(token: string, id: string) {
  return apiFetch<{
    ok: boolean
    credentialsStatus: 'ok' | 'refused' | 'untested'
    skipped?: boolean
  }>(`/shipping/accounts/${encodeURIComponent(id)}/test-connection`, {
    token,
    method: 'POST',
  })
}

export function ensureInternalCarrier(token: string) {
  return apiFetch<{ id: string; carrierKey: string; name: string }>('/shipping/ensure-internal', {
    token,
    method: 'POST',
    body: '{}',
  })
}

export function activateCarrierAccount(token: string, id: string) {
  return apiFetch<CarrierAccount>(`/shipping/accounts/${encodeURIComponent(id)}/activate`, {
    token,
    method: 'POST',
    body: '{}',
  })
}

export type DeactivatePreview = {
  needsReplacement: boolean
  isDefault: boolean
  ruleCount: number
  boutiqueCount: number
  pendingOrderCount: number
  replacements: Array<{ id: string; name: string; carrierKey: string }>
}

export function fetchDeactivatePreview(token: string, id: string) {
  return apiFetch<DeactivatePreview>(`/shipping/accounts/${encodeURIComponent(id)}/deactivate-preview`, { token })
}

export function deactivateCarrierAccount(
  token: string,
  id: string,
  body: { replacementAccountId?: string | null } = {},
) {
  return apiFetch<{ ok: true; reassigned: number; blocked: number }>(
    `/shipping/accounts/${encodeURIComponent(id)}/deactivate`,
    { token, method: 'POST', body: JSON.stringify(body) },
  )
}

export function patchManifest(
  token: string,
  id: string,
  body: { courierLabel?: string | null; note?: string | null },
) {
  return apiFetch(`/shipping/manifests/${id}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function syncShipments(
  token: string,
  orderIds: string[],
  carrierAccountId?: string,
) {
  return apiFetch<SyncResult>('/shipping/sync', {
    token,
    method: 'POST',
    body: JSON.stringify({ orderIds, carrierAccountId }),
  })
}

export type PreparePrerequisiteBlocker = {
  code: 'company' | 'warehouse' | 'carrier' | 'sender'
  message: string
  messageCode?: string
  messageParams?: Record<string, string | number>
  missingFields?: string[]
  href?: string
}

export type PreparePrerequisitesResult = {
  ok: boolean
  blockers: PreparePrerequisiteBlocker[]
}

/** Prérequis globaux avant un lot « Envoyer en préparation ». */
export function fetchPreparePrerequisites(
  token: string,
  opts?: { warehouseId?: string | null; carrierAccountId?: string | null },
) {
  const q = new URLSearchParams()
  if (opts?.warehouseId) q.set('warehouseId', opts.warehouseId)
  if (opts?.carrierAccountId) q.set('carrierAccountId', opts.carrierAccountId)
  const qs = q.toString()
  return apiFetch<PreparePrerequisitesResult>(
    `/shipping/prepare/prerequisites${qs ? `?${qs}` : ''}`,
    { token },
  )
}

/**
 * Confirmées → enqueue background prepare/transmission job (returns immediately).
 * Poll {@link fetchPrepareJob} until COMPLETED / CANCELLED.
 */
export function prepareShipments(
  token: string,
  orderIds: string[],
  carrierAccountId?: string,
  warehouseId?: string | null,
  expectedStatus?: ExpectedStatusMap,
) {
  return apiFetch<PrepareJobEnqueueResult>('/shipping/prepare', {
    token,
    method: 'POST',
    body: JSON.stringify({
      orderIds,
      carrierAccountId,
      ...(warehouseId ? { warehouseId } : {}),
      expectedStatus,
    }),
    timeoutMs: 60_000,
  })
}

export function fetchPrepareJob(token: string, jobId: string) {
  return apiFetch<PrepareJobSnapshot>(`/shipping/prepare/jobs/${jobId}`, { token })
}

export function cancelPrepareJob(token: string, jobId: string) {
  return apiFetch<PrepareJobSnapshot>(`/shipping/prepare/jobs/${jobId}/cancel`, {
    token,
    method: 'POST',
    body: '{}',
  })
}

export function retryPrepareJobFailed(token: string, jobId: string) {
  return apiFetch<PrepareJobSnapshot>(`/shipping/prepare/jobs/${jobId}/retry-failed`, {
    token,
    method: 'POST',
    body: '{}',
  })
}

/** @deprecated Client chunking removed — server job queue handles any size. */
export const PREPARE_REQUEST_TIMEOUT_MS = 60_000
export const PREPARE_MAX_CHUNK = 5_000

/** @deprecated Kept for tests that still import the helper. */
export function nextPrepareChunkSize(_msPerOrder: number | null): number {
  return PREPARE_MAX_CHUNK
}

export type PrepareStatusRow = {
  orderId: string
  externalNumber: string | null
  status: OrderStatusApi
  lastError: string | null
}

/** Real status of the orders of an interrupted prepare request (read-only). */
export function fetchPrepareStatus(token: string, orderIds: string[]) {
  return apiFetch<{ orders: PrepareStatusRow[] }>('/shipping/prepare/status', {
    token,
    method: 'POST',
    body: JSON.stringify({ orderIds }),
  })
}

export function markOrdersPacked(token: string, orderIds: string[], expectedStatus?: ExpectedStatusMap) {
  return apiFetch<SyncResult>('/shipping/mark-packed', {
    token,
    method: 'POST',
    body: JSON.stringify({ orderIds, expectedStatus }),
  })
}

export function cancelShipment(token: string, orderId: string, expectedStatus?: OrderStatusApi) {
  return apiFetch<{ ok: true }>(`/shipping/cancel/${orderId}`, {
    token,
    method: 'POST',
    body: JSON.stringify(expectedStatus ? { expectedStatus } : {}),
  })
}

export async function downloadPreparePdf(
  token: string,
  body: {
    orderIds: string[]
    includePickingList?: boolean
    includeLabels?: boolean
  },
) {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/shipping/prepare/pdf`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await pdfResponseError(res)
  const ct = res.headers.get('content-type') || ''
  if (ct.includes('application/json')) {
    return {
      kind: 'json' as const,
      data: (await res.json()) as { printedByCarrier?: boolean; message?: string },
    }
  }
  return { kind: 'pdf' as const, blob: await res.blob() }
}

export async function downloadLabelsPdf(token: string, orderIds: string[], expectedStatus?: ExpectedStatusMap) {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/shipping/labels/print`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ orderIds, expectedStatus }),
  })
  if (!res.ok) throw await pdfResponseError(res)
  const ct = res.headers.get('content-type') || ''
  if (ct.includes('application/json')) {
    const data = (await res.json()) as { printedByCarrier?: boolean; message?: string; skipped?: SkippedOrder[] }
    return { kind: 'json' as const, data, skipped: data.skipped ?? [] }
  }
  const blob = await res.blob()
  return { kind: 'pdf' as const, blob, zpl: ct.includes('zpl'), skipped: skippedFromHeader(res) }
}

export async function createPickingPrintJob(
  token: string,
  body: { warehouseId?: string; orderIds?: string[]; statuses?: string[]; expectedStatus?: ExpectedStatusMap },
): Promise<PrintPickingPayload & { skipped?: SkippedOrder[] }> {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/shipping/print-jobs/picking`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await pdfResponseError(res)
  return (await res.json()) as PrintPickingPayload & { skipped?: SkippedOrder[] }
}

export async function downloadPickingListPdf(
  token: string,
  body: { warehouseId?: string; orderIds?: string[]; statuses?: string[] },
) {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/shipping/picking-list`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await pdfResponseError(res)
  return res.blob()
}

export type MarkPrintedResult = {
  updated: number
  /** Batch created by this print run (« Colis prêts » only). */
  batch?: { id: string; number: number; orderCount: number; createdAt: string } | null
}

export const SCAN_PARCELS_PATH = '/app/orders/expedition'

/** After a print run in « Colis prêts »: a shortcut to scan the parcels and send them. */
export function announcePrintedBatch(count: number) {
  if (count <= 0) return
  toast.info(tr('scanDispatch.printedToast', { count }), {
    durationMs: 9000,
    action: {
      label: tr('scanDispatch.printedToast.action'),
      onClick: () => appNavigate(SCAN_PARCELS_PATH),
    },
  })
}

export async function retryIntigoCreate(token: string, orderId: string) {
  return apiFetch<{ ok: true }>(`/shipping/orders/${encodeURIComponent(orderId)}/intigo-retry`, {
    token,
    method: 'POST',
  })
}

export async function markLabelsPrinted(token: string, orderIds: string[]): Promise<MarkPrintedResult> {
  const ids = [...new Set(orderIds.filter(Boolean))]
  if (!ids.length) return { updated: 0 }
  const res = await apiFetch<MarkPrintedResult>('/shipping/labels/mark-printed', {
    token,
    method: 'POST',
    body: JSON.stringify({ orderIds: ids }),
  })
  if (res.batch) announcePrintedBatch(res.batch.orderCount)
  return res
}

/** Télécharge un PDF généré côté serveur à partir du même HTML d’impression. */
export async function downloadHtmlPdf(
  token: string,
  body: {
    html: string
    filename?: string
    pageSize?: string
    marginMm?: number
    orderIds?: string[]
  },
): Promise<Blob & { batchCount?: number }> {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/shipping/print-jobs/html-pdf`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await pdfResponseError(res)
  const blob: Blob & { batchCount?: number } = await res.blob()
  const batchCount = Number(res.headers.get('X-Label-Batch-Count'))
  if (Number.isFinite(batchCount) && batchCount > 0) blob.batchCount = batchCount
  return blob
}

/**
 * Labels: the server builds ONE PDF (one label per page, exact paper size, no blank page) and records the print; it
 * opens in a new tab, to print at 100 % (no browser « fit to page »). The tab is opened before the request so that
 * the pop-up blocker lets it through; when the browser blocks it anyway the file is downloaded instead.
 */
export async function printLabelsFromClick(
  token: string,
  orderIds: string[],
  opts?: { printMode?: PrintMode; openPreview?: boolean; expectedStatus?: ExpectedStatusMap },
): Promise<{
  kind: 'labels' | 'carrier_pdf' | 'pdf'
  count?: number
  message?: string
  printed?: boolean
  /** `false`: the browser blocked the tab, the PDF was downloaded instead. */
  opened?: boolean
  skipped: SkippedOrder[]
}> {
  const tab = openPendingPdfTab()
  try {
    const base = getApiFetchBase()
    const res = await fetch(`${base}/shipping/print-jobs/labels-pdf`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderIds, expectedStatus: opts?.expectedStatus }),
    })
    if (!res.ok) throw await pdfResponseError(res)
    if ((res.headers.get('content-type') || '').includes('application/json')) {
      const data = (await res.json()) as { message?: string | string[]; skipped?: SkippedOrder[] }
      tab?.close()
      return {
        kind: 'carrier_pdf',
        message: Array.isArray(data.message) ? data.message.join(' ') : data.message || tr('shippingUi.print.printedByCarrier'),
        skipped: data.skipped ?? [],
      }
    }
    const skipped = skippedFromHeader(res)
    const count = Number(res.headers.get('X-Label-Count')) || orderIds.length - skipped.length
    const batchCount = Number(res.headers.get('X-Label-Batch-Count'))
    const blob = await res.blob()
    const isZpl = (res.headers.get('content-type') || '').includes('zpl')
    if (isZpl) {
      tab?.close()
      downloadPdfBlob(blob, 'etiquettes.zpl')
      if (Number.isFinite(batchCount) && batchCount > 0) announcePrintedBatch(batchCount)
      return {
        kind: 'pdf',
        count,
        printed: true,
        opened: false,
        message: tr('shippingUi.print.zplDownloaded', { count }),
        skipped,
      }
    }
    // ONE message for the caller to show: opened in the tab, or (pop-up blocked) downloaded instead, never both.
    const opened = showPdfInTab(tab, blob, 'etiquettes.pdf')
    if (!opened) toast.info(tr('shippingUi.print.popupBlocked'), { durationMs: 9000 })
    if (Number.isFinite(batchCount) && batchCount > 0) announcePrintedBatch(batchCount)
    return {
      kind: 'pdf',
      count,
      printed: true,
      opened,
      message: opened ? tr('shippingUi.print.pdfOpened', { count }) : tr('shippingUi.print.popupBlocked'),
      skipped,
    }
  } catch (err) {
    tab?.close()
    throw err
  }
}

/** A blank tab opened synchronously from the click, filled with the PDF once the server has built it. */
export function openPendingPdfTab(): Window | null {
  try {
    const tab = window.open('', '_blank')
    if (!tab) return null
    tab.document.title = tr('shippingUi.print.generating')
    tab.document.body.style.cssText = 'margin:0;display:grid;place-items:center;height:100vh;font:16px system-ui,sans-serif;color:#444'
    tab.document.body.textContent = tr('shippingUi.print.generating')
    return tab
  } catch {
    return null
  }
}

/** Never navigate a print tab to an external carrier portal (Intigo partner, etc.). */
function isExternalCarrierPortalUrl(href: string): boolean {
  try {
    const u = new URL(href)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    const host = u.hostname.toLowerCase()
    return host.includes('intigo.net') || host.includes('intigo.tn') || host.includes('shipper.')
  } catch {
    return false
  }
}

/**
 * Shows the PDF in the pending tab, or downloads it when the browser blocked the tab. Returns whether the tab was
 * used; it never toasts, the caller shows ONE message from the result.
 */
export function showPdfInTab(tab: Window | null, blob: Blob, filename: string): boolean {
  if (!tab || tab.closed) {
    downloadPdfBlob(blob, filename)
    return false
  }
  // Guard: if a previous navigation already pointed the tab at a carrier portal, close and download instead.
  try {
    const loc = tab.location?.href
    if (loc && isExternalCarrierPortalUrl(loc)) {
      tab.close()
      downloadPdfBlob(blob, filename)
      return false
    }
  } catch {
    /* cross-origin — ignore */
  }
  const url = URL.createObjectURL(blob)
  tab.location.replace(url)
  window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000)
  return true
}

/** `job`: a picking job already requested (fetched while another print runs). */
export async function printPickingFromClick(
  token: string,
  body: { warehouseId?: string; orderIds?: string[]; statuses?: string[]; expectedStatus?: ExpectedStatusMap },
  opts?: { job?: Promise<PrintPickingPayload & { skipped?: SkippedOrder[] }> },
): Promise<{ skipped: SkippedOrder[] }> {
  const { skipped, ...data } = await (opts?.job ?? createPickingPrintJob(token, body))
  await printPickingPayload(data)
  return { skipped: skipped ?? [] }
}

export type PreparePrintOutcome = {
  pickingError?: string
  labels?: Awaited<ReturnType<typeof printLabelsFromClick>>
  labelsError?: string
}

/**
 * After « Envoyer en préparation »: picking list, then labels — one print job after the
 * other. Never throws; each failure is reported in the outcome.
 */
export async function printAfterPrepare(
  token: string,
  orderIds: string[],
  opts: { picking: boolean; labels: boolean; printMode?: PrintMode },
): Promise<PreparePrintOutcome> {
  const out: PreparePrintOutcome = {}
  if (!orderIds.length) return out
  if (opts.picking) {
    try {
      await printPickingFromClick(token, {
        orderIds,
        statuses: ['PACKING', 'READY_TO_SHIP', 'CONFIRMED'],
      })
    } catch (err) {
      out.pickingError = err instanceof Error ? err.message : tr('shippingUi.print.error')
    }
  }
  if (opts.labels) {
    try {
      out.labels = await printLabelsFromClick(token, orderIds, { printMode: opts.printMode })
    } catch (err) {
      out.labelsError = err instanceof Error ? err.message : tr('shippingUi.print.error')
    }
  }
  return out
}

/** Téléchargement fichier uniquement (jamais window.open pour l’impression). */
export function downloadPdfBlob(blob: Blob, filename = 'document.pdf') {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * Ouvre un PDF carrier dans le viewer navigateur (cas séparé, pas l’impression HTML).
 * Préférer downloadPdfBlob pour les actions « Télécharger ».
 */
export function openPdfInNewTab(blob: Blob, filename = 'document.pdf') {
  downloadPdfBlob(blob, filename)
}

const storeQuery = (boutiqueId?: string | null) => (boutiqueId ? `?boutiqueId=${encodeURIComponent(boutiqueId)}` : '')

export function fetchManifests(token: string, boutiqueId?: string | null) {
  return apiFetch<{ items: ShippingManifestListItem[] }>(`/shipping/manifests${storeQuery(boutiqueId)}`, { token })
}

/** « Prêt à expédier » orders not in any manifest yet. */
export type UnmanifestedOrder = {
  id: string
  externalNumber: string | null
  customerName: string
  shippingCity: string | null
  shippingGov: string | null
  carrier: string | null
  trackingNumber: string | null
  shipmentSyncedAt: string | null
  updatedAt: string
  warehouse: { id: string; name: string } | null
  carrierAccount: { id: string; name: string; carrierKey: string } | null
  boutique?: { id: string; name: string; logo: string | null; color: string | null } | null
}

export function fetchUnmanifestedOrders(token: string, boutiqueId?: string | null) {
  return apiFetch<{ items: UnmanifestedOrder[] }>(`/shipping/manifests/unassigned-orders${storeQuery(boutiqueId)}`, { token })
}

export function createManifest(
  token: string,
  body: {
    warehouseId?: string
    carrierAccountId?: string
    orderIds?: string[]
    note?: string
    courierLabel?: string
    expectedStatus?: ExpectedStatusMap
  },
) {
  return apiFetch<{ id: string; code: string } & Record<string, unknown> & { skipped?: SkippedOrder[] }>('/shipping/manifests', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

/** Empty manifest for the order's carrier account + warehouse; resolves to its id. */
export async function createManifestFor(
  token: string,
  order: Pick<UnmanifestedOrder, 'carrierAccount' | 'warehouse'>,
): Promise<string> {
  const m = await createManifest(token, {
    ...(order.carrierAccount ? { carrierAccountId: order.carrierAccount.id } : {}),
    ...(order.warehouse ? { warehouseId: order.warehouse.id } : {}),
  })
  return m.id
}

export function validateManifest(token: string, id: string) {
  return apiFetch<{
    validated: boolean
    results: Array<{ orderId: string; ok: boolean; error?: string }>
  }>(`/shipping/manifests/${id}/validate`, {
    token,
    method: 'POST',
    body: '{}',
  })
}

export async function downloadManifestPdf(token: string, id: string) {
  const base = getApiFetchBase()
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  const res = await fetch(`${base}/shipping/manifests/${id}/pdf`, { headers })
  if (!res.ok) throw await pdfResponseError(res)
  return res.blob()
}

/**
 * The manifests of a send (one per carrier) as ONE PDF in a tab. `tab`: a tab opened from the click that started the
 * send (the browser lets it through); without one the PDF is downloaded instead.
 */
export async function openManifestsPdf(
  token: string,
  ids: string[],
  tab: Window | null,
  opts?: { downloadedMessage?: string },
) {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/shipping/manifests-pdf?ids=${encodeURIComponent(ids.join(','))}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw await pdfResponseError(res)
  if (!showPdfInTab(tab, await res.blob(), 'manifeste.pdf')) {
    toast.success(opts?.downloadedMessage ?? tr('shippingUi.print.popupBlocked'), { durationMs: 9000 })
  }
}

export type ManifestPrintData = {
  type: 'manifest'
  code: string
  hasCarrier?: boolean
  carrierName: string
  warehouseName: string | null
  pickupDate: string | null
  manifestQrUrl: string
  rows: Array<{
    ref: string
    tracking: string
    client: string
    phone: string
    governorate: string
    city?: string
    address?: string
    cod: string
    qrUrl?: string | null
    brand?: string
    /** Physical parcels of the order (manifest only). */
    parcels?: number
  }>
  totalParcels: number
  totalCod: string
  generatedAt: string
  documentLocale?: 'fr' | 'en' | 'ar'
  /** Present on a manifest (MAN-…, created by a send from « À étiqueter »). */
  sheet?: { storeName: string; preparedBy: string; totalPieces: number }
}

export function fetchManifestPrintData(token: string, id: string) {
  return apiFetch<ManifestPrintData>(`/shipping/manifests/${id}/print-data`, { token })
}

export function fetchReadyFilter(token: string, chip: 'unsynced' | 'synced' | 'printed') {
  return apiFetch<{ orderIds: string[] }>(`/shipping/ready-filter?chip=${chip}`, { token })
}

/** @deprecated utiliser downloadPdfBlob */
export function openPdfBlob(blob: Blob, filename = 'document.pdf') {
  downloadPdfBlob(blob, filename)
}

/** @deprecated */
export const printPdfBlob = downloadPdfBlob

export type ScanVerification =
  | 'ok'
  | 'lot'
  | 'revoked'
  | 'cancelled'
  | 'already_ready'
  | 'wrong_status'
  | 'not_found'
  | 'other_workspace'
  | 'label_stale'

export type ScanVerifyResult = {
  verification: ScanVerification
  message: string
  raw: string
  orderId?: string
  lotId?: string
  lotRef?: string
  orderCount?: number
  orderIds?: string[]
  removeRefs?: string[]
  removeTotal?: number
  externalNumber?: string | null
  customerName?: string | null
  phone?: string | null
  governorate?: string | null
  productsSummary?: string
  total?: number
  currency?: string
  status?: string
  statusLabel?: string
}

export type ScanBatchAction = 'mark_ready' | 'reprint' | 'add_to_manifest' | 'receive_return'

export type ScanBatchResult = {
  action: ScanBatchAction
  ok: Array<{ orderId: string; externalNumber?: string | null }>
  failed: Array<{ orderId: string; reason: string; externalNumber?: string | null }>
  total: number
  ignored: number
  /** Données HTML same-page (action reprint). */
  printLabels?: PrintLabelsPayload | null
  /** PDF carrier — télécharger / viewer. */
  pdfBase64?: string | null
  /** Intigo reprint: print the signed bordereau through labels-pdf. */
  printCarrierBordereau?: string[] | null
  manifestId?: string | null
}

export function verifyScan(
  token: string,
  body: { raw: string; context?: 'pack' | 'manifest' | 'returns' },
) {
  if (body.context === 'returns') {
    return apiFetch<ScanVerifyResult>('/shipping/scan/returns/verify', {
      token,
      method: 'POST',
      body: JSON.stringify({ raw: body.raw }),
    })
  }
  return apiFetch<ScanVerifyResult>('/shipping/scan/verify', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function scanBatch(
  token: string,
  body: {
    action: ScanBatchAction
    orderIds: string[]
    manifestId?: string | null
    createManifest?: boolean
    returnMode?: 'RETURN_IN' | 'DAMAGED'
  },
) {
  if (body.action === 'receive_return') {
    return apiFetch<ScanBatchResult>('/shipping/scan/returns/receive', {
      token,
      method: 'POST',
      body: JSON.stringify({ orderIds: body.orderIds, returnMode: body.returnMode }),
    })
  }
  return apiFetch<ScanBatchResult>('/shipping/scan/batch', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}
export type ChangeCarrierSkipReason = 'not_found' | 'stage' | 'sent' | 'in_send' | 'cancel_failed' | 'not_covered'

export type ChangeCarrierResult = {
  changed: string[]
  /** Orders whose printed label is now out of date (« Étiquette à réimprimer »). */
  reprint: string[]
  skipped: Array<{ orderId: string; reason: ChangeCarrierSkipReason }>
}

/** Orders still on « Mes propres livreurs » after Intigo was connected. Owner / admin. */
export function fetchOwnCouriersBeforeIntigo(token: string) {
  return apiFetch<{ count: number; orderIds: string[]; intigoAccountId: string | null }>(
    '/shipping/orders/own-couriers-before-intigo',
    { token },
  )
}

export function passOwnCouriersToIntigo(token: string) {
  return apiFetch<{ count: number; changed: string[] }>('/shipping/orders/pass-to-intigo', {
    token,
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function changeOrdersCarrier(token: string, orderIds: string[], carrierAccountId: string) {
  return apiFetch<ChangeCarrierResult>('/shipping/orders/carrier', {
    token,
    method: 'POST',
    body: JSON.stringify({ orderIds, carrierAccountId }),
  })
}
