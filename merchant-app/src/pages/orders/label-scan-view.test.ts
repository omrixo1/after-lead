import { describe, expect, it } from 'vitest'

import type { ScanItem, ScanResult, ScanState } from '@/lib/scan-dispatch-api'
import {
  applyScanResult,
  bagsFormat,
  cleanRef,
  initialStep,
  isFixable,
  isResultView,
  oneLine,
  pickCarrier,
  removeScanItem,
  resultHeadline,
  ScannerGuard,
  scanFeedback,
  sendProgress,
  summarizeItems,
} from '@/pages/orders/label-scan-view'

// Echoes the key and its variables, so the tests do not depend on a language.
const t = ((key: string, vars?: Record<string, string | number>) =>
  vars ? `${key}|${Object.entries(vars).map(([k, v]) => `${k}=${v}`).join(',')}` : key) as never

function item(over: Partial<ScanItem> = {}): ScanItem {
  return {
    orderId: 'o1',
    ref: '#1055',
    customerName: 'Sana',
    customerPhone: '20123456',
    governorate: 'Tunis',
    city: null,
    address: 'Rue 1',
    bags: [{ packQty: 2, qty: 1, name: 'Pack 2' }],
    cod: 74.85,
    currency: 'TND',
    status: 'SCANNED',
    lastError: null,
    trackingNumber: null,
    scannedAt: '2026-11-28T10:00:00Z',
    issue: null,
    ...over,
  }
}

function state(over: Partial<ScanState> = {}): ScanState {
  return {
    batchId: 'b1',
    items: [],
    printedCount: 3,
    scannedCount: 0,
    sending: false,
    job: null,
    bordereaux: [],
    requireScan: true,
    carriers: [],
    carrierAccountId: null,
    ...over,
  }
}

const carrier = (id: string) => ({ id, name: id, carrierKey: id, isDefault: false, labelRequired: false, testMode: false })

