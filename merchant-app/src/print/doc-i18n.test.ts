import { describe, expect, it } from 'vitest'

import type { LotPrintData } from '@/lib/shipping-lots-api'
import type { PosSale } from '@/lib/pos-api'
import { buildLotLabelHtml } from './build-lot-label-html'
import {
  buildLabelsPrintHtml,
  buildManifestPrintHtml,
  buildPickingPrintHtml,
  buildQrCoverSheetHtml,
  type PrintManifestPayload,
  type PrintPickingPayload,
} from '@afterlead/shared'
import { buildPosReceiptHtml } from './pos-receipt'
import { buildSampleLabelPayload } from './sample-label'

const sample = () => {
  const base = buildSampleLabelPayload({ senderName: 'Shop', senderPhone: '98111222', senderAddress: 'Rue 1', senderMf: 'MF/1' })
  // The barcode carries the short code; the long tracking number stays as text.
  return { ...base, labels: base.labels.map((l) => ({ ...l, barcodeCode: 'AL1042A' })) }
}

const manifest = (documentLocale?: PrintManifestPayload['documentLocale']): PrintManifestPayload => ({
  type: 'manifest',
  code: 'MAN-1',
  carrierName: 'Intigo',
  warehouseName: 'WH',
  pickupDate: '2026-11-11T10:00:00.000Z',
  manifestQrUrl: 'https://x',
  rows: [{ ref: '#1', tracking: 'T1', client: 'Ali', phone: '58561947', governorate: 'Béja', cod: '79.000 TND' }],
  totalParcels: 1,
  totalCod: '79.000 TND',
  generatedAt: '2026-11-11T10:00:00.000Z',
  documentLocale,
})

