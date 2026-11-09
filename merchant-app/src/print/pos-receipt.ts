import { printHtmlDocument } from '@/print/run-print'
import type { PosSale } from '@/lib/pos-api'

type ReceiptLine = {
  title?: string
  quantity?: number
  unitPrice?: number
}

export function buildPosReceiptHtml(sale: PosSale, opts?: { storeName?: string }) {
  const lines = (Array.isArray(sale.lines) ? sale.lines : []) as ReceiptLine[]
  const rows = lines
    .map((l) => {
      const qty = Number(l.quantity ?? 1)
      const price = Number(l.unitPrice ?? 0)
      const title = String(l.title ?? 'Article')
      return `<tr>
        <td>${escapeHtml(title)}</td>
        <td class="num">${qty}</td>
        <td class="num">${fmt(price)}</td>
        <td class="num">${fmt(qty * price)}</td>
      </tr>`
    })
    .join('')

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(sale.number ?? 'Ticket')}</title>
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
  th { text-align: left; border-bottom: 1px dashed #999; }
  .num { text-align: right; white-space: nowrap; }
  .totals { margin-top: 8px; border-top: 1px dashed #999; padding-top: 6px; }
  .totals div { display: flex; justify-content: space-between; margin: 2px 0; }
  .total { font-weight: 700; font-size: 13px; }
  .foot { margin-top: 10px; text-align: center; }
</style>
</head>
<body>
  <h1>${escapeHtml(opts?.storeName || 'Point de vente')}</h1>
  <div class="meta">
    <div>${escapeHtml(sale.number ?? '')}</div>
    <div>${escapeHtml(new Date(sale.createdAt).toLocaleString('fr-TN'))}</div>
    <div>${escapeHtml(sale.customerName)}</div>
  </div>
  <table>
    <thead>
      <tr><th>Article</th><th class="num">Qté</th><th class="num">P.U.</th><th class="num">Total</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div><span>Sous-total</span><span>${fmt(sale.subtotal)}</span></div>
    ${sale.discountAmount > 0 ? `<div><span>Remise</span><span>-${fmt(sale.discountAmount)}</span></div>` : ''}
    <div class="total"><span>Total</span><span>${fmt(sale.total)} TND</span></div>
    <div><span>Paiement</span><span>${escapeHtml(sale.paymentMethod === 'CASH' ? 'Espèces' : 'Autre')}</span></div>
    ${sale.cashReceived != null ? `<div><span>Reçu</span><span>${fmt(sale.cashReceived)}</span></div>` : ''}
    ${sale.changeDue != null && sale.changeDue > 0 ? `<div><span>Monnaie</span><span>${fmt(sale.changeDue)}</span></div>` : ''}
    ${sale.otherNote ? `<div><span>Note</span><span>${escapeHtml(sale.otherNote)}</span></div>` : ''}
  </div>
  <div class="foot">Merci de votre visite</div>
</body>
</html>`
}

export function printPosReceipt(sale: PosSale, opts?: { storeName?: string }) {
  return printHtmlDocument(buildPosReceiptHtml(sale, opts))
}

const moneyFmt = new Intl.NumberFormat('fr-TN', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})

function fmt(n: number) {
  return moneyFmt.format(Number(n) || 0)
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
