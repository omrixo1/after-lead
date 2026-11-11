import { getAppLocale, translate } from '@/lib/i18n'
import { printHtmlDocument, type PrintJobResult } from '@/print/run-print'

export { buildLotLabelHtml } from '@afterlead/shared'

/** Impression étiquette lot via le pipeline iframe (pas window.open). */
export async function printLotLabelHtml(
  html: string,
  opts?: { pageCount?: number; onAfterPrint?: () => void },
): Promise<PrintJobResult> {
  const pages = opts?.pageCount ?? (html.match(/class="sheet/g) || []).length
  if (pages <= 0) {
    return printHtmlDocument(html, {
      expectedPages: 0,
      toastMessage: null,
    })
  }
  return printHtmlDocument(html, {
    expectedPages: pages,
    pageSelector: '.sheet',
    toastMessage: translate(getAppLocale(), 'shippingUi.print.lotLabels', { count: pages }),
    onAfterPrint: opts?.onAfterPrint,
  })
}
