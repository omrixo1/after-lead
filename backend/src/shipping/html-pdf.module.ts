import { Module } from '@nestjs/common'

import { HtmlPdfService } from './html-pdf.service'

/** Single HtmlPdfService (one shared Chromium) for every module that renders PDFs. */
@Module({
  providers: [HtmlPdfService],
  exports: [HtmlPdfService],
})
export class HtmlPdfModule {}
