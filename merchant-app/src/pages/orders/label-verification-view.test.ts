import { describe, expect, it } from 'vitest'

import { formatAppTime } from '@/lib/date-format'
import { translate, type MessageKey } from '@/lib/i18n'
import type { LabelBatch, LabelScanResult } from '@/lib/label-verification-api'

import {
  ALL_BATCHES,
  batchOptionLabel,
  bagsFormat,
  buildScanView,
  bumpSession,
  cleanRef,
  defaultBatchId,
} from './label-verification-view'

const t = (key: MessageKey, vars?: Record<string, string | number>) => translate('fr', key, vars)
const progress = { scanned: 1, total: 3 }

describe('label verification view', () => {
  it('OK scan shows the order, the bag format and the product titles in one big line', () => {
    const res: LabelScanResult = {
      result: 'ok',
      orderId: 'o1',
      ref: '#1057',
      bags: [{ packQty: 2, qty: 1, code: 'PK-000006', name: 'Pack ×2' }],
      titles: ['Selling Plans Ski Wax'],
      progress,
    }
    const view = buildScanView(t, res)
    expect(view.tone).toBe('ok')
    expect(view.headline).toBe('#1057 · Pack ×2 · Selling Plans Ski Wax')
  })

  it('joins several bag formats and repeats a count', () => {
    expect(
      bagsFormat(t, [
        { packQty: 1, qty: 2, code: 'a', name: 'Unité' },
        { packQty: 3, qty: 1, code: 'b', name: 'Pack ×3' },
      ]),
    ).toBe('2 × Unité + Pack ×3')
    expect(bagsFormat(t, [{ packQty: null, qty: 1, code: 'c', name: 'Mixte' }])).toBe('Mixte')
  })

  it('duplicate is orange with the first scan time', () => {
    const view = buildScanView(t, {
      result: 'duplicate',
      orderId: 'o1',
      ref: '#1057',
      scannedAt: new Date(2026, 10, 26, 19, 40).toISOString(),
      progress,
    })
    expect(view.tone).toBe('warn')
    expect(view.headline).toBe(`Déjà scanné à ${formatAppTime(new Date(2026, 10, 26, 19, 40))}`)
  })

  it('rejections are red and say why', () => {
    const base = { result: 'rejected' as const, orderId: 'o1', ref: '#1057', progress }
    expect(buildScanView(t, { ...base, reason: 'cancelled' })).toMatchObject({
      tone: 'err',
      headline: '#1057 · commande annulée',
    })
    expect(buildScanView(t, { ...base, reason: 'stage', stage: 'En livraison' }).headline).toContain('En livraison')
    expect(buildScanView(t, { ...base, reason: 'not_in_batch', batchNumbers: [11, 12] }).headline).toContain('#11, #12')
    for (const reason of ['not_printed', 'other_store', 'no_bags'] as const) {
      expect(buildScanView(t, { ...base, reason }).tone).toBe('err')
    }
  })

  it('unknown barcode: « Étiquette inconnue »', () => {
    const view = buildScanView(t, { result: 'unknown', barcode: 'ZZ9', progress })
    expect(view).toMatchObject({ tone: 'err', headline: 'Étiquette inconnue' })
    expect(view.detail).toContain('ZZ9')
  })

  it('every outcome exists in FR, EN and AR', () => {
    const keys: MessageKey[] = [
      'labelVerify.dup',
      'labelVerify.unknown',
      'labelVerify.reject.cancelled',
      'labelVerify.reject.stage',
      'labelVerify.reject.not_in_batch',
      'labelVerify.reject.not_printed',
      'labelVerify.reject.other_store',
      'labelVerify.reject.no_bags',
      'labelVerify.counter',
    ]
    for (const key of keys) {
      for (const locale of ['fr', 'en', 'ar'] as const) {
        expect(translate(locale, key, { ref: 1, time: '1', stage: 's', batches: '#1', scanned: 1, total: 2 })).not.toBe(key)
      }
    }
  })

  it('batch option reads « Lot #12 · 3 étiquettes · 19:32 »', () => {
    const label = batchOptionLabel(t, {
      number: 12,
      orderCount: 3,
      createdAt: new Date(2026, 10, 26, 19, 32).toISOString(),
    })
    expect(label).toBe(`Lot #12 · 3 étiquettes · ${formatAppTime(new Date(2026, 10, 26, 19, 32))}`)
    expect(batchOptionLabel(t, { number: 13, orderCount: 1, createdAt: new Date().toISOString() })).toContain('1 étiquette ·')
  })

  it('default batch: the URL one, else the last printed, else all', () => {
    const batches = [
      { id: 'b2', number: 2 },
      { id: 'b1', number: 1 },
    ] as LabelBatch[]
    expect(defaultBatchId(batches, 'b1')).toBe('b1')
    expect(defaultBatchId(batches, 'zzz')).toBe('b2')
    expect(defaultBatchId(batches, null)).toBe('b2')
    expect(defaultBatchId([], null)).toBe(ALL_BATCHES)
  })

  it('session counters only count OK and duplicates', () => {
    let s = { scanned: 0, duplicates: 0 }
    s = bumpSession(s, { result: 'ok', orderId: 'o', ref: '1', bags: [], titles: [], progress })
    s = bumpSession(s, { result: 'duplicate', orderId: 'o', ref: '1', scannedAt: '', progress })
    s = bumpSession(s, { result: 'unknown', barcode: 'x', progress })
    expect(s).toEqual({ scanned: 1, duplicates: 1 })
  })

  it('cleanRef strips the leading #', () => {
    expect(cleanRef('#1057')).toBe('1057')
    expect(cleanRef('1057')).toBe('1057')
  })
})
