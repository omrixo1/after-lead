import { Module } from '@nestjs/common'

import { HtmlPdfService } from './html-pdf.service'
import { LabelPdfService } from './label-pdf.service'
import { LegacyPdfService } from './legacy-pdf.service'

/** Server-side PDFs: one HtmlPdfService (one shared Chromium) for every module that renders PDFs. */
@Module({
  providers: [HtmlPdfService, LegacyPdfService, LabelPdfService],
  exports: [HtmlPdfService, LegacyPdfService, LabelPdfService],
})
export class PdfModule {}
