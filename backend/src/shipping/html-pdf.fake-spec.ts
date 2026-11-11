import { PDFDocument } from 'pdf-lib'

import { mergePdfBuffers, type HtmlPdfService } from './html-pdf.service'
import { LabelPdfService } from './label-pdf.service'
import { LegacyPdfService } from './legacy-pdf.service'
import type { PrintLabelRow, PrintLabelsPayload } from './print-payload.types'

/**
 * Test double for HtmlPdfService (name ends in `-spec.ts`: excluded from the build, not run as a suite).
 * Records the HTML and returns a real one-page PDF, so merge/page-count assertions stay meaningful
 * without launching Chromium in unit tests. Real rendering is covered by label-pdf.chromium.spec.ts.
 */
export class FakeHtmlPdfService {
  readonly htmls: string[] = []

  isAvailable(): boolean {
    return true
  }

  async htmlToPdf(html: string): Promise<Buffer> {
    this.htmls.push(html)
    const doc = await PDFDocument.create()
    doc.addPage([283, 425])
    return Buffer.from(await doc.save())
  }

  async htmlToPdfChunked<T>(items: T[], perRender: number, build: (chunk: T[]) => string): Promise<Buffer> {
    const parts: Buffer[] = []
    for (let i = 0; i < Math.max(items.length, 1); i += perRender) {
      parts.push(await this.htmlToPdf(build(items.slice(i, i + perRender))))
    }
    return mergePdfBuffers(parts)
  }
}

export function fakeLabelPdfService(): { labels: LabelPdfService; html: FakeHtmlPdfService } {
  const html = new FakeHtmlPdfService()
  return { labels: new LabelPdfService(html as unknown as HtmlPdfService, new LegacyPdfService()), html }
}

export async function pdfPageCount(pdf: Buffer): Promise<number> {
  return (await PDFDocument.load(pdf)).getPageCount()
}

/** One-label payload as built by ShipmentService for the shared label template. */
export function sampleLabelsPayload(
  label: Partial<PrintLabelRow> & Pick<PrintLabelRow, 'trackingNumber'>,
  overrides?: Partial<PrintLabelsPayload>,
): PrintLabelsPayload {
  return {
    type: 'labels',
    labelFormat: 'A6_THERMAL',
    carrierName: 'Livraison interne',
    storeName: 'Ma Boutique',
    showHtVat: true,
    decimals: 3,
    sender: { name: 'Ma Boutique', phone: '71000000', address: 'Entrepôt 1, Tunis', mf: '1234567/A/M/000' },
    createdAt: '2026-11-11T10:00:00.000Z',
    documentLocale: 'fr',
    ...overrides,
    labels: [
      {
        orderId: 'o1',
        ref: '1001',
        customerName: 'Ali Ben',
        customerPhone: '98123456',
        shippingAddress: '12 rue Habib',
        shippingCity: 'Tunis',
        shippingGov: 'Béja',
        shippingNotes: null,
        remark: null,
        warehouseName: 'Entrepôt 1',
        packageOpen: true,
        isCod: true,
        currency: 'TND',
        shippingFee: 7,
        discount: 0,
        totalTtc: 147,
        totalHt: 123.529,
        vatAmount: 23.471,
        vatRate: 19,
        lines: [{ qty: 2, title: 'Produit A', unitPrice: 70, lineTotal: 140 }],
        linesOmitted: 0,
        qrSvg: '<svg xmlns="http://www.w3.org/2000/svg" width="25mm" height="25mm"></svg>',
        barcodeSvg: '<svg xmlns="http://www.w3.org/2000/svg" width="58mm" height="12mm"></svg>',
        qrUrl: 'https://app.test/s/tok',
        dateLabel: '11/11/2026',
        ...label,
      },
    ],
  }
}
