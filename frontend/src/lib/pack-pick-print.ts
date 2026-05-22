import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import { deliveryCompanyDisplayName } from '@/lib/fulfillment-partner-labels'
import { codDeliveryTypeUiLabel } from '@/lib/cod-delivery-ui-labels'
import type { PackPickOrder } from '@/lib/pack-pick-api'

const ERP_BRAND_NAME = 'After Lead'

export type PackPickPrintContext = {
  /** Nom affiché en en-tête (défaut : After Lead). */
  brandName?: string
  fulfillmentSettings?: FulfillmentAppSettings | null
}

function orderNumber(row: PackPickOrder) {
  return row.order.sourceOrderNumber || row.order.sourceOrderId || row.order.id
}

function lineItemsLabel(raw: unknown): string {
  if (!Array.isArray(raw) || raw.length === 0) return '—'
  const first = raw[0] as Record<string, unknown>
  const title = String(first.title ?? first.name ?? 'Produit')
  const quantity = Number(first.quantity ?? 1)
  const extra = raw.length - 1
  return `${title}${Number.isFinite(quantity) ? ` x${quantity}` : ''}${extra > 0 ? ` +${extra}` : ''}`
}

function lineItems(raw: unknown): Array<{ ref: string; title: string; quantity: number; unitPrice: number; amount: number }> {
  if (!Array.isArray(raw)) return []
  return raw.map((item, index) => {
    const o = item as Record<string, unknown>
    const quantity = Number(o.quantity ?? 1)
    const unitPrice = Number(o.price ?? o.unit_price ?? 0)
    return {
      ref: String(o.sku ?? o.variant_id ?? o.id ?? `L${index + 1}`),
      title: String(o.title ?? o.name ?? 'Produit'),
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
      amount: Number.isFinite(quantity * unitPrice) ? quantity * unitPrice : 0,
    }
  })
}

function addressLines(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object') return []
  const o = raw as Record<string, unknown>
  const lines: string[] = []
  const name = [o.first_name, o.last_name].filter((v) => typeof v === 'string' && v.trim()).join(' ')
  if (name) lines.push(name)
  if (typeof o.name === 'string' && o.name.trim()) lines.push(o.name.trim())
  if (typeof o.address1 === 'string' && o.address1.trim()) lines.push(o.address1.trim())
  if (typeof o.address2 === 'string' && o.address2.trim()) lines.push(o.address2.trim())
  const cityLine = [o.zip, o.city].filter((v) => typeof v === 'string' && v.trim()).join(' ')
  if (cityLine) lines.push(cityLine)
  const region = [o.province, o.country].filter((v) => typeof v === 'string' && v.trim()).join(', ')
  if (region) lines.push(region)
  return lines
}

function fieldFromAddress(raw: unknown, key: string): string {
  if (!raw || typeof raw !== 'object') return ''
  const value = (raw as Record<string, unknown>)[key]
  return typeof value === 'string' ? value.trim() : ''
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function formatMoney(amount: number, currency: string): string {
  if (!Number.isFinite(amount)) return '—'
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: currency || 'TND' }).format(amount)
  } catch {
    return `${amount.toFixed(3)} ${currency}`
  }
}

function formatDateShort(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' }).format(d)
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? '—'
    : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(d)
}

function deliveryCompanyLabel(
  row: PackPickOrder,
  settings: FulfillmentAppSettings | null | undefined,
): string {
  if (row.carrierName?.trim()) return row.carrierName.trim()
  if (row.fulfillmentType === 'LIVRAISON_INTERNE') {
    if (row.assignedDriverName?.trim()) return `Livreur — ${row.assignedDriverName.trim()}`
    return settings?.deliveryCompanyPartner?.trim() || 'Livraison interne'
  }
  return deliveryCompanyDisplayName(settings?.deliveryCompanyPartner)
}

