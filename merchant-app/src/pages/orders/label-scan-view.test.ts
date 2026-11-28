import { describe, expect, it } from 'vitest'

import type { ScanItem, ScanResult, ScanState } from '@/lib/scan-dispatch-api'
import {
  applyScanResult,
  bagsFormat,
  cleanRef,
  oneLine,
  pickCarrier,
  removeScanItem,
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

  it('maps a scan result to a tone and a line', () => {
    const ok: ScanResult = { result: 'ok', item: item(), titles: [], printedCount: 3, scannedCount: 1 }
    expect(scanFeedback(t, ok)).toEqual({ tone: 'ok', note: null })

    const dup: ScanResult = { result: 'duplicate', orderId: 'o1', ref: '#1055', printedCount: 3, scannedCount: 1 }
    const d = scanFeedback(t, dup)
    expect(d.tone).toBe('warn')
    expect(d.note?.tone).toBe('warn')

    const rej: ScanResult = {
      result: 'rejected',
      orderId: 'o2',
      ref: '#1056',
      reason: 'not_printed',
      printedCount: 3,
      scannedCount: 1,
    }
    const r = scanFeedback(t, rej)
    expect(r.tone).toBe('err')
    expect(r.note?.text).toContain('scanDispatch.reject.not_printed')

    const unk: ScanResult = { result: 'unknown', barcode: 'XYZ', printedCount: 3, scannedCount: 1 }
    expect(scanFeedback(t, unk).note?.text).toContain('code=XYZ')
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

  it('summarizes the batch by status', () => {
    const sum = summarizeItems([
      item({ orderId: 'a', status: 'SCANNED' }),
      item({ orderId: 'b', status: 'FAILED' }),
      item({ orderId: 'c', status: 'SENT' }),
      item({ orderId: 'd', status: 'SENDING' }),
    ])
    expect(sum).toMatchObject({ toSend: 1, failed: 1, sent: 1, sending: 1, sentOrderIds: ['c'] })
  })

  it('shows progress only while a job runs, capped at the total', () => {
    expect(sendProgress(state())).toBeNull()
    const job = { id: 'j', status: 'RUNNING', total: 12, done: 8, okCount: 8, failCount: 0 }
    expect(sendProgress(state({ sending: true, job }))).toEqual({ done: 8, total: 12 })
    expect(sendProgress(state({ sending: true, job: { ...job, done: 15 } }))).toEqual({ done: 12, total: 12 })
  })

  it('picks the carrier: choice, then suggestion, then the first', () => {
    const c = (id: string) => ({ id, name: id, carrierKey: id, isDefault: false, labelRequired: false, testMode: false })
    const list = [c('a'), c('b'), c('c')]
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
