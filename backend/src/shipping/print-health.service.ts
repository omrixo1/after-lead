import { HttpException, Injectable } from '@nestjs/common'
import type { PrintLabelsPayload } from '@afterlead/shared'

import { HtmlPdfService } from './html-pdf.service'
import { LabelPdfService } from './label-pdf.service'
import { pdfRendererMode, type PdfRendererMode } from './pdf-renderer'

export type PrintHealth = {
  ok: boolean
  renderer: PdfRendererMode
  ms: number
  bytes: number
  /** Message code / reason when the render failed. */
  error: string | null
  pool: ReturnType<HtmlPdfService['stats']>
  checkedAt: string
}

/** Admin print check: renders one small fixed label (no tenant data) through the real renderer. */
@Injectable()
export class PrintHealthService {
  constructor(
    private readonly labels: LabelPdfService,
    private readonly htmlPdf: HtmlPdfService,
  ) {}

  async check(): Promise<PrintHealth> {
    const renderer = pdfRendererMode()
    const started = Date.now()
    let bytes = 0
    let error: string | null = null
    try {
      const pdf = await this.labels.renderLabelsPdf(await this.sampleLabel())
      bytes = pdf.length
    } catch (err) {
      error = this.describe(err)
    }
    return {
      ok: error === null,
      renderer,
      ms: Date.now() - started,
      bytes,
      error,
      pool: this.htmlPdf.stats(),
      checkedAt: new Date().toISOString(),
    }
  }

  private describe(err: unknown): string {
    if (err instanceof HttpException) {
      const body = err.getResponse() as { messageCode?: unknown } | string
      if (typeof body === 'object' && typeof body.messageCode === 'string') return body.messageCode
    }
    return (err instanceof Error ? err.message : String(err)).slice(0, 200)
  }

  private async sampleLabel(): Promise<PrintLabelsPayload> {
    const tracking = 'AL-HEALTH-0001'
    const qrUrl = 'https://app.afterlead.io/s/health'
    return {
      type: 'labels',
      labelFormat: 'A6_THERMAL',
      carrierName: 'After Lead',
      storeName: 'After Lead',
      showHtVat: false,
      decimals: 3,
      sender: { name: 'After Lead', phone: '71000000', address: 'Tunis', mf: '' },
      createdAt: new Date().toISOString(),
      documentLocale: 'fr',
      labels: [
        {
          orderId: 'health',
          ref: 'HEALTH',
          trackingNumber: tracking,
          customerName: 'Test',
          customerPhone: '98000000',
          shippingAddress: 'Tunis',
          shippingCity: 'Tunis',
          shippingGov: 'Tunis',
          shippingNotes: null,
          remark: null,
          packageOpen: true,
          isCod: true,
          currency: 'TND',
          shippingFee: 7,
          discount: 0,
          totalTtc: 7,
          totalHt: 7,
          vatAmount: 0,
          vatRate: 0,
          lines: [{ qty: 1, title: 'Test', unitPrice: 0, lineTotal: 0 }],
          linesOmitted: 0,
          qrSvg: await this.labels.toSvg('qrcode', qrUrl, { scale: 4, widthMm: 25 }),
          barcodeSvg: await this.labels.toSvg('code128', tracking, { height: 10 }),
          qrUrl,
          dateLabel: new Date().toISOString().slice(0, 10),
        },
      ],
    }
  }
}
