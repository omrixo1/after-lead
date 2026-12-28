import {
  labelOrderBase,
  normalizeScanInput,
  parseShortLabelCode,
  shortScanRaw,
  swapAzertyLetters,
  type ParsedLabelCode,
} from '@afterlead/shared'
import { bagKindLabel } from '@/pages/wms/handouts/handout-utils'
import type { MessageKey } from '@/lib/i18n'
import type { ScanBag, ScanIndexEntry, ScanIssue, ScanItem, ScanResult, ScanState } from '@/lib/scan-dispatch-api'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

export type ScanTone = 'ok' | 'warn' | 'err'
/** 1 Scanner → 2 Envoyer (the carrier is chosen before printing, not here). */
export type ScanStep = 1 | 2

/** How long the line of a fresh scan stays highlighted. */
export const BIG_FORMAT_MS = 2000

/** « 1057 » from « #1057 » (the UI adds the # itself). */
export function cleanRef(ref: string): string {
  return ref.trim().replace(/^#+/, '')
}

/** « Pack ×2 », « 2 × Unité »… joined with « + ». */
export function bagsFormat(t: T, bags: ScanBag[]): string {
  return bags
    .map((b) => {
      const kind = bagKindLabel(t, b.packQty) ?? b.name
      return b.qty > 1 ? `${b.qty} × ${kind}` : kind
    })
    .join(' + ')
}

/** The one plain sentence for a line that cannot go (or should be checked) — every one says what to do. */
export function issueText(t: T, issue: ScanIssue, carrierName: string): string {
  return t(`scanDispatch.issue.${issue.code}` as MessageKey, {
    carrier: issue.carrier ?? carrierName,
    stage: issue.stage ?? '—',
    delegation: issue.delegation ?? '—',
    governorate: issue.governorate ?? '—',
    actual: issue.actualGovernorate ?? '—',
    product: issue.product ?? '—',
  })
}

/** Lines the packer can fix in place (phone, address, zone, délégation); the others are removed or fixed on the order. */
export function isFixable(issue: ScanIssue | null): boolean {
  return (
    issue?.code === 'phone' ||
    issue?.code === 'address' ||
    issue?.code === 'zone' ||
    issue?.code === 'delegation' ||
    issue?.code === 'delegation_mismatch'
  )
}

/**
 * The big message after a scan: what the packer must see (and hear) even without reading the list. It is the ONLY place
 * an error is shown (the list never repeats it). `raw` = the scanned value, for a small grey line under the message.
 */
export type ScanBanner = {
  tone: ScanTone
  title: string
  detail: string
  raw?: string
  /** Where to fix it (e.g. the Shipper products table). */
  link?: { to: string; label: string }
  /** Print / reprint the Intigo bordereau for this order. */
  printIntigo?: { orderId: string; reprint: boolean }
  /** Show where the NID sits on the Intigo bordereau. */
  nidHint?: boolean
}

/** Same scanned code within this window counts once and groups in « Derniers scans ». */
export const SCAN_REPEAT_MS = 10_000

export type RecentScanGroup = {
  tone: ScanTone
  ref: string
  carrier: string
  at: number
  id: string
  key: string
  count: number
}

/** « #1014 ×5 » when the same code was scanned again inside the window. */
export function recentScanLabel(entry: { ref: string; count?: number }): string {
  const n = entry.count ?? 1
  return n > 1 ? `${entry.ref} ×${n}` : entry.ref
}

/**
 * Repeats of the same code inside `SCAN_REPEAT_MS` stay on the first line (count goes up) and do not
 * add another error / duplicate to the session counters.
 */
export function pushRecentScan<T extends RecentScanGroup>(
  recent: readonly T[],
  entry: T,
  ring: number,
  windowMs = SCAN_REPEAT_MS,
): { recent: T[]; counted: boolean } {
  const head = recent[0]
  if (head && head.key === entry.key && entry.at - head.at <= windowMs) {
    const merged = { ...head, count: (head.count ?? 1) + 1, at: entry.at, tone: entry.tone, carrier: entry.carrier }
    return { recent: [merged, ...recent.slice(1)], counted: false }
  }
  return { recent: [entry, ...recent].slice(0, ring), counted: true }
}

/** Settings → Livraison → Shipper → the table of products created on Shipper. */
export const SHIPPER_PRODUCTS_PATH = '/app/settings/livraison/shipper#shipper-products'

/** A product of the order is not created / linked on Shipper: the fix is in the Shipper products table. */
export function isShipperProductIssue(issue: ScanIssue | null | undefined): boolean {
  return issue?.code === 'shipper_product' || issue?.code === 'shipper_sku'
}

/** What the packer sees for a scan: tone (sound + flash) and the one banner. */
export function scanFeedback(t: T, res: ScanResult): { tone: ScanTone; banner: ScanBanner } {
  switch (res.result) {
    case 'ok': {
      const format = bagsFormat(t, res.item.bags).toUpperCase()
      const detail = [`#${cleanRef(res.item.ref)}`, res.item.customerName, res.item.governorate ?? '']
        .filter(Boolean)
        .join(' · ')
      if (res.item.issue?.severity === 'error') {
        // Added to the list, but red: it will not be sent until it is fixed or removed.
        const text = issueText(t, res.item.issue, res.item.carrier?.name ?? '')
        const link = isShipperProductIssue(res.item.issue)
          ? { to: SHIPPER_PRODUCTS_PATH, label: t('scanDispatch.issue.shipperLink') }
          : undefined
        return { tone: 'err', banner: { tone: 'err', title: text, detail, ...(link ? { link } : {}) } }
      }
      return { tone: 'ok', banner: { tone: 'ok', title: format, detail } }
    }
    case 'duplicate': {
      const text = t('scanDispatch.dup.ref', { ref: cleanRef(res.ref) })
      return { tone: 'warn', banner: { tone: 'warn', title: t('scanDispatch.banner.dup'), detail: text } }
    }
    case 'rejected': {
      const text = t(`scanDispatch.reject.${res.reason}` as MessageKey, {
        ref: cleanRef(res.ref),
        stage: res.stage ?? '—',
        carrier: res.carrierName ?? '—',
        nid: res.nid ?? '—',
      })
      // Another carrier's parcel is not an error: it is just set aside (orange).
      const tone: ScanTone = res.reason === 'other_carrier' ? 'warn' : 'err'
      if (res.reason === 'intigo_bordereau') {
        return {
          tone,
          banner: { tone, title: text, detail: '', printIntigo: { orderId: res.orderId, reprint: false } },
        }
      }
      if (res.reason === 'intigo_nid') {
        return {
          tone,
          banner: {
            tone,
            title: text,
            detail: '',
            printIntigo: { orderId: res.orderId, reprint: true },
            nidHint: true,
          },
        }
      }
      return { tone, banner: { tone, title: text, detail: '' } }
    }
    case 'unknown': {
      // Never the raw value as the message: a plain sentence, the value small and grey underneath.
      const title = t(res.reason === 'other_workspace' ? 'scanDispatch.unknown.otherWorkspace' : 'scanDispatch.unknown')
      return { tone: 'err', banner: { tone: 'err', title, detail: '', raw: shortScanRaw(res.barcode) } }
    }
  }
}

/** The state after a scan: a new line goes on top (newest first), the counters follow the server. */
export function applyScanResult(state: ScanState, res: ScanResult): ScanState {
  const counts = { printedCount: res.printedCount, scannedCount: res.scannedCount }
  if (res.result !== 'ok') return { ...state, ...counts }
  const others = state.items.filter((i) => i.orderId !== res.item.orderId)
  return { ...state, ...counts, items: [res.item, ...others] }
}

/**
 * What a scan means (same rules as the server): the text a scanner typed is cleaned (AZERTY digits, prefix/suffix,
 * case), then read as a short label code (`AL1055B`), a legacy `TRACKING~2`, or a plain reference.
 */
export function parseLabelBarcode(raw: string): { code: string; version: number; short: ParsedLabelCode | null } {
  const cleaned = normalizeScanInput(raw)
  const short = parseShortLabelCode(cleaned) ?? parseShortLabelCode(swapAzertyLetters(cleaned))
  if (short) return { code: cleaned.toUpperCase(), version: short.version, short }
  const m = /^(.+)~(\d{1,3})$/.exec(cleaned)
  if (!m) return { code: cleaned, version: 1, short: null }
  return { code: m[1]!, version: Math.max(1, Number(m[2])), short: null }
}

function entryMatchesShort(e: ScanIndexEntry, short: ParsedLabelCode): boolean {
  return short.kind === 'number'
    ? labelOrderBase(e.externalNumber) === short.base
    : e.orderId.toLowerCase().endsWith(short.tail)
}

function stateCounts(state: ScanState) {
  return { printedCount: state.printedCount, scannedCount: state.items.length }
}

/**
 * The answer to a scan, worked out on the screen from the labels the server listed (no round trip): the packer sees
 * and hears it at once. Null = the screen cannot tell (unknown code, order not in the list, a send running): the
 * server answers. The server still confirms every scan afterwards and its answer wins.
 */
export function resolveLocalScan(
  state: ScanState,
  entries: readonly ScanIndexEntry[],
  barcode: string,
  consumed: ReadonlySet<string>,
): ScanResult | null {
  const raw = normalizeScanInput(barcode)
  if (!raw || state.sending) return null
  const parsed = parseLabelBarcode(raw)
  let entry: ScanIndexEntry | undefined
  if (parsed.short) {
    const hits = entries.filter((e) => entryMatchesShort(e, parsed.short!))
    // Two labels share this number: only the server can tell which one.
    if (hits.length > 1) return null
    entry = hits[0]
  } else {
    entry = entries.find(
      (e) =>
        (e.trackingNumber != null && e.trackingNumber === parsed.code) ||
        (e.externalNumber != null && e.externalNumber === raw) ||
        e.orderId === raw,
    )
  }
  if (!entry) {
    // Scanned again after being added: a duplicate, without asking the server.
    const known = state.items.find((i) =>
      parsed.short
        ? i.ref.replace(/^#/, '').toUpperCase() === (parsed.short.kind === 'number' ? parsed.short.base : '')
        : i.trackingNumber === parsed.code || i.ref === raw || i.orderId === raw,
    )
    if (known && known.status !== 'SENT') {
      return { result: 'duplicate', orderId: known.orderId, ref: known.ref, ...stateCounts(state) }
    }
    return null
  }
  const existing = state.items.find((i) => i.orderId === entry.orderId)
  if ((existing && existing.status !== 'SENT') || consumed.has(entry.orderId)) {
    return { result: 'duplicate', orderId: entry.orderId, ref: entry.ref, ...stateCounts(state) }
  }
  const readsLabel = (parsed.short ? true : entry.trackingNumber === parsed.code) && !entry.precreated
  if (readsLabel && parsed.version !== entry.labelVersion) {
    return { result: 'rejected', orderId: entry.orderId, ref: entry.ref, reason: 'label_stale', ...stateCounts(state) }
  }
  const carrier = entry.item.carrier
  if (!carrier) return null
  if (state.filterCarrierAccountId && state.filterCarrierAccountId !== carrier.id) {
    return {
      result: 'rejected',
      orderId: entry.orderId,
      ref: entry.ref,
      reason: 'other_carrier',
      carrierName: carrier.name,
      ...stateCounts(state),
    }
  }
  return {
    result: 'ok',
    item: { ...entry.item, scannedAt: new Date().toISOString() },
    titles: entry.titles,
    printedCount: state.printedCount,
    scannedCount: state.items.length + 1,
  }
}

/** Same outcome (kind and, for a line, the same order and severity) = the server agrees with what the screen showed. */
export function sameScanOutcome(local: ScanResult, server: ScanResult): boolean {
  if (local.result !== server.result) return false
  if (local.result === 'ok' && server.result === 'ok') {
    return local.item.orderId === server.item.orderId && local.item.issue?.severity === server.item.issue?.severity
  }
  if (local.result === 'rejected' && server.result === 'rejected') return local.reason === server.reason
  return true
}

export function removeScanItem(state: ScanState, orderId: string): ScanState {
  const items = state.items.filter((i) => i.orderId !== orderId)
  return { ...state, items, scannedCount: items.length }
}

export function replaceScanItem(state: ScanState, item: ScanItem): ScanState {
  return { ...state, items: state.items.map((i) => (i.orderId === item.orderId ? item : i)) }
}

export type BatchSummary = {
  /** Lines the confirmation will send (ready, orange ones included). */
  ready: number
  /** Lines that will NOT be sent: red, or refused by the carrier. */
  blocked: number
  /** Ready lines whose order changed since the scan (orange). */
  changed: number
  /** COD total of the ready lines. */
  readyCod: number
  sending: number
  sent: number
  failed: number
  /** Orders that reached the carrier in this batch. */
  sentOrderIds: string[]
}

export function summarizeItems(items: ScanItem[]): BatchSummary {
  const out: BatchSummary = {
    ready: 0,
    blocked: 0,
    changed: 0,
    readyCod: 0,
    sending: 0,
    sent: 0,
    failed: 0,
    sentOrderIds: [],
  }
  for (const i of items) {
    if (i.status === 'SENDING') out.sending += 1
    else if (i.status === 'SENT') {
      out.sent += 1
      out.sentOrderIds.push(i.orderId)
    } else if (i.status === 'FAILED') {
      out.failed += 1
      out.blocked += 1
    } else if (i.issue?.severity === 'error') out.blocked += 1
    else {
      out.ready += 1
      out.readyCod += i.cod
      if (i.issue?.severity === 'warn') out.changed += 1
    }
  }
  return out
}

/** « 8/12 envoyés »: orders of the running job that are done (sent or refused), over the job's total. */
export function sendProgress(state: ScanState): { done: number; total: number } | null {
  if (!state.sending || !state.job) return null
  return { done: Math.min(state.job.done, state.job.total), total: state.job.total }
}

export type CarrierGroup = {
  key: string
  carrierId: string | null
  /** Null = no carrier assigned (red lines). */
  name: string | null
  items: ScanItem[]
  count: number
  /** COD of every line of the group. */
  cod: number
  summary: BatchSummary
}

/** One section per carrier (by name; « no carrier » last), each with its count and COD total. */
export function groupByCarrier(items: ScanItem[]): CarrierGroup[] {
  const map = new Map<string, ScanItem[]>()
  for (const i of items) {
    const key = i.carrier?.id ?? ''
    map.set(key, [...(map.get(key) ?? []), i])
  }
  const groups: CarrierGroup[] = [...map.entries()].map(([key, list]) => ({
    key: key || 'none',
    carrierId: key || null,
    name: list[0]?.carrier?.name ?? null,
    items: list,
    count: list.length,
    cod: list.reduce((sum, i) => sum + i.cod, 0),
    summary: summarizeItems(list),
  }))
  return groups.sort((a, b) => {
    if (!a.name) return 1
    if (!b.name) return -1
    return a.name.localeCompare(b.name)
  })
}

/** The carrier's own words, kept as is but trimmed to one line. */
export function oneLine(message: string, max = 160): string {
  const flat = message.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/**
 * Where the modal opens: a send in progress or its result → step 2 (Envoyer); a saved batch → ask to resume (the scan
 * step once accepted); nothing yet → scanning.
 */
export function initialStep(state: ScanState): { step: ScanStep; askResume: boolean } {
  const summary = summarizeItems(state.items)
  if (state.sending || summary.sent > 0) return { step: 2, askResume: false }
  return { step: 1, askResume: state.items.length > 0 }
}

/** The modal shows a finished send (not the confirmation): the batch holds lines that already reached the carrier. */
export function isResultView(state: ScanState): boolean {
  return !state.sending && state.items.some((i) => i.status === 'SENT')
}

/** Result headline: « 10 envoyés ✓ · 2 en erreur ». */
export function resultHeadline(t: T, summary: BatchSummary): string {
  if (summary.sent === 0) return t('scanDispatch.result.none', { failed: summary.blocked })
  const failed = summary.blocked
  const one = summary.sent === 1 ? '.one' : ''
  return failed > 0
    ? t(`scanDispatch.result.both${one}` as never, { ok: summary.sent, failed })
    : t(`scanDispatch.result.ok${one}` as never, { ok: summary.sent })
}

/**
 * A barcode scanner types like a very fast keyboard and ends with Enter. If that Enter lands on a focused button
 * (« Confirmer l'envoi »), it would click it: so Enter / Space on a button are refused for a moment after a burst of
 * quick keystrokes. Humans never type 3 keys under 60 ms apart.
 */
export class ScannerGuard {
  private times: number[] = []
  private blockedUntil = 0

  static readonly GAP_MS = 60
  static readonly BURST_KEYS = 3
  static readonly HOLD_MS = 500

  /** Feed every keydown. Returns true when this key must not activate a button. */
  onKey(key: string, now: number): boolean {
    if (key.length === 1 && key !== ' ') {
      this.times = [...this.times.filter((x) => now - x < 400), now].slice(-12)
      if (this.burstAt(now)) this.blockedUntil = now + ScannerGuard.HOLD_MS
      return false
    }
    if (key === 'Enter' || key === ' ') return this.burstAt(now) || now < this.blockedUntil
    return false
  }

  /** True while a scanner burst is (or was just) typing: a click made now was not made by a person. */
  isBlocked(now: number): boolean {
    return this.burstAt(now) || now < this.blockedUntil
  }

  private burstAt(now: number): boolean {
    const recent = this.times.filter((x) => now - x < 400)
    if (recent.length < ScannerGuard.BURST_KEYS) return false
    let run = 1
    for (let i = recent.length - 1; i > 0; i -= 1) {
      if (recent[i]! - recent[i - 1]! <= ScannerGuard.GAP_MS) {
        run += 1
        if (run >= ScannerGuard.BURST_KEYS && now - recent[recent.length - 1]! <= ScannerGuard.GAP_MS * 2) return true
      } else break
    }
    return false
  }
}

/** Badge on the orders list: « En cours d'envoi par Dali ». */
export function scanLockText(t: T, lock: { by: string | null }): string {
  return lock.by ? t('scanDispatch.lock', { name: lock.by }) : t('scanDispatch.lock.unknown')
}

/** Second confirmation when cancelling an order that sits in someone's open batch. */
export function scanLockCancelText(t: T, _lock: { by: string | null }): string {
  return t('scanDispatch.lock.cancelConfirm')
}

/** True when a key press lands on something a key can activate (button, radio card, link). */
export function isActivatable(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return target.closest('button') !== null || target.closest('a') !== null || target.closest('[role=radio]') !== null
}