function availabilityLabel(
  row: PackPickOrder,
  settings: FulfillmentAppSettings | null | undefined,
): string {
  const cod = row.codConfirmation
  if (!cod) return '—'
  const parts: string[] = []
  if (cod.deliveryType === 'internal' || cod.deliveryType === 'shipper') {
    parts.push(codDeliveryTypeUiLabel(cod.deliveryType, settings, row.fulfillmentType))
  } else if (cod.deliveryType?.trim()) {
    parts.push(cod.deliveryType.trim())
  }
  if (cod.deliveryAvailableFrom || cod.deliveryAvailableTo) {
    const from = cod.deliveryAvailableFrom ? formatDateShort(cod.deliveryAvailableFrom) : ''
    const to = cod.deliveryAvailableTo ? formatDateShort(cod.deliveryAvailableTo) : ''
    if (from && to) parts.push(`${from} → ${to}`)
    else if (from) parts.push(`À partir du ${from}`)
    else if (to) parts.push(`Jusqu'au ${to}`)
  } else if (cod.scheduledDeliveryAt) {
    parts.push(formatDateTime(cod.scheduledDeliveryAt))
  }
  if (cod.deliveryAvailableNote?.trim()) parts.push(cod.deliveryAvailableNote.trim())
  return parts.length ? parts.join(' · ') : cod.status || '—'
}