describe('printed documents follow the workspace document language', () => {
  it('labels default to French, left-to-right', () => {
    const html = buildLabelsPrintHtml(sample())
    expect(html).toContain('<html lang="fr" dir="ltr">')
    expect(html).toContain('Suivi : AL79TN1042')
    expect(html).toContain('Ouverture du colis : oui')
    expect(html).toContain('Montant à payer : 79,000 TND')
    // The T.HT | TVA | T.TTC row follows the « show HT / TVA » setting; no invisible bidi marker.
    expect(html).toMatch(/T\.HT : [^<]+<\/span>\s*<span>TVA 19 %<\/span>/)
    expect(buildLabelsPrintHtml({ ...sample(), showHtVat: false })).not.toMatch(/\bTVA\b|\bHT\b/)
    expect(html).not.toMatch(/[\u2066-\u2069]/)
  })

  it('labels in English', () => {
    const html = buildLabelsPrintHtml({ ...sample(), documentLocale: 'en' })
    expect(html).toContain('<html lang="en" dir="ltr">')
    expect(html).toContain('Tracking: AL79TN1042')
    expect(html).toContain('Package may be opened: yes')
    expect(html).toContain('Amount due: 79.000 TND')
    expect(html).not.toContain('Montant à payer')
    expect(html).not.toMatch(/[\u2066-\u2069]/)
  })

  it('labels in Arabic are right-to-left with Arabic governorate names; LTR runs are isolated with <bdi>, not invisible characters', () => {
    const html = buildLabelsPrintHtml({ ...sample(), documentLocale: 'ar' })
    expect(html).toContain('<html lang="ar" dir="rtl">')
    expect(html).toContain('المبلغ المطلوب')
    expect(html).toContain('سوسة')
    expect(html).toContain('<bdi dir="ltr">')
    expect(html).not.toContain('Montant à payer')
    expect(html).not.toMatch(/[\u2066-\u2069]/)
  })

  it('no document of a French / English workspace carries invisible bidi characters', () => {
    const picking: PrintPickingPayload = {
      type: 'picking',
      warehouseName: 'WH',
      documentLocale: 'fr',
      generatedAt: '2026-11-11T10:00:00.000Z',
      aggregated: [{ title: 'Produit', sku: null, qty: 2, locationCode: 'A-01-02', fifoHint: 'FIFO 01/11/26' }],
      orders: [],
    }
    for (const html of [
      buildLabelsPrintHtml(sample()),
      buildPickingPrintHtml(picking),
      buildPickingPrintHtml({ ...picking, documentLocale: 'en' }),
      buildManifestPrintHtml(manifest()),
      buildManifestPrintHtml(manifest('en')),
    ]) {
      expect(html).not.toMatch(/[\u2066-\u2069]/)
    }
  })

  it('picking list labels several warehouses in the document language', () => {
    const data: PrintPickingPayload = {
      type: 'picking',
      warehouseName: '2 entrepôts',
      warehouseCount: 2,
      documentLocale: 'en',
      generatedAt: '2026-11-11T10:00:00.000Z',
      aggregated: [],
      orders: [],
    }
    const html = buildPickingPrintHtml(data)
    expect(html).toContain('Picking list')
    expect(html).toContain('Warehouse: 2 warehouses')
  })

  it('picking list shows WMS location and FIFO hint as one left-to-right run', () => {
    const data: PrintPickingPayload = {
      type: 'picking',
      warehouseName: 'WH',
      documentLocale: 'ar',
      generatedAt: '2026-11-11T10:00:00.000Z',
      aggregated: [{ title: 'منتج', sku: null, qty: 2, locationCode: 'A-01-02', fifoHint: 'FIFO 01/11/26' }],
      orders: [],
    }
    expect(buildPickingPrintHtml(data)).toContain('2× منتج <bdi dir="ltr">@ A-01-02 — FIFO 01/11/26</bdi>')
  })

  it('manifest: signatures always, QR column only with inline QR codes', () => {
    const plain = buildManifestPrintHtml(manifest('en'))
    expect(plain).toContain('Warehouse signature')
    expect(plain).toContain('Courier signature')
    expect(plain).not.toContain('class="qr-cell"')
    const withQr = buildManifestPrintHtml({
      ...manifest('en'),
      manifestQrSvg: '<svg id="mqr"></svg>',
      rows: manifest().rows.map((r) => ({ ...r, qrSvg: '<svg id="rqr"></svg>' })),
    })
    expect(withQr).toContain('<svg id="mqr"></svg><div>Manifest QR</div>')
    expect(withQr).toContain('<td class="qr-cell"><svg id="rqr"></svg></td>')
  })

  it('QR cover sheet in the document language', () => {
    const html = buildQrCoverSheetHtml({
      qrSvg: '<svg></svg>',
      ref: '1001',
      customerName: 'Ali',
      trackingNumber: 'T1',
      documentLocale: 'ar',
    })
    expect(html).toContain('<html lang="ar" dir="rtl">')
    expect(html).toContain('المرجع: 1001')
  })

  it('manifest in French and Arabic', () => {
    expect(buildManifestPrintHtml(manifest())).toContain('Manifeste d’enlèvement MAN-1')
    const ar = buildManifestPrintHtml(manifest('ar'))
    expect(ar).toContain('dir="rtl"')
    expect(ar).toContain('مانيفست MAN-1')
    expect(ar).toContain('باجة')
  })

  it('manifest without carrier or warehouse says so in the document language (never « — »)', () => {
    const bare = { ...manifest(), hasCarrier: false, carrierName: 'Sans livreur', warehouseName: null }
    const fr = buildManifestPrintHtml(bare)
    expect(fr).toContain('Livreur : Sans livreur')
    expect(fr).toContain('Entrepôt : Sans entrepôt')
    const en = buildManifestPrintHtml({ ...bare, documentLocale: 'en' })
    expect(en).toContain('Courier: No courier')
    expect(en).toContain('Warehouse: No warehouse')
    expect(buildManifestPrintHtml({ ...bare, documentLocale: 'ar' })).toContain('بدون موصّل')
  })

  it('times use a 24-hour clock (fr-TN would print AM/PM)', () => {
    const html = buildManifestPrintHtml({ ...manifest(), generatedAt: '2026-11-11T13:34:06.000Z' }, { timeZone: 'Africa/Tunis' })
    expect(html).toContain('14:34:06')
    expect(html).not.toMatch(/\b(AM|PM)\b/)
  })

  it('lot label uses the document language, including the no-carrier fallback', () => {
    const lot: LotPrintData = {
      type: 'lot_label',
      lotId: 'l1',
      ref: 'LOT-1',
      status: 'OPEN',
      carrierName: 'Sans livreur',
      hasCarrier: false,
      documentLocale: 'en',
      warehouseName: 'WH',
      dateLabel: '11/11/2026',
      parcelsCount: 3,
      totalCod: 120,
      currency: 'TND',
      qrUrl: 'https://x',
      pages: [{ boxIndex: 1, boxCount: 2, continuation: 1, continuationTotal: 1, orders: [] }],
    }
    const html = buildLotLabelHtml(lot)
    expect(html).toContain('No courier')
    expect(html).toContain('Box 1/2')
    expect(html).toContain('3 parcels')
    expect(html).not.toContain('Sans livreur')
  })

  it('POS receipt in Arabic', () => {
    const sale = {
      number: 'POS-1',
      createdAt: '2026-11-11T10:00:00.000Z',
      customerName: 'Client',
      lines: [{ title: 'Item', quantity: 1, unitPrice: 10 }],
      subtotal: 10,
      discountAmount: 0,
      total: 10,
      paymentMethod: 'CASH',
      cashReceived: 10,
      changeDue: 0,
      otherNote: null,
    } as unknown as PosSale
    const html = buildPosReceiptHtml(sale, { documentLocale: 'ar' })
    expect(html).toContain('<html lang="ar" dir="rtl">')
    expect(html).toContain('نقدًا')
    expect(html).toContain('شكرًا لزيارتكم')
    expect(buildPosReceiptHtml(sale)).toContain('Merci de votre visite')
  })
})
