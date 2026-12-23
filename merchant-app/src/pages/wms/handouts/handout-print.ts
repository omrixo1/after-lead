import { buildTablePrintHtml } from '@afterlead/shared'
import { toast } from '@afterlead/ui'

import { formatAppDateTime } from '@/lib/date-format'
import type { MessageKey } from '@/lib/i18n'
import { downloadPdfBlob } from '@/lib/shipping-api'
import { templateLabelsPdf, type HandoutDetail } from '@/lib/wms-handout-api'
import { printHtmlDocument } from '@/print/run-print'

import { closeNoteText } from './handout-finish'
import { planText } from './handout-plan'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

/**
 * Signed handout slip: what the worker took, what came back, what is still missing.
 * Once closed it is the end-of-day summary: bags made, gap reason included.
 */
export function handoutSlipHtml(t: T, h: HandoutDetail, lang: string, showLocation = true): string {
  const title = t(h.status === 'CLOSED' ? 'wmsHandout.slip.titleEnd' : 'wmsHandout.slip.title', { name: h.worker.name })
  // Bags made (declared during the day + at closing), by bag model.
  const bags = new Map<string, { code: string; parcels: number }>()
  for (const b of h.batches) {
    if (b.kind !== 'PACK') continue
    const cur = bags.get(b.template.id) ?? { code: b.template.name || b.template.code, parcels: 0 }
    cur.parcels += b.parcels
    bags.set(b.template.id, cur)
  }
  const bagsText = [...bags.values()].map((b) => `${b.parcels} × ${b.code}`).join(', ')
  const gapText = h.status === 'CLOSED' && h.closeNote ? closeNoteText(t, h.closeNote) : ''
  const mixed = h.packPlanMixed ?? []
  const compositionOf = (lines: Array<{ qty: number; title: string }>) =>
    lines.map((l) => `${l.qty} ${l.title}`).join(' + ')
  return buildTablePrintHtml({
    lang,
    title,
    sections: [
      {
        title: t('wmsHandout.handed.title'),
        meta: [
          title,
          t(showLocation ? 'wmsHandout.slip.meta' : 'wmsHandout.slip.metaNoLocation', {
            warehouse: h.warehouse.name,
            date: h.shiftDate,
            shift: t(`wmsHandout.shift.${h.shift}`),
            location: h.location.code,
          }),
          bagsText ? `${t('wmsHandout.slip.parcels')}: ${bagsText}` : '',
          gapText ? `${t('wmsHandout.slip.gapReason')}: ${gapText}` : '',
          formatAppDateTime(new Date()),
        ]
          .filter(Boolean)
          .join(' · '),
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
        extra: mixed.length
          ? {
              title: t('wmsHandout.assemble.title'),
              lines: mixed.map((m) =>
                t('wmsHandout.assemble.line', {
                  n: m.parcels,
                  name: m.name,
                  composition: compositionOf(m.lines),
                }),
              ),
            }
          : undefined,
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