function buildPackPickPurchaseOrderHtml(row: PackPickOrder, context?: PackPickPrintContext): string {
  const brandName = context?.brandName?.trim() || ERP_BRAND_NAME
  const settings = context?.fulfillmentSettings ?? null

  const number = orderNumber(row)
  const customer = row.order.customerName?.trim() || '—'
  const phone =
    row.order.customerPhone?.trim() || fieldFromAddress(row.order.shippingAddress, 'phone') || '—'
  const email = fieldFromAddress(row.order.shippingAddress, 'email') || '—'
  const shipLines = addressLines(row.order.shippingAddress)
  const addressHtml = shipLines.length
    ? shipLines.map((l) => `<span class="addr-line">${escapeHtml(l)}</span>`).join('')
    : '<span class="muted">—</span>'
  const carrier = deliveryCompanyLabel(row, settings)
  const rows = lineItems(row.order.lineItems)
  const total = Number(row.order.totalPrice ?? 0)
  const currency = row.order.currency || 'TND'
  const printDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date())
  const availability = availabilityLabel(row, settings)
  const tracking = row.trackingNumber?.trim() || '—'

  const orderRows = rows.length
    ? rows
        .map(
          (item) => `
            <tr>
              <td class="ref">${escapeHtml(item.ref)}</td>
              <td>${escapeHtml(item.title)}</td>
              <td class="num">${item.quantity}</td>
              <td class="num">${item.unitPrice ? item.unitPrice.toFixed(3) : '—'}</td>
              <td class="num">${item.amount ? item.amount.toFixed(3) : '—'}</td>
            </tr>
          `,
        )
        .join('')
    : `<tr><td class="ref">—</td><td>${escapeHtml(lineItemsLabel(row.order.lineItems))}</td><td class="num">1</td><td class="num">—</td><td class="num">${total.toFixed(3)}</td></tr>`

  return `<!doctype html>
  <html lang="fr">
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(brandName)} — Bon de commande ${escapeHtml(number)}</title>
      <style>
        @font-face {
          font-family: 'ABC Favorit';
          font-style: normal;
          font-weight: 500;
          font-display: swap;
          src: url('/fonts/ABCFavorit-Medium.woff2') format('woff2'),
               url('/fonts/ABCFavorit-Medium.woff') format('woff');
        }
        @page { size: A4; margin: 14mm; }
        * { box-sizing: border-box; }
        body {
          font-family: 'Nunito', system-ui, -apple-system, 'Segoe UI', sans-serif;
          color: #1f2937;
          margin: 0;
          font-size: 13px;
          line-height: 1.45;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .page { max-width: 760px; margin: 0 auto; padding: 8px 4px 24px; }
        .print-actions { display: flex; justify-content: flex-end; margin-bottom: 12px; }
        .print-actions button {
          border: 1px solid #1f2937;
          background: #1f2937;
          color: #fff;
          padding: 8px 14px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .doc-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 20px;
          padding-bottom: 18px;
          margin-bottom: 20px;
          border-bottom: 2px solid #1f2937;
        }
        .brand-block { min-width: 0; }
        .brand-name {
          font-family: 'ABC Favorit', 'Nunito', system-ui, sans-serif;
          font-size: 26px;
          font-weight: 500;
          letter-spacing: -0.02em;
          color: #121212;
          margin: 0 0 4px;
          line-height: 1.1;
        }
        .doc-ref { text-align: right; flex-shrink: 0; }
        .doc-ref .doc-type {
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: #6b7280;
          margin: 0 0 6px;
        }
        .doc-ref .order-no {
          font-family: ui-monospace, monospace;
          font-size: 22px;
          font-weight: 700;
          color: #1f2937;
          margin: 0 0 4px;
        }
        .doc-ref .print-date { font-size: 12px; color: #6b7280; margin: 0; }
        h2.section-title {
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: #6b7280;
          margin: 0 0 8px;
        }
        .grid-2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px 24px;
          margin-bottom: 20px;
        }
        .info-card {
          border: 1px solid #e5e7eb;
          border-radius: 10px;
          padding: 12px 14px;
          background: #fafafa;
        }
        .info-card p { margin: 0 0 6px; }
        .info-card p:last-child { margin-bottom: 0; }
        .info-card strong { color: #374151; font-weight: 600; }
        .addr-line { display: block; }
        .muted { color: #6b7280; }
        table.data {
          width: 100%;
          border-collapse: collapse;
          margin: 0 0 16px;
        }
        table.data th,
        table.data td {
          border: 1px solid #d1d5db;
          padding: 8px 10px;
          vertical-align: top;
        }
        table.data thead th {
          background: #1f2937;
          color: #fff;
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        table.data tbody tr:nth-child(even) { background: #f9fafb; }
        table.data .ref { font-family: ui-monospace, monospace; font-size: 11px; }
        .num { text-align: right; white-space: nowrap; tabular-nums: true; font-variant-numeric: tabular-nums; }
        table.totals {
          width: 52%;
          margin-left: auto;
          border-collapse: collapse;
        }
        table.totals td {
          border: 1px solid #d1d5db;
          padding: 8px 12px;
        }
        table.totals tr:last-child td {
          background: #1f2937;
          color: #fff;
          font-weight: 700;
        }
        table.totals tr:last-child .num { font-size: 15px; }
        .doc-footer {
          margin-top: 28px;
          padding-top: 14px;
          border-top: 1px solid #e5e7eb;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          font-size: 10px;
          color: #9ca3af;
        }
        .doc-footer .footer-brand {
          font-family: 'ABC Favorit', 'Nunito', system-ui, sans-serif;
          font-size: 12px;
          color: #6b7280;
          font-weight: 500;
        }
        @media print {
          .print-actions { display: none; }
          body { font-size: 12px; }
        }
      </style>
    </head>
    <body>
      <div class="page">
        <div class="print-actions"><button type="button" onclick="window.print()">Imprimer</button></div>

        <header class="doc-header">
          <div class="brand-block">
            <p class="brand-name">${escapeHtml(brandName)}</p>
          </div>
          <div class="doc-ref">
            <p class="doc-type">Bon de commande</p>
            <p class="order-no">N° ${escapeHtml(number)}</p>
            <p class="print-date">Émis le ${escapeHtml(printDate)}</p>
          </div>
        </header>

        <div class="grid-2">
          <section>
            <h2 class="section-title">Client & livraison</h2>
            <div class="info-card">
              <p><strong>Nom :</strong> ${escapeHtml(customer)}</p>
              <p><strong>Téléphone :</strong> ${escapeHtml(phone)}</p>
              <p><strong>E-mail :</strong> ${escapeHtml(email)}</p>
              <p><strong>Adresse :</strong></p>
              <div class="addr-block">${addressHtml}</div>
            </div>
          </section>
          <section>
            <h2 class="section-title">Logistique</h2>
            <div class="info-card">
              <p><strong>Société de livraison :</strong> ${escapeHtml(carrier)}</p>
              <p><strong>Tracking :</strong> ${escapeHtml(tracking)}</p>
              <p><strong>Disponibilité :</strong> ${escapeHtml(availability)}</p>
              <p><strong>Date commande :</strong> ${escapeHtml(formatDateShort(row.order.firstSeenAt))}</p>
              ${row.packedByName ? `<p><strong>Emballé par :</strong> ${escapeHtml(row.packedByName)}</p>` : ''}
            </div>
          </section>
        </div>

        <h2 class="section-title">Articles commandés</h2>
        <table class="data">
          <thead>
            <tr>
              <th>Réf.</th>
              <th>Produit</th>
              <th class="num">Qté</th>
              <th class="num">Prix unit.</th>
              <th class="num">Montant</th>
            </tr>
          </thead>
          <tbody>${orderRows}</tbody>
        </table>

        <table class="totals">
          <tr><td><strong>Total HT</strong></td><td class="num">${total.toFixed(3)}</td></tr>
          <tr><td><strong>TVA</strong></td><td class="num">0 %</td></tr>
          <tr><td><strong>Total TTC</strong></td><td class="num">${escapeHtml(formatMoney(total, currency))}</td></tr>
        </table>

        <footer class="doc-footer">
          <span class="footer-brand">${escapeHtml(brandName)}</span>
          <span>Émis le ${escapeHtml(printDate)}</span>
        </footer>
      </div>
    </body>
  </html>`
}

