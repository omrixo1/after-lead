import { describe, expect, it } from 'vitest'

import type { ScanIndexEntry, ScanItem, ScanResult, ScanState } from '@/lib/scan-dispatch-api'
import {
  applyScanResult,
  bagsFormat,
  cleanRef,
  groupByCarrier,
  initialStep,
  isFixable,
  isResultView,
  isShipperProductIssue,
  oneLine,
  parseLabelBarcode,
  resolveLocalScan,
  sameScanOutcome,
  removeScanItem,
  resultHeadline,
  ScannerGuard,
  pushRecentScan,
  recentScanLabel,
  scanFeedback,
  SHIPPER_PRODUCTS_PATH,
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
    carrier: { id: 'c1', name: 'Intigo', carrierKey: 'intigo' },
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
    filterCarrierAccountId: null,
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

  it('a product not created on Shipper is a red banner naming it, with the link to the Shipper products table', () => {
    const res: ScanResult = {
      result: 'ok',
      item: item({
        carrier: { id: 'c1', name: 'Shipper', carrierKey: 'shipper' },
        issue: { code: 'shipper_product', severity: 'error', product: 'Selling Plans Ski Wax — Special' },
      }),
      titles: [],
      printedCount: 3,
      scannedCount: 1,
    }
    const fb = scanFeedback(t, res)
    expect(fb.tone).toBe('err')
    expect(fb.banner.title).toBe(
      'scanDispatch.issue.shipper_product|carrier=Shipper,stage=—,delegation=—,governorate=—,actual=—,product=Selling Plans Ski Wax — Special',
    )
    expect(fb.banner.link).toEqual({ to: SHIPPER_PRODUCTS_PATH, label: 'scanDispatch.issue.shipperLink' })
    expect(isShipperProductIssue(res.item.issue)).toBe(true)
    expect(isShipperProductIssue({ code: 'phone', severity: 'error' })).toBe(false)
    // Another red reason has no link.
    const phone = scanFeedback(t, { ...res, item: item({ issue: { code: 'phone', severity: 'error' } }) })
    expect(phone.banner.link).toBeUndefined()
  })

  it('maps a scan to a tone and a big banner: format on OK, the reason otherwise', () => {
    const ok: ScanResult = { result: 'ok', item: item(), titles: [], printedCount: 3, scannedCount: 1 }
    const o = scanFeedback(t, ok)
    expect(o.tone).toBe('ok')
    expect(o.banner.title).toBe('WMSHANDOUT.BAG.PACK|N=2')
    expect(o.banner.detail).toContain('#1055')

    const dup: ScanResult = { result: 'duplicate', orderId: 'o1', ref: '#1055', printedCount: 3, scannedCount: 1 }
    const d = scanFeedback(t, dup)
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
    const r = scanFeedback(t, rej)
    expect(r.tone).toBe('err')
    expect(r.banner.title).toContain('scanDispatch.reject.not_printed')

    const missing: ScanResult = {
      result: 'rejected',
      orderId: 'o-intigo',
      ref: '#1014',
      reason: 'intigo_bordereau',
      printedCount: 3,
      scannedCount: 1,
    }
    expect(scanFeedback(t, missing).banner.printIntigo).toEqual({ orderId: 'o-intigo', reprint: false })
    const nid: ScanResult = {
      result: 'rejected',
      orderId: 'o-intigo',
      ref: '#1014',
      reason: 'intigo_nid',
      nid: '12345S7',
      printedCount: 3,
      scannedCount: 1,
    }
    const nidFb = scanFeedback(t, nid)
    expect(nidFb.banner.nidHint).toBe(true)
    expect(nidFb.banner.printIntigo).toEqual({ orderId: 'o-intigo', reprint: true })
    expect(nidFb.banner.title).toContain('nid=12345S7')

    // Unknown: a plain sentence as the message, the scanned value small and grey underneath (never the title).
    const unk: ScanResult = { result: 'unknown', barcode: 'XYZ', printedCount: 3, scannedCount: 1 }
    expect(scanFeedback(t, unk).banner).toEqual({ tone: 'err', title: 'scanDispatch.unknown', detail: '', raw: 'XYZ' })
  })

  it('a QR link is never the message: unknown shows the sentence and a short grey value; another workspace has its own', () => {
    const link = 'https://app.afterlead.io/s/KoKdZaC5BR0jzOl5W2WNkwiHYMDNB4XF?v=1'
    const unk = scanFeedback(t, { result: 'unknown', barcode: link, printedCount: 3, scannedCount: 1 })
    expect(unk.banner.title).toBe('scanDispatch.unknown')
    expect(unk.banner.raw).toBe('…/s/KoKdZaC5…')
    expect(unk.banner.title).not.toContain('http')
    const other = scanFeedback(t, { result: 'unknown', barcode: link, reason: 'other_workspace', printedCount: 3, scannedCount: 1 })
    expect(other.banner.title).toBe('scanDispatch.unknown.otherWorkspace')
  })

  it('a scan that is added but invalid is red with its sentence, not green', () => {
    const bad = item({ issue: { code: 'zone', severity: 'error' } })
    const res: ScanResult = { result: 'ok', item: bad, titles: [], printedCount: 3, scannedCount: 1 }
    const fb = scanFeedback(t, res)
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

  it('result headline: « 10 envoyés ✓ · 2 en erreur », singular for one parcel (« 1 envoyé »)', () => {
    const many = summarizeItems([
      ...Array.from({ length: 2 }, (_, i) => item({ orderId: `s${i}`, status: 'SENT' })),
      item({ orderId: 'x', status: 'FAILED' }),
    ])
    expect(resultHeadline(t, many)).toContain('scanDispatch.result.both|ok=2,failed=1')
    const one = summarizeItems([item({ status: 'SENT' }), item({ orderId: 'x', status: 'FAILED' })])
    expect(resultHeadline(t, one)).toContain('scanDispatch.result.both.one|ok=1,failed=1')
    expect(resultHeadline(t, summarizeItems([item({ status: 'SENT' })]))).toContain('scanDispatch.result.ok.one|ok=1')
    expect(
      resultHeadline(t, summarizeItems([item({ status: 'SENT' }), item({ orderId: 'y', status: 'SENT' })])),
    ).toContain('scanDispatch.result.ok|ok=2')
    expect(resultHeadline(t, summarizeItems([item({ status: 'FAILED' })]))).toContain('scanDispatch.result.none')
  })

  it('shows progress only while a job runs, capped at the total', () => {
    expect(sendProgress(state())).toBeNull()
    const job = { id: 'j', status: 'RUNNING', total: 12, done: 8, okCount: 8, failCount: 0 }
    expect(sendProgress(state({ sending: true, job }))).toEqual({ done: 8, total: 12 })
    expect(sendProgress(state({ sending: true, job: { ...job, done: 15 } }))).toEqual({ done: 12, total: 12 })
  })

  it('opens on the right step: result / progress (Envoyer), resume question, scanning', () => {
    expect(initialStep(state({ sending: true }))).toEqual({ step: 2, askResume: false })
    expect(initialStep(state({ items: [item({ status: 'SENT' })] }))).toEqual({ step: 2, askResume: false })
    expect(initialStep(state({ items: [item(), item({ orderId: 'b' })] }))).toEqual({ step: 1, askResume: true })
    expect(initialStep(state())).toEqual({ step: 1, askResume: false })
  })

  it('a finished send is a result view only when nothing is still sending', () => {
    expect(isResultView(state({ items: [item({ status: 'SENT' })] }))).toBe(true)
    expect(isResultView(state({ items: [item({ status: 'SENT' })], sending: true }))).toBe(false)
    expect(isResultView(state({ items: [item()] }))).toBe(false)
  })

  it('groups the lines by carrier: one section each with its count and COD, no carrier last', () => {
    const b = { id: 'c2', name: 'Shipper', carrierKey: 'shipper' }
    const groups = groupByCarrier([
      item({ orderId: 'a', cod: 10 }),
      item({ orderId: 'b', cod: 5, carrier: b }),
      item({ orderId: 'c', cod: 20 }),
      item({ orderId: 'd', cod: 1, carrier: null, issue: { code: 'no_carrier', severity: 'error' } }),
    ])
    expect(groups.map((g) => g.name)).toEqual(['Intigo', 'Shipper', null])
    expect(groups[0]).toMatchObject({ count: 2, cod: 30, carrierId: 'c1' })
    expect(groups[0]!.summary).toMatchObject({ ready: 2, readyCod: 30 })
    expect(groups[2]).toMatchObject({ key: 'none', count: 1 })
    expect(groups[2]!.summary.blocked).toBe(1)
  })

  it('a parcel of another carrier is orange (set aside), not red; a stale label is red', () => {
    const other: ScanResult = {
      result: 'rejected',
      orderId: 'o',
      ref: '#7',
      reason: 'other_carrier',
      carrierName: 'Shipper',
      printedCount: 1,
      scannedCount: 0,
    }
    const fb = scanFeedback(t, other)
    expect(fb.tone).toBe('warn')
    expect(fb.banner.title).toContain('scanDispatch.reject.other_carrier')
    expect(fb.banner.title).toContain('carrier=Shipper')
    expect(scanFeedback(t, { ...other, reason: 'label_stale' }).tone).toBe('err')
    expect(scanFeedback(t, { ...other, reason: 'sent_carrier' }).tone).toBe('err')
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

describe('instant local scan (answered on the screen, confirmed by the server after)', () => {
  const entry = (over: Partial<ScanIndexEntry> = {}): ScanIndexEntry => ({
    orderId: 'o1',
    trackingNumber: 'AL100',
    ref: '#1055',
    externalNumber: '#1055',
    labelVersion: 2,
    precreated: false,
    titles: ['Wax'],
    item: item(),
    ...over,
  })
  const none = new Set<string>()

  it('parses the barcode version (AL100~2 → code AL100, version 2; no suffix → 1)', () => {
    expect(parseLabelBarcode('AL100~2')).toMatchObject({ code: 'AL100', version: 2, short: null })
    expect(parseLabelBarcode(' AL100 ')).toMatchObject({ code: 'AL100', version: 1, short: null })
  })

  it('short codes: AL1055B = order #1055, second label version; AZERTY / case / prefix are tolerated', () => {
    expect(parseLabelBarcode('AL1055B')).toMatchObject({ version: 2, short: { kind: 'number', base: '1055' } })
    expect(parseLabelBarcode('al&à((b\r').short).toMatchObject({ base: '1055', version: 2 })
    const ok = resolveLocalScan(state(), [entry()], 'AL1055B', none)
    expect(ok?.result).toBe('ok')
    expect(resolveLocalScan(state(), [entry()], ']C0al&à((b', none)?.result).toBe('ok')
    // an older label of the same order
    expect(resolveLocalScan(state(), [entry()], 'AL1055A', none)).toMatchObject({ result: 'rejected', reason: 'label_stale' })
    // two orders share the number: the screen cannot tell, the server answers
    expect(resolveLocalScan(state(), [entry(), entry({ orderId: 'o9' })], 'AL1055B', none)).toBeNull()
    // not listed
    expect(resolveLocalScan(state(), [entry()], 'AL9999A', none)).toBeNull()
  })

  it('a listed, current label is OK at once: the line is added to the count', () => {
    const res = resolveLocalScan(state(), [entry()], 'AL100~2', none)
    expect(res?.result).toBe('ok')
    expect(res && res.result === 'ok' ? res.scannedCount : 0).toBe(1)
  })

  it('an older label version is refused (label_stale), a second scan is a duplicate', () => {
    expect(resolveLocalScan(state(), [entry()], 'AL100~1', none)).toMatchObject({ result: 'rejected', reason: 'label_stale' })
    expect(resolveLocalScan(state({ items: [item()] }), [entry()], 'AL100~2', none)?.result).toBe('duplicate')
    expect(resolveLocalScan(state(), [entry()], 'AL100~2', new Set(['o1']))?.result).toBe('duplicate')
  })

  it('« Ne scanner que » another carrier: rejected with its name, nothing added', () => {
    const res = resolveLocalScan(state({ filterCarrierAccountId: 'other' }), [entry()], 'AL100~2', none)
    expect(res).toMatchObject({ result: 'rejected', reason: 'other_carrier', carrierName: 'Intigo' })
  })

  it('cannot tell (unknown code, a send running) → null: the server answers', () => {
    expect(resolveLocalScan(state(), [entry()], 'ZZZ', none)).toBeNull()
    expect(resolveLocalScan(state({ sending: true }), [entry()], 'AL100~2', none)).toBeNull()
  })

  it('the server answer wins when it differs from what the screen showed', () => {
    const local = resolveLocalScan(state(), [entry()], 'AL100~2', none)!
    const same: ScanResult = { result: 'ok', item: item(), titles: [], printedCount: 3, scannedCount: 1 }
    const redIssue: ScanResult = { ...same, item: item({ issue: { code: 'delegation', severity: 'error', message: 'x' } as never }) }
    expect(sameScanOutcome(local, same)).toBe(true)
    expect(sameScanOutcome(local, redIssue)).toBe(false)
    expect(sameScanOutcome(local, { result: 'duplicate', orderId: 'o1', ref: '#1055', printedCount: 3, scannedCount: 1 })).toBe(false)
  })

  it('groups the same code scanned again within 10 s and counts it once', () => {
    const first = {
      tone: 'err' as const,
      ref: '#1014',
      carrier: '',
      at: 1_000,
      id: 'a',
      key: 'rejected:#1014',
      count: 1,
    }
    const again = { ...first, at: 4_000, id: 'b' }
    const grouped = pushRecentScan([first], again, 6)
    expect(grouped.counted).toBe(false)
    expect(grouped.recent).toHaveLength(1)
    expect(recentScanLabel(grouped.recent[0]!)).toBe('#1014 ×2')
    const later = pushRecentScan(grouped.recent, { ...first, at: 20_000, id: 'c' }, 6)
    expect(later.counted).toBe(true)
    expect(later.recent).toHaveLength(2)
  })
})

