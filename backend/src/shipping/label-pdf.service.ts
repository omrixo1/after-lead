import { Injectable } from '@nestjs/common'
import {
  buildLabelsPrintHtml,
  labelPageSpec,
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

/** Exact paper of each label format (mm). Chromium rounds a page to whole CSS pixels (100 mm → 99.8 mm). */
const PAGE_MM: Record<string, { w: number; h: number }> = {
  A6_THERMAL: { w: 100, h: 150 },
  A4_1: { w: 105, h: 148 },
  A4_4: { w: 210, h: 297 },
}
const PT_PER_MM = 72 / 25.4

/** Sets every page to the exact size (content stays anchored to the top-left corner). */
export async function setExactPageSize(pdf: Buffer, mm: { w: number; h: number }): Promise<Buffer> {
  const { PDFDocument } = await import('pdf-lib')
  const doc = await PDFDocument.load(pdf)
  const w = mm.w * PT_PER_MM
  const h = mm.h * PT_PER_MM
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize()
    if (Math.abs(width - w) < 0.05 && Math.abs(height - h) < 0.05) continue
    page.setMediaBox(0, height - h, w, h)
    page.setCropBox(0, height - h, w, h)
  }
  return Buffer.from(await doc.save())
}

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

  /** A carrier-provided HTML document (signed bordereau) as a PDF at the exact 100×150 mm label size. */
  async renderCarrierHtmlPdf(html: string): Promise<Buffer> {
    const pdf = await this.htmlPdf.htmlToPdf(html, { pageSize: '100mm 150mm', marginMm: 0 })
    return setExactPageSize(pdf, PAGE_MM.A6_THERMAL)
  }

  /**
   * All labels of the payload in one document, rendered LABELS_PER_RENDER at a time: one label per page (or four per A4
   * sheet), at the exact paper size of the workspace's label format, no trailing blank page.
   */
  async renderLabelsPdf(data: PrintLabelsPayload): Promise<Buffer> {
    if (pdfRendererMode() === 'legacy') return this.legacy.renderLabelsPdf(data)
    const spec = labelPageSpec(data.labelFormat)
    // A4 sheets hold four labels: chunk on whole sheets.
    const perRender = Math.max(spec.perPage, Math.floor(LABELS_PER_RENDER / spec.perPage) * spec.perPage)
    const pdf = await this.htmlPdf.htmlToPdfChunked(
      data.labels,
      perRender,
      (labels) => buildLabelsPrintHtml({ ...data, labels }),
      { pageSize: spec.page, marginMm: 0 },
    )
    return setExactPageSize(pdf, PAGE_MM[data.labelFormat] ?? PAGE_MM.A6_THERMAL)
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
