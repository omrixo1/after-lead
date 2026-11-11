import { Injectable, Logger } from '@nestjs/common'
import bwipjs from 'bwip-js'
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

import { HtmlPdfService } from './html-pdf.service'

/** Server-rendered dates follow the merchants' time zone, not the container's (UTC). */
const DOCUMENT_TIME_ZONE = 'Africa/Tunis'

/**
 * Server-side PDFs (labels, picking lists, manifests, QR cover sheets): the shared HTML templates of the
 * browser print, rendered by Chromium — one engine for every document, Arabic and right-to-left included.
 */
@Injectable()
export class LabelPdfService {
  private readonly logger = new Logger(LabelPdfService.name)

  constructor(private readonly htmlPdf: HtmlPdfService) {}

  /** All labels of the payload in one document (one Chromium render per batch). */
  renderLabelsPdf(data: PrintLabelsPayload): Promise<Buffer> {
    return this.htmlPdf.htmlToPdf(buildLabelsPrintHtml(data), { pageSize: '100mm 150mm', marginMm: 0 })
  }

  renderPickingListPdf(data: PrintPickingPayload): Promise<Buffer> {
    return this.htmlPdf.htmlToPdf(buildPickingPrintHtml(data, { timeZone: DOCUMENT_TIME_ZONE }), {
      pageSize: 'A4',
    })
  }

  renderManifestPdf(data: PrintManifestPayload): Promise<Buffer> {
    return this.htmlPdf.htmlToPdf(buildManifestPrintHtml(data, { timeZone: DOCUMENT_TIME_ZONE }), {
      pageSize: 'A4',
    })
  }

  /** Couverture QR collée devant un bordereau carrier (PDF carrier inchangé). */
  renderQrCoverSheet(data: PrintQrCoverPayload): Promise<Buffer> {
    return this.htmlPdf.htmlToPdf(buildQrCoverSheetHtml(data), { pageSize: '100mm 70mm', marginMm: 0 })
  }

  /** Fusionne plusieurs PDF en un seul document (pages séparées). */
  async mergePdfs(pdfs: Buffer[]): Promise<Buffer> {
    if (pdfs.length === 0) return Buffer.alloc(0)
    if (pdfs.length === 1) return pdfs[0]
    const { PDFDocument } = await import('pdf-lib')
    const merged = await PDFDocument.create()
    for (const buf of pdfs) {
      const src = await PDFDocument.load(buf)
      const pages = await merged.copyPages(src, src.getPageIndices())
      for (const p of pages) merged.addPage(p)
    }
    const out = await merged.save()
    return Buffer.from(out)
  }

  /** SVG inline pour impression HTML (QR / Code128). */
  async toSvg(
    bcid: 'qrcode' | 'code128',
    text: string,
    opts?: { scale?: number; height?: number; widthMm?: number },
  ): Promise<string> {
    const raw = text?.trim()
    if (!raw) return ''
    try {
      const height =
        typeof opts?.height === 'number'
          ? opts.height
          : bcid === 'code128'
            ? 10
            : undefined
      const svg = await bwipjs.toSVG({
        bcid,
        text: raw,
        scale: opts?.scale ?? (bcid === 'qrcode' ? 4 : 2),
        ...(height != null ? { height } : {}),
        includetext: false,
      })
      let out = typeof svg === 'string' ? svg : String(svg)
      if (bcid === 'qrcode' && !/\swidth=/.test(out)) {
        const mm = opts?.widthMm ?? 30
        out = out.replace(
          '<svg ',
          `<svg width="${mm}mm" height="${mm}mm" `,
        )
      }
      if (bcid === 'code128' && !/\swidth=/.test(out)) {
        out = out.replace('<svg ', '<svg width="58mm" height="12mm" ')
      }
      return out
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      this.logger.warn(`bwip ${bcid} a échoué (${raw.length} car.) : ${reason}`)
      return ''
    }
  }
}
