import { Module } from '@nestjs/common'

import { HtmlPdfService } from './html-pdf.service'
import { LabelPdfService } from './label-pdf.service'
import { LegacyPdfService } from './legacy-pdf.service'
import { PrintHealthService } from './print-health.service'

/** Server-side PDFs: one HtmlPdfService (one shared Chromium) for every module that renders PDFs. */
@Module({
  providers: [HtmlPdfService, LegacyPdfService, LabelPdfService, PrintHealthService],
  exports: [HtmlPdfService, LegacyPdfService, LabelPdfService, PrintHealthService],
})
export class PdfModule {}
