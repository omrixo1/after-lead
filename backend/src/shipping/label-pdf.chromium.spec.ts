import fs from 'node:fs'

import { HtmlPdfService } from './html-pdf.service'
import { pdfPageCount, sampleLabelsPayload } from './html-pdf.fake-spec'
import { LabelPdfService } from './label-pdf.service'

/** Real Chromium render of every server-side document; skipped where no Chromium is installed. */
function chromiumAvailable(): boolean {
  if (process.env.PRINT_PDF_DISABLED === '1') return false
  const explicit = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROMIUM_PATH
  if (explicit) return fs.existsSync(explicit)
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { chromium } = require('playwright-core') as typeof import('playwright-core')
    return fs.existsSync(chromium.executablePath())
  } catch {
    return false
  }
}

const describeChromium = chromiumAvailable() ? describe : describe.skip

describeChromium('LabelPdfService (Chromium)', () => {
  const labels = new LabelPdfService(new HtmlPdfService())

  const isPdf = (pdf: Buffer) => pdf.subarray(0, 4).toString() === '%PDF'

  it('labels: one 100×150 mm page per label, French and Arabic', async () => {
    const qrSvg = await labels.toSvg('qrcode', 'https://app.test/s/tok', { scale: 4, widthMm: 25 })
    const barcodeSvg = await labels.toSvg('code128', 'AL20261111ABC', { height: 10 })
    const fr = sampleLabelsPayload({ trackingNumber: 'AL20261111ABC', qrSvg, barcodeSvg })
    const ar = { ...fr, documentLocale: 'ar' as const, labels: [...fr.labels, { ...fr.labels[0]!, orderId: 'o2' }] }
    const frPdf = await labels.renderLabelsPdf(fr)
    const arPdf = await labels.renderLabelsPdf(ar)
    expect(isPdf(frPdf)).toBe(true)
    expect(isPdf(arPdf)).toBe(true)
    expect(await pdfPageCount(frPdf)).toBe(1)
    expect(await pdfPageCount(arPdf)).toBe(2)
  }, 60_000)

  it('picking list, manifest and QR cover sheet', async () => {
    const qrSvg = await labels.toSvg('qrcode', 'https://app.test/s/m_tok', { scale: 3, widthMm: 25 })
    const picking = await labels.renderPickingListPdf({
      type: 'picking',
      warehouseName: 'Entrepôt 1',
      warehouseCount: 1,
      documentLocale: 'ar',
      generatedAt: '2026-11-11T10:00:00.000Z',
      aggregated: [{ title: 'منتج', sku: 'SKU-1', qty: 2, locationCode: 'A-01-02' }],
      orders: [
        { ref: '1001', customer: 'علي', warehouseName: 'Entrepôt 1', lines: [{ title: 'منتج', qty: 2 }], qrSvg },
      ],
      sections: [],
    })
    const manifest = await labels.renderManifestPdf({
      type: 'manifest',
      code: 'MAN-1',
      carrierName: 'Intigo',
      warehouseName: 'Entrepôt 1',
      pickupDate: '2026-11-11T10:00:00.000Z',
      manifestQrUrl: 'https://app.test/s/m_tok',
      manifestQrSvg: qrSvg,
      rows: [
        { ref: '1001', tracking: 'T1', client: 'Ali', phone: '98123456', governorate: 'Béja', cod: '79.000 TND', qrSvg },
      ],
      totalParcels: 1,
      totalCod: '79.000 TND',
      generatedAt: '2026-11-11T10:00:00.000Z',
      documentLocale: 'fr',
    })
    const cover = await labels.renderQrCoverSheet({
      qrSvg,
      ref: '1001',
      customerName: 'Ali',
      trackingNumber: 'T1',
      documentLocale: 'en',
    })
    for (const pdf of [picking, manifest, cover]) {
      expect(isPdf(pdf)).toBe(true)
      expect(await pdfPageCount(pdf)).toBe(1)
    }
  }, 60_000)
})