describe('label-scan-view', () => {
  it('strips the # of a ref', () => {
    expect(cleanRef('#1055')).toBe('1055')
    expect(cleanRef(' 1055 ')).toBe('1055')
  })

  it('formats the bags: Unité / Pack ×N, several bags joined', () => {
    expect(bagsFormat(t, [{ packQty: 1, qty: 1, name: 'x' }])).toBe('wmsHandout.bag.unit')
    expect(bagsFormat(t, [{ packQty: 3, qty: 1, name: 'x' }])).toBe('wmsHandout.bag.pack|n=3')
    expect(
      bagsFormat(t, [
        { packQty: 2, qty: 2, name: 'x' },
        { packQty: 1, qty: 1, name: 'y' },
      ]),
    ).toBe('2 × wmsHandout.bag.pack|n=2 + wmsHandout.bag.unit')
    expect(bagsFormat(t, [{ packQty: null, qty: 1, name: 'Custom' }])).toBe('Custom')
  })

  it('maps a scan to a tone and a big banner: format on OK, the reason otherwise', () => {
    const ok: ScanResult = { result: 'ok', item: item(), titles: [], printedCount: 3, scannedCount: 1 }
    const o = scanFeedback(t, ok, 'Intigo')
    expect(o.tone).toBe('ok')
    expect(o.note).toBeNull()
    expect(o.banner.title).toBe('WMSHANDOUT.BAG.PACK|N=2')
    expect(o.banner.detail).toContain('#1055')

    const dup: ScanResult = { result: 'duplicate', orderId: 'o1', ref: '#1055', printedCount: 3, scannedCount: 1 }
    const d = scanFeedback(t, dup, 'Intigo')
    expect(d.tone).toBe('warn')
    expect(d.banner.title).toBe('scanDispatch.banner.dup')

    const rej: ScanResult = {
      result: 'rejected',
      orderId: 'o2',
      ref: '#1056',
      reason: 'not_printed',
      printedCount: 3,
      scannedCount: 1,
    }
    const r = scanFeedback(t, rej, 'Intigo')
    expect(r.tone).toBe('err')
    expect(r.banner.title).toContain('scanDispatch.reject.not_printed')

    const unk: ScanResult = { result: 'unknown', barcode: 'XYZ', printedCount: 3, scannedCount: 1 }
    expect(scanFeedback(t, unk, 'Intigo').banner.title).toContain('code=XYZ')
  })

  it('a scan that is added but invalid is red with its sentence, not green', () => {
    const bad = item({ issue: { code: 'zone', severity: 'error' } })
    const res: ScanResult = { result: 'ok', item: bad, titles: [], printedCount: 3, scannedCount: 1 }
    const fb = scanFeedback(t, res, 'Intigo')
    expect(fb.tone).toBe('err')
    expect(fb.banner.title).toContain('scanDispatch.issue.zone')
    expect(fb.banner.title).toContain('carrier=Intigo')
  })

  it('only phone, address and zone are fixed in place', () => {
    expect(isFixable({ code: 'phone', severity: 'error' })).toBe(true)
    expect(isFixable({ code: 'zone', severity: 'error' })).toBe(true)
    expect(isFixable({ code: 'cancelled', severity: 'error' })).toBe(false)
    expect(isFixable({ code: 'cod', severity: 'error' })).toBe(false)
    expect(isFixable(null)).toBe(false)
  })

  it('puts a new line on top, never twice, and follows the server counters', () => {
    const a = item({ orderId: 'a' })
    const b = item({ orderId: 'b' })
    let s = state({ items: [a], scannedCount: 1 })
    s = applyScanResult(s, { result: 'ok', item: b, titles: [], printedCount: 3, scannedCount: 2 })
    expect(s.items.map((i) => i.orderId)).toEqual(['b', 'a'])
    s = applyScanResult(s, { result: 'ok', item: a, titles: [], printedCount: 3, scannedCount: 2 })
    expect(s.items.map((i) => i.orderId)).toEqual(['a', 'b'])
    s = applyScanResult(s, { result: 'duplicate', orderId: 'a', ref: '#1', printedCount: 4, scannedCount: 2 })
    expect(s.items).toHaveLength(2)
    expect(s.printedCount).toBe(4)
  })

  it('removes a line and recounts', () => {
    const s = removeScanItem(state({ items: [item({ orderId: 'a' }), item({ orderId: 'b' })], scannedCount: 2 }), 'a')
    expect(s.items.map((i) => i.orderId)).toEqual(['b'])
    expect(s.scannedCount).toBe(1)
  })

  it('summarizes the batch: what will go, what will not, the COD total of what goes', () => {
    const sum = summarizeItems([
      item({ orderId: 'a', cod: 10 }),
      item({ orderId: 'b', cod: 20, issue: { code: 'changed', severity: 'warn' } }),
      item({ orderId: 'c', cod: 99, issue: { code: 'phone', severity: 'error' } }),
      item({ orderId: 'd', status: 'FAILED', cod: 5 }),
      item({ orderId: 'e', status: 'SENT' }),
      item({ orderId: 'f', status: 'SENDING' }),
    ])
    expect(sum).toMatchObject({ ready: 2, blocked: 2, changed: 1, readyCod: 30, failed: 1, sent: 1, sending: 1 })
    expect(sum.sentOrderIds).toEqual(['e'])
  })

  it('result headline: « 10 envoyés ✓ · 2 en erreur »', () => {
    const base = summarizeItems([item({ status: 'SENT' }), item({ orderId: 'x', status: 'FAILED' })])
    expect(resultHeadline(t, base)).toContain('scanDispatch.result.both|ok=1,failed=1')
    expect(resultHeadline(t, summarizeItems([item({ status: 'SENT' })]))).toContain('scanDispatch.result.ok|ok=1')
    expect(resultHeadline(t, summarizeItems([item({ status: 'FAILED' })]))).toContain('scanDispatch.result.none')
  })

  it('shows progress only while a job runs, capped at the total', () => {
    expect(sendProgress(state())).toBeNull()
    const job = { id: 'j', status: 'RUNNING', total: 12, done: 8, okCount: 8, failCount: 0 }
    expect(sendProgress(state({ sending: true, job }))).toEqual({ done: 8, total: 12 })
    expect(sendProgress(state({ sending: true, job: { ...job, done: 15 } }))).toEqual({ done: 12, total: 12 })
  })

  it('opens on the right step: result / progress, resume question, scanning, carrier', () => {
    const c = [carrier('a')]
    expect(initialStep(state({ carriers: c, sending: true }))).toEqual({ step: 3, askResume: false })
    expect(initialStep(state({ carriers: c, items: [item({ status: 'SENT' })] }))).toEqual({ step: 3, askResume: false })
    expect(initialStep(state({ carriers: c, items: [item(), item({ orderId: 'b' })] }))).toEqual({ step: 2, askResume: true })
    expect(initialStep(state({ carriers: c }))).toEqual({ step: 2, askResume: false })
    expect(initialStep(state())).toEqual({ step: 1, askResume: false })
  })

  it('a finished send is a result view only when nothing is still sending', () => {
    expect(isResultView(state({ items: [item({ status: 'SENT' })] }))).toBe(true)
    expect(isResultView(state({ items: [item({ status: 'SENT' })], sending: true }))).toBe(false)
    expect(isResultView(state({ items: [item()] }))).toBe(false)
  })

  it('picks the carrier: choice, then suggestion, then the first', () => {
    const list = [carrier('a'), carrier('b'), carrier('c')]
    expect(pickCarrier(list, 'c', 'b')?.id).toBe('c')
    expect(pickCarrier(list, 'zzz', 'b')?.id).toBe('b')
    expect(pickCarrier(list, null, null)?.id).toBe('a')
    expect(pickCarrier([], null, null)).toBeNull()
  })

  it('shortens a long carrier error to one line', () => {
    expect(oneLine('a\n  b')).toBe('a b')
    expect(oneLine('x'.repeat(300), 20)).toHaveLength(20)
  })
})

describe('ScannerGuard: a scanner can never press « Confirmer l’envoi »', () => {
  /** A scanner types 8 characters 5 ms apart, then Enter. */
  function scanBurst(guard: ScannerGuard, start: number) {
    let now = start
    for (const ch of 'LV123456') {
      guard.onKey(ch, now)
      now += 5
    }
    return { enterAt: now, enterBlocked: guard.onKey('Enter', now) }
  }

  it('refuses the Enter that ends a scan', () => {
    const g = new ScannerGuard()
    const { enterBlocked, enterAt } = scanBurst(g, 1_000)
    expect(enterBlocked).toBe(true)
    expect(g.isBlocked(enterAt + 50)).toBe(true)
  })

  it('also refuses a space or a late click right after the burst, then releases', () => {
    const g = new ScannerGuard()
    const { enterAt } = scanBurst(g, 1_000)
    expect(g.onKey(' ', enterAt + 100)).toBe(true)
    expect(g.isBlocked(enterAt + 2_000)).toBe(false)
  })

  it('lets a person press Enter (slow keys, or no typing at all)', () => {
    const g = new ScannerGuard()
    expect(g.onKey('Enter', 5_000)).toBe(false)
    g.onKey('a', 6_000)
    g.onKey('b', 6_150)
    g.onKey('c', 6_300)
    expect(g.onKey('Enter', 6_450)).toBe(false)
    expect(g.isBlocked(6_450)).toBe(false)
  })
})
