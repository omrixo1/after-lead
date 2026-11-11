import { Injectable } from '@nestjs/common'
import {
  buildLabelsPrintHtml,
  buildManifestPrintHtml,
  buildPickingPrintHtml,
  buildQrCoverSheetHtml,
  type PrintLabelsPayload,
  type PrintManifestPayload,
  type PrintPickingPayload,
  type PrintQrCoverPayload,
} from '@afterlead/shared'

import { barcodeSvg } from './barcode-svg'
import { HtmlPdfService, mergePdfBuffers } from './html-pdf.service'
import { LegacyPdfService } from './legacy-pdf.service'
import { pdfRendererMode } from './pdf-renderer'

/** Server-rendered dates follow the merchants' time zone, not the container's (UTC). */
const DOCUMENT_TIME_ZONE = 'Africa/Tunis'

/** Shipping labels carry a QR + a Code128 each: the heaviest pages, so the smallest chunks. */
const LABELS_PER_RENDER = 50

/**
 * Server-side PDFs (labels, picking lists, manifests, QR cover sheets): the shared HTML templates of the
 * browser print, rendered by Chromium — one engine for every document, Arabic and right-to-left included.
 * PDF_RENDERER=legacy switches to the previous PDFKit layouts (see pdf-renderer.ts).
 */
@Injectable()
export class LabelPdfService {
  constructor(
    private readonly htmlPdf: HtmlPdfService,
    private readonly legacy: LegacyPdfService,
  ) {}

  /** All labels of the payload in one document, rendered LABELS_PER_RENDER at a time. */
  renderLabelsPdf(data: PrintLabelsPayload): Promise<Buffer> {
    if (pdfRendererMode() === 'legacy') return this.legacy.renderLabelsPdf(data)
    return this.htmlPdf.htmlToPdfChunked(
      data.labels,
      LABELS_PER_RENDER,
      (labels) => buildLabelsPrintHtml({ ...data, labels }),
      { pageSize: '100mm 150mm', marginMm: 0 },
    )
  }

  renderPickingListPdf(data: PrintPickingPayload): Promise<Buffer> {
    if (pdfRendererMode() === 'legacy') return this.legacy.renderPickingListPdf(data)
    return this.htmlPdf.htmlToPdf(buildPickingPrintHtml(data, { timeZone: DOCUMENT_TIME_ZONE }), {
      pageSize: 'A4',
    })
  }

  renderManifestPdf(data: PrintManifestPayload): Promise<Buffer> {
    if (pdfRendererMode() === 'legacy') return this.legacy.renderManifestPdf(data)
    return this.htmlPdf.htmlToPdf(buildManifestPrintHtml(data, { timeZone: DOCUMENT_TIME_ZONE }), {
      pageSize: 'A4',
    })
  }

  /** Couverture QR collée devant un bordereau carrier (PDF carrier inchangé). */
  renderQrCoverSheet(data: PrintQrCoverPayload): Promise<Buffer> {
    if (pdfRendererMode() === 'legacy') return this.legacy.renderQrCoverSheet(data)
    return this.htmlPdf.htmlToPdf(buildQrCoverSheetHtml(data), { pageSize: '100mm 70mm', marginMm: 0 })
  }

  /** Fusionne plusieurs PDF en un seul document (pages séparées). */
  mergePdfs(pdfs: Buffer[]): Promise<Buffer> {
    return mergePdfBuffers(pdfs)
  }

  /** SVG inline pour impression HTML (QR / Code128). */
  async toSvg(
    bcid: 'qrcode' | 'code128',
    text: string,
    opts?: { scale?: number; height?: number; widthMm?: number },
  ): Promise<string> {
    return barcodeSvg(bcid, text, opts)
  }
}
