import type { LotPrintData } from '@/lib/shipping-lots-api'
import { getAppLocale, translate } from '@/lib/i18n'
import { printHtmlDocument, type PrintJobResult } from '@/print/run-print'
import { docDir, docGovernorate, docLocale, docLtr, docText } from '@/print/doc-i18n'

function esc(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Étiquette lot 100×150 mm — SVG QR inline (jamais d’URL externe). */
export function buildLotLabelHtml(data: LotPrintData): string {
  const loc = docLocale(data.documentLocale)
  const tx = (key: Parameters<typeof docText>[1], vars?: Record<string, string | number>) =>
    esc(docText(loc, key, vars))
  const carrierName = data.hasCarrier === false ? docText(loc, 'printDoc.lot.noCarrier') : data.carrierName
  const pages = data.pages.length
    ? data.pages
    : [
        {
          boxIndex: 1,
          boxCount: 1,
          continuation: 1,
          continuationTotal: 1,
          orders: [],
        },
      ]

  const qrSvg = data.qrSvg?.trim() || ''

  const sheets = pages
    .map((page, pageIdx) => {
      const carton =
        page.boxCount > 1
          ? tx('printDoc.lot.box', { index: page.boxIndex, count: page.boxCount })
          : tx('printDoc.lot.single')
      const cont =
        page.continuationTotal > 1
          ? ` · ${tx('printDoc.lot.continuation', { index: page.continuation, count: page.continuationTotal })}`
          : ''
      const rows = page.orders
        .map(
          (o) =>
            `<tr><td>${esc(o.ref)}</td><td>${esc(docGovernorate(loc, o.shippingGov) || '—')}</td><td class="num">${o.total.toFixed(3)}</td></tr>`,
        )
        .join('')
      const showQr = pageIdx === 0 || page.continuation === 1
      const qrBlock =
        showQr && qrSvg
          ? `<div class="qr"><span class="svg-wrap">${qrSvg}</span></div>`
          : showQr
            ? `<div class="qr qr-ph">QR</div>`
            : ''
      const isLast = pageIdx === pages.length - 1
      return `
      <section class="sheet${isLast ? ' sheet-last' : ''}">
        <header>
          <div class="brand">AFTER LEAD · LOT</div>
          <div class="ref">${esc(data.ref)}</div>
          <div class="meta">${carton}${cont}</div>
        </header>
        ${qrBlock}
        <div class="info">
          <div><strong>${esc(carrierName)}</strong></div>
          <div>${esc(data.warehouseName || '—')}</div>
          <div>${tx('printDoc.lot.summary', { date: data.dateLabel, count: data.parcelsCount, amount: docLtr(`${data.totalCod.toFixed(3)} ${data.currency}`) })}</div>
        </div>
        <table>
          <thead><tr><th>${tx('printDoc.col.ref')}</th><th>${tx('printDoc.col.governorateShort')}</th><th>${tx('printDoc.col.cod')}</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="3">—</td></tr>'}</tbody>
        </table>
      </section>`
    })
    .join('\n')

  return `<!DOCTYPE html>
<html lang="${loc}" dir="${docDir(loc)}">
<head>
<meta charset="utf-8" />
<title>${esc(data.ref)}</title>
<style>
  @page { size: 100mm 150mm; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; background: #fff; color: #111;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .sheet {
    width: 100mm; height: 150mm; max-width: 100mm; max-height: 150mm;
    padding: 4mm 5mm; overflow: hidden;
    page-break-after: always; break-after: page;
  }
  .sheet-last, .sheet:last-child { page-break-after: auto; break-after: auto; }
  .brand { font-size: 9px; letter-spacing: 0.08em; color: #666; }
  .ref { font-size: 22px; font-weight: 700; margin-top: 2mm; }
  .meta { font-size: 11px; color: #333; margin-top: 1mm; }
  .qr { display: flex; justify-content: center; margin: 3mm 0; }
  .qr .svg-wrap svg, .qr svg { width: 32mm !important; height: 32mm !important; display: block; }
  .qr-ph {
    width: 32mm; height: 32mm; border: 1pt solid #111;
    display: flex; align-items: center; justify-content: center; font-size: 10pt;
  }
  .info { font-size: 11px; line-height: 1.35; margin-bottom: 2mm; }
  table { width: 100%; border-collapse: collapse; font-size: 9px; }
  th, td { border-bottom: 1px solid #ddd; padding: 1.2mm 0; text-align: start; }
  th { color: #666; font-weight: 600; }
  td.num { text-align: end; font-variant-numeric: tabular-nums; }
  .svg-wrap { display: inline-block; line-height: 0; }
</style>
</head>
<body>${sheets}</body>
</html>`
}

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
