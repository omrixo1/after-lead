import { buildTablePrintHtml } from '@afterlead/shared'
import { toast } from '@afterlead/ui'

import { formatAppDateTime } from '@/lib/date-format'
import type { MessageKey } from '@/lib/i18n'
import { downloadPdfBlob } from '@/lib/shipping-api'
import { templateLabelsPdf, type HandoutDetail } from '@/lib/wms-handout-api'
import { printHtmlDocument } from '@/print/run-print'

import { planText } from './handout-plan'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

/** Signed handout slip: what the worker took, what came back, what is still missing. */
export function handoutSlipHtml(t: T, h: HandoutDetail, lang: string, showLocation = true): string {
  return buildTablePrintHtml({
    lang,
    title: t('wmsHandout.slip.title', { name: h.worker.name }),
    sections: [
      {
        title: t('wmsHandout.slip.title', { name: h.worker.name }),
        meta: `${t(showLocation ? 'wmsHandout.slip.meta' : 'wmsHandout.slip.metaNoLocation', {
          warehouse: h.warehouse.name,
          date: h.shiftDate,
          shift: t(`wmsHandout.shift.${h.shift}`),
          location: h.location.code,
        })} · ${formatAppDateTime(new Date())}`,
        kpis: [
          [t('wmsHandout.col.taken'), h.totals.taken],
          [t('wmsHandout.col.prepacked'), h.totals.prepacked],
          [t('wmsHandout.col.returnedGood'), h.totals.returnedGood],
          [t('wmsHandout.col.returnedDamaged'), h.totals.returnedDamaged],
          [t('wmsHandout.col.gap'), h.totals.held + h.totals.lost],
        ],
        table: {
          headers: [
            t('wmsHandout.col.product'),
            'SKU',
            t('wmsHandout.col.plan'),
            t('wmsHandout.col.taken'),
            t('wmsHandout.col.prepacked'),
            t('wmsHandout.col.returnedGood'),
            t('wmsHandout.col.returnedDamaged'),
            t('wmsHandout.col.gap'),
          ],
          rows: h.lines.map((l) => [
            l.variant?.title ?? l.variantId,
            l.variant?.sku ?? '',
            // Instruction for the packer: bags per format + loose remainder (older handouts: a single pack format).
            planText(t, l) ||
              (l.packAs == null ? '' : l.packAs === 1 ? t('wmsHandout.bag.unit') : t('wmsHandout.bag.pack', { n: l.packAs })),
            l.taken,
            l.prepacked,
            l.returnedGood,
            l.returnedDamaged,
            l.held + l.lost,
          ]),
          numericFrom: 3,
          alertColumn: 7,
        },
        signatures: [t('wmsHandout.slip.signWorker'), t('wmsHandout.slip.signManager')],
      },
    ],
  })
}

export async function printHandoutSlip(t: T, h: HandoutDetail, lang: string, showLocation = true) {
  const res = await printHtmlDocument(handoutSlipHtml(t, h, lang, showLocation), {
    toastMessage: null,
    expectedPages: 1,
    pageSelector: '.sheet',
  })
  if (!res.printed && !res.openedPreview && res.error) toast.error(res.error)
}

/** One 50×30 label per parcel: template barcode + contents (server-rendered PDF). */
export async function printTemplateLabels(token: string, templateId: string, code: string, count: number) {
  const blob = await templateLabelsPdf(token, templateId, count)
  downloadPdfBlob(blob, `colis-prets-${code}.pdf`)
}
