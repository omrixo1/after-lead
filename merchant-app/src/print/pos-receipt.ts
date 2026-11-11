import { printHtmlDocument } from '@/print/run-print'
import {
  docDateTime,
  docDir,
  docLocale,
  docLtr,
  docNumberLocale,
  docText,
  type DocLocale,
} from '@afterlead/shared'
import type { PosSale } from '@/lib/pos-api'

type ReceiptLine = {
  title?: string
  quantity?: number
  unitPrice?: number
}

type ReceiptOptions = { storeName?: string; documentLocale?: DocLocale | null }

export function buildPosReceiptHtml(sale: PosSale, opts?: ReceiptOptions) {
  const loc = docLocale(opts?.documentLocale)
  const tx = (key: Parameters<typeof docText>[1]) => escapeHtml(docText(loc, key))
  const fmt = (n: number) => formatMoney(n, loc)
  const lines = (Array.isArray(sale.lines) ? sale.lines : []) as ReceiptLine[]
  const rows = lines
    .map((l) => {
      const qty = Number(l.quantity ?? 1)
      const price = Number(l.unitPrice ?? 0)
      const title = String(l.title ?? docText(loc, 'printDoc.pos.item'))
      return `<tr>
        <td>${escapeHtml(title)}</td>
        <td class="num">${qty}</td>
        <td class="num">${fmt(price)}</td>
        <td class="num">${fmt(qty * price)}</td>
      </tr>`
    })
    .join('')

  return `<!DOCTYPE html>
<html lang="${loc}" dir="${docDir(loc)}">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(sale.number ?? docText(loc, 'printDoc.pos.receipt'))}</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  * { box-sizing: border-box; }
  body {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    color: #111;
    width: 72mm;
    margin: 0 auto;
  }
  h1 { font-size: 14px; margin: 0 0 4px; text-align: center; }
  .meta { text-align: center; margin-bottom: 8px; color: #333; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 2px 0; vertical-align: top; }
  th { text-align: start; border-bottom: 1px dashed #999; }
  .num { text-align: end; white-space: nowrap; }
  .totals { margin-top: 8px; border-top: 1px dashed #999; padding-top: 6px; }
  .totals div { display: flex; justify-content: space-between; margin: 2px 0; }
  .total { font-weight: 700; font-size: 13px; }
  .foot { margin-top: 10px; text-align: center; }
</style>
</head>
<body>
  <h1>${escapeHtml(opts?.storeName || docText(loc, 'printDoc.pos.defaultStore'))}</h1>
  <div class="meta">
    <div>${escapeHtml(sale.number ?? '')}</div>
    <div>${escapeHtml(docDateTime(loc, sale.createdAt))}</div>
    <div>${escapeHtml(sale.customerName)}</div>
  </div>
  <table>
    <thead>
      <tr><th>${tx('printDoc.pos.item')}</th><th class="num">${tx('printDoc.col.qty')}</th><th class="num">${tx('printDoc.col.unitPrice')}</th><th class="num">${tx('printDoc.col.total')}</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div><span>${tx('printDoc.pos.subtotal')}</span><span>${fmt(sale.subtotal)}</span></div>
    ${sale.discountAmount > 0 ? `<div><span>${tx('printDoc.discount')}</span><span>-${fmt(sale.discountAmount)}</span></div>` : ''}
    <div class="total"><span>${tx('printDoc.col.total')}</span><span>${docLtr(`${fmt(sale.total)} TND`)}</span></div>
    <div><span>${tx('printDoc.pos.payment')}</span><span>${tx(sale.paymentMethod === 'CASH' ? 'printDoc.pos.cash' : 'printDoc.pos.other')}</span></div>
    ${sale.cashReceived != null ? `<div><span>${tx('printDoc.pos.received')}</span><span>${fmt(sale.cashReceived)}</span></div>` : ''}
    ${sale.changeDue != null && sale.changeDue > 0 ? `<div><span>${tx('printDoc.pos.change')}</span><span>${fmt(sale.changeDue)}</span></div>` : ''}
    ${sale.otherNote ? `<div><span>${tx('printDoc.pos.note')}</span><span>${escapeHtml(sale.otherNote)}</span></div>` : ''}
  </div>
  <div class="foot">${tx('printDoc.pos.thanks')}</div>
</body>
</html>`
}

export function printPosReceipt(sale: PosSale, opts?: ReceiptOptions) {
  return printHtmlDocument(buildPosReceiptHtml(sale, opts))
}

function formatMoney(n: number, locale: DocLocale) {
  return new Intl.NumberFormat(docNumberLocale(locale), {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(Number(n) || 0)
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
