import { ServiceUnavailableException } from '@nestjs/common'

import { apiMessage } from '../common/api-text'
import { WmsLabelService } from '../inventory/wms-label.service'
import type { PrismaService } from '../prisma/prisma.service'
import { FakeHtmlPdfService, fakeLabelPdfService, pdfPageCount, sampleLabelsPayload } from './html-pdf.fake-spec'
import type { HtmlPdfService } from './html-pdf.service'
import { LabelPdfService } from './label-pdf.service'
import { LegacyPdfService } from './legacy-pdf.service'
import { pdfRendererMode } from './pdf-renderer'
import { PrintHealthService } from './print-health.service'

const isPdf = (pdf: Buffer) => pdf.subarray(0, 4).toString() === '%PDF'

const picking = {
  type: 'picking' as const,
  warehouseName: 'Entrepôt 1',
  generatedAt: '2026-11-11T10:00:00.000Z',
  aggregated: [{ title: 'Produit A', sku: 'SKU-1', qty: 2, locationCode: 'A-01-02', fifoHint: 'FIFO 01/11/26' }],
  orders: [{ ref: '1001', customer: 'Ali', lines: [{ title: 'Produit A', qty: 2 }], qrSvg: null, qrUrl: 'https://x/s/1' }],
}

const manifest = {
  type: 'manifest' as const,
  code: 'MAN-1',
  carrierName: 'Intigo',
  warehouseName: 'Entrepôt 1',
  pickupDate: '2026-11-11T10:00:00.000Z',
  manifestQrUrl: 'https://x/s/m_1',
  rows: [{ ref: '1001', tracking: 'T1', client: 'Ali', phone: '98123456', governorate: 'Béja', cod: '79.000 TND', qrUrl: 'https://x/s/1' }],
  totalParcels: 1,
  totalCod: '79.000 TND',
  generatedAt: '2026-11-11T10:00:00.000Z',
}

jest.setTimeout(15_000)

describe('PDF_RENDERER switch', () => {
  const saved = process.env.PDF_RENDERER

  afterEach(() => {
    if (saved === undefined) delete process.env.PDF_RENDERER
    else process.env.PDF_RENDERER = saved
  })

  it('defaults to html; only an explicit "legacy" selects PDFKit', () => {
    delete process.env.PDF_RENDERER
    expect(pdfRendererMode()).toBe('html')
    process.env.PDF_RENDERER = 'bogus'
    expect(pdfRendererMode()).toBe('html')
    process.env.PDF_RENDERER = ' Legacy '
    expect(pdfRendererMode()).toBe('legacy')
  })

  it('legacy: every document is rendered by PDFKit, Chromium never called', async () => {
    process.env.PDF_RENDERER = 'legacy'
    const { labels, html } = fakeLabelPdfService()
    const one = sampleLabelsPayload({ trackingNumber: 'AL1', qrUrl: 'https://x/s/1' })
    const twoLabels = { ...one, labels: [one.labels[0]!, { ...one.labels[0]!, orderId: 'o2', trackingNumber: 'AL2' }] }
    const docs = await Promise.all([
      labels.renderLabelsPdf(twoLabels),
      labels.renderPickingListPdf(picking),
      labels.renderManifestPdf(manifest),
      labels.renderQrCoverSheet({ qrSvg: '', qrUrl: 'https://x/s/1', ref: '1001', customerName: 'Ali', trackingNumber: 'T1' }),
    ])
    expect(docs.every(isPdf)).toBe(true)
    expect(await pdfPageCount(docs[0]!)).toBe(2)
    expect(html.htmls).toHaveLength(0)
  })

  it('legacy WMS location (thermal + A4) and product labels', async () => {
    process.env.PDF_RENDERER = 'legacy'
    const html = new FakeHtmlPdfService()
    const prisma = {
      warehouseLocation: {
        findMany: jest.fn().mockResolvedValue(Array.from({ length: 30 }, (_, i) => ({ code: `L-${i}`, barcode: null }))),
      },
      variant: {
        findMany: jest.fn().mockResolvedValue([{ id: 'v1', title: 'Robe', barcode: null, sku: 'SKU-1', product: { title: 'P' } }]),
      },
    }
    const wms = new WmsLabelService(prisma as unknown as PrismaService, html as unknown as HtmlPdfService, new LegacyPdfService())
    expect(await pdfPageCount(await wms.locationLabelsPdf('t1', ['x'], '50x30'))).toBe(30)
    expect(await pdfPageCount(await wms.locationLabelsPdf('t1', ['x'], 'A4'))).toBe(2)
    expect(await pdfPageCount(await wms.productLabelsPdf('t1', ['x'], '100x150'))).toBe(1)
    expect(html.htmls).toHaveLength(0)
  })

  it('html mode failure is reported as is: no silent PDFKit fallback', async () => {
    delete process.env.PDF_RENDERER
    const legacy = new LegacyPdfService()
    const spy = jest.spyOn(legacy, 'renderLabelsPdf')
    const failing = {
      htmlToPdfChunked: jest.fn().mockRejectedValue(new ServiceUnavailableException(apiMessage('print.unavailable'))),
    }
    const labels = new LabelPdfService(failing as unknown as HtmlPdfService, legacy)
    await expect(labels.renderLabelsPdf(sampleLabelsPayload({ trackingNumber: 'AL1' }))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    )
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('PrintHealthService', () => {
  const saved = process.env.PDF_RENDERER

  afterEach(() => {
    if (saved === undefined) delete process.env.PDF_RENDERER
    else process.env.PDF_RENDERER = saved
  })

  const stats = () => ({ browserRunning: true, active: 0, queued: 0, concurrency: 2, timeoutMs: 30_000, lastFailure: null })

  it('renders one label and reports time, size, renderer and pool state', async () => {
    delete process.env.PDF_RENDERER
    const { labels, html } = fakeLabelPdfService()
    const health = new PrintHealthService(labels, { stats } as unknown as HtmlPdfService)
    const res = await health.check()
    expect(res).toMatchObject({ ok: true, renderer: 'html', error: null, pool: { concurrency: 2 } })
    expect(res.bytes).toBeGreaterThan(0)
    expect(res.ms).toBeGreaterThanOrEqual(0)
    expect(html.htmls).toHaveLength(1)
    expect(html.htmls[0]).toContain('AL-HEALTH-0001')
  })

  it('reports a failed render with its message code instead of throwing', async () => {
    delete process.env.PDF_RENDERER
    const failing = {
      htmlToPdfChunked: jest.fn().mockRejectedValue(new ServiceUnavailableException(apiMessage('print.unavailable'))),
      stats,
    }
    const labels = new LabelPdfService(failing as unknown as HtmlPdfService, new LegacyPdfService())
    const res = await new PrintHealthService(labels, failing as unknown as HtmlPdfService).check()
    expect(res).toMatchObject({ ok: false, bytes: 0, error: 'print.unavailable' })
  })

  it('legacy renderer is reported', async () => {
    process.env.PDF_RENDERER = 'legacy'
    const { labels } = fakeLabelPdfService()
    const res = await new PrintHealthService(labels, { stats } as unknown as HtmlPdfService).check()
    expect(res).toMatchObject({ ok: true, renderer: 'legacy' })
  })
})
