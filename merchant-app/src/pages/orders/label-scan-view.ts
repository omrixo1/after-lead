import { bagKindLabel } from '@/pages/wms/handouts/handout-utils'
import type { MessageKey } from '@/lib/i18n'
import type { ScanBag, ScanCarrier, ScanItem, ScanResult, ScanState } from '@/lib/scan-dispatch-api'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

export type ScanTone = 'ok' | 'warn' | 'err'

/** How long the big « Pack ×2 » stays on a freshly scanned line, so the packer checks the bag. */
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

export type ScanNote = { tone: Exclude<ScanTone, 'ok'>; text: string }

/** What the packer sees for a scan: tone (sound + flash) and, for refusals / duplicates, the red / orange line. */
export function scanFeedback(t: T, res: ScanResult): { tone: ScanTone; note: ScanNote | null } {
  switch (res.result) {
    case 'ok':
      return { tone: 'ok', note: null }
    case 'duplicate':
      return {
        tone: 'warn',
        note: { tone: 'warn', text: `${t('scanDispatch.dup')} · ${t('scanDispatch.dup.ref', { ref: cleanRef(res.ref) })}` },
      }
    case 'rejected':
      return {
        tone: 'err',
        note: {
          tone: 'err',
          text: t(`scanDispatch.reject.${res.reason}` as MessageKey, {
            ref: cleanRef(res.ref),
            stage: res.stage ?? '—',
          }),
        },
      }
    case 'unknown':
      return { tone: 'err', note: { tone: 'err', text: t('scanDispatch.unknown', { code: res.barcode }) } }
  }
}

/** The state after a scan: a new OK line goes on top (newest first), the counters follow the server. */
export function applyScanResult(state: ScanState, res: ScanResult): ScanState {
  const counts = { printedCount: res.printedCount, scannedCount: res.scannedCount }
  if (res.result !== 'ok') return { ...state, ...counts }
  const others = state.items.filter((i) => i.orderId !== res.item.orderId)
  return { ...state, ...counts, items: [res.item, ...others] }
}

export function removeScanItem(state: ScanState, orderId: string): ScanState {
  const items = state.items.filter((i) => i.orderId !== orderId)
  return { ...state, items, scannedCount: items.length }
}

export function replaceScanItem(state: ScanState, item: ScanItem): ScanState {
  return { ...state, items: state.items.map((i) => (i.orderId === item.orderId ? item : i)) }
}

export type BatchSummary = {
  /** Lines the send button will take (scanned, not sent yet). */
  toSend: number
  sending: number
  sent: number
  failed: number
  /** Orders that reached the carrier in this batch. */
  sentOrderIds: string[]
}

export function summarizeItems(items: ScanItem[]): BatchSummary {
  const sentOrderIds: string[] = []
  const out = { toSend: 0, sending: 0, sent: 0, failed: 0 }
  for (const i of items) {
    if (i.status === 'SCANNED') out.toSend += 1
    else if (i.status === 'SENDING') out.sending += 1
    else if (i.status === 'FAILED') out.failed += 1
    else {
      out.sent += 1
      sentOrderIds.push(i.orderId)
    }
  }
  return { ...out, sentOrderIds }
}

/** « 8/12 envoyés »: orders of the running job that are done (sent or refused), over the job's total. */
export function sendProgress(state: ScanState): { done: number; total: number } | null {
  if (!state.sending || !state.job) return null
  return { done: Math.min(state.job.done, state.job.total), total: state.job.total }
}

/** Carrier to use: the one picked, else the server's suggestion (last used / governorate rule), else the first. */
export function pickCarrier(carriers: ScanCarrier[], picked: string | null, suggested: string | null): ScanCarrier | null {
  return (
    carriers.find((c) => c.id === picked) ??
    carriers.find((c) => c.id === suggested) ??
    carriers[0] ??
    null
  )
}

/** The raw API refusal of a carrier is kept as is; this only trims it for a one-line display. */
export function oneLine(message: string, max = 160): string {
  const flat = message.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}
