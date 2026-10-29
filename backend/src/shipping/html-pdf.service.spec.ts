import { ServiceUnavailableException } from '@nestjs/common'

import { HtmlPdfService } from './html-pdf.service'

describe('HtmlPdfService', () => {
  const prev = process.env.PRINT_PDF_DISABLED

  afterEach(() => {
    if (prev === undefined) delete process.env.PRINT_PDF_DISABLED
    else process.env.PRINT_PDF_DISABLED = prev
  })

  it('refuse si PRINT_PDF_DISABLED=1', async () => {
    process.env.PRINT_PDF_DISABLED = '1'
    const svc = new HtmlPdfService()
    expect(svc.isAvailable()).toBe(false)
    await expect(svc.htmlToPdf('<html><body>x</body></html>')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    )
  })

  it('refuse un HTML vide', async () => {
    delete process.env.PRINT_PDF_DISABLED
    const svc = new HtmlPdfService()
    await expect(svc.htmlToPdf('   ')).rejects.toBeInstanceOf(ServiceUnavailableException)
  })
})