function extractHtmlBodyContent(fullHtml: string): string {
  const match = fullHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i)
  return match ? match[1].trim() : fullHtml
}

function extractHtmlHeadContent(fullHtml: string): string {
  const match = fullHtml.match(/<head[^>]*>([\s\S]*)<\/head>/i)
  return match ? match[1].trim() : ''
}

/** Impression groupée : une fenêtre, une page par bon (saut de page CSS). */
export function printPackPickPurchaseOrders(
  rows: PackPickOrder[],
  context?: PackPickPrintContext,
) {
  if (rows.length === 0) return
  if (rows.length === 1) {
    printPackPickPurchaseOrder(rows[0], context)
    return
  }
  const firstHtml = buildPackPickPurchaseOrderHtml(rows[0], context)
  const head = extractHtmlHeadContent(firstHtml)
  const pages = rows
    .map((row, index) => {
      const body = extractHtmlBodyContent(buildPackPickPurchaseOrderHtml(row, context))
      const breakStyle =
        index < rows.length - 1 ? ' style="page-break-after: always; break-after: page;"' : ''
      return `<div class="pack-pick-print-page"${breakStyle}>${body}</div>`
    })
    .join('\n')
  const combined = `<!doctype html>
<html lang="fr">
<head>
${head}
<style>
  .pack-pick-print-page { margin: 0; }
  @media print {
    .pack-pick-print-page { page-break-after: always; break-after: page; }
    .pack-pick-print-page:last-child { page-break-after: auto; break-after: auto; }
  }
</style>
</head>
<body>
${pages}
</body>
</html>`
  const w = window.open('', '_blank', 'width=900,height=1100')
  if (!w) return
  w.opener = null
  w.document.open()
  w.document.write(combined)
  w.document.close()
  w.focus()
}

export function printPackPickPurchaseOrder(row: PackPickOrder, context?: PackPickPrintContext) {
  const html = buildPackPickPurchaseOrderHtml(row, context)
  const w = window.open('', '_blank', 'width=900,height=1100')
  if (!w) return
  w.opener = null
  w.document.open()
  w.document.write(html)
  w.document.close()
  w.focus()
}
