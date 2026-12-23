import type {
  PrintLabelRow,
  PrintLabelsPayload,
  PrintLotLabelPayload,
  PrintManifestPayload,
  PrintPickingAggregatedRow,
  PrintPickingLocation,
  PrintPickingPayload,
  PrintQrCoverPayload,
  PrintRenderOptions,
} from './print-doc-types.js'
import {
  docDate,
  docDateTime,
  docGovernorate,
  docDir,
  docLocale,
  docLtr,
  docNumberLocale,
  docText,
  type DocLocale,
} from './print-doc-i18n.js'
import { carrierAddressLine } from './carrier-address.js'

/** Échappe le texte pour HTML (pas les SVG inline). */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Format téléphone TN : 58561947 → "58 561 947" */
export function formatLabelPhone(raw: string | null | undefined): string {
  if (!raw?.trim()) return ''
  const d = raw.replace(/\D/g, '')
  const local = d.startsWith('216') ? d.slice(3) : d
  if (local.length === 8) {
    return `${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`
  }
  return raw.trim()
}

function formatMoney(n: number, decimals: number, locale: DocLocale): string {
  try {
    return new Intl.NumberFormat(docNumberLocale(locale), {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(n)
  } catch {
    return n.toFixed(decimals)
  }
}

function money0(n: number, locale: DocLocale): string {
  return docLtr(formatMoney(n, 0, locale))
}

function bidi(inner: string, tag = 'div', className?: string): string {
  const cls = className ? ` class="${className}"` : ''
  return `<${tag}${cls} dir="auto" style="unicode-bidi:plaintext">${inner}</${tag}>`
}

/**
 * Label = the classic « Bon de livraison » (100×150 mm): carrier bar, codes, delivery-note box, sender | client, lines,
 * totals, amount to collect, pack size. Readability rules: client name 10 pt, phone 14 pt, address 9 pt (all bold);
 * sender 7.5 pt; tables 8 pt; nothing below 7 pt. Sizes are in pt / mm so the page prints exactly as shown.
 */
export const LABEL_MIN_FONT_PT = 7

/** Page of each label format (see `LabelFormat`): size, labels per page and the scale that fits a label in its cell. */
export function labelPageSpec(format: PrintLabelsPayload['labelFormat'] | undefined): {
  page: string
  perPage: number
  zoom: number
} {
  if (format === 'A4_4') return { page: 'A4', perPage: 4, zoom: 0.985 }
  if (format === 'A4_1') return { page: '105mm 148mm', perPage: 1, zoom: 0.985 }
  // ZPL is Intigo-only raw; After Lead PDF falls back to 100×150 mm.
  return { page: '100mm 150mm', perPage: 1, zoom: 1 }
}

export function labelPrintCss(format?: PrintLabelsPayload['labelFormat']): string {
  const { page, zoom } = labelPageSpec(format)
  const sheet = format === 'A4_4'
  return `
  @page { size: ${page}; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    color: #000;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial,
      'Noto Sans Arabic', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .label {
    width: 100mm;
    height: 149.8mm;
    padding: 2.5mm;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 1mm;
    zoom: ${zoom};
    ${sheet ? '' : 'page-break-after: always; break-after: page;'}
  }
  ${sheet ? '' : '.label:last-child { page-break-after: auto; break-after: auto; }'}
  ${
    sheet
      ? `.sheet {
    width: 210mm; height: 296.5mm; display: grid;
    grid-template-columns: 105mm 105mm; grid-template-rows: 148.25mm 148.25mm;
    page-break-after: always; break-after: page; overflow: hidden;
  }
  .sheet:last-child { page-break-after: auto; break-after: auto; }
  .cell { display: flex; align-items: center; justify-content: center; outline: 0.3pt dashed #888; outline-offset: -0.3pt; overflow: hidden; }`
      : ''
  }
  .svg-wrap { display: inline-block; line-height: 0; max-width: 100%; }
  .carrier-banner {
    display: flex; align-items: center; justify-content: center; gap: 3mm; flex-shrink: 0;
    background: #000 !important; color: #fff !important; padding: 1.4mm 2mm;
    font-weight: 800; font-size: 15pt; line-height: 1.05; letter-spacing: 0.5pt; text-transform: uppercase;
    overflow-wrap: anywhere; text-align: center;
  }
  .carrier-banner img { max-height: 7mm; max-width: 24mm; display: block; background: #fff; padding: 0.4mm; }
  .top-codes {
    display: grid; grid-template-columns: 26mm minmax(0, 1fr); gap: 1.5mm; align-items: center; flex-shrink: 0;
    border: 1.2pt solid #000; padding: 1mm;
  }
  .qr-cell { width: 25mm; height: 25mm; overflow: hidden; }
  .qr-cell svg { width: 25mm !important; height: 25mm !important; display: block; }
  .qr-ph { width: 25mm; height: 25mm; border: 1pt solid #000; display: flex; align-items: center; justify-content: center; font-size: 8pt; }
  .bc-cell { display: flex; flex-direction: column; align-items: center; min-width: 0; overflow: hidden; }
  .bc-cell svg { display: block; max-width: 100%; }
  .bc-code { font-size: 13pt; font-weight: 800; letter-spacing: 1pt; line-height: 1.1; margin-top: 0.6mm; }
  .trk { font-size: 7pt; font-weight: 600; line-height: 1.1; overflow-wrap: anywhere; text-align: center; }
  .cut-line { border-top: 1pt dashed #000; flex-shrink: 0; }
  .header-box { border: 1.2pt solid #000; padding: 1mm 1.5mm; flex-shrink: 0; min-width: 0; }
  .bon-title { font-weight: 800; font-size: 10pt; line-height: 1.15; overflow-wrap: break-word; }
  .bon-meta { display: flex; justify-content: space-between; gap: 1.5mm; font-weight: 700; font-size: 8pt; margin-top: 0.4mm; min-width: 0; }
  .bon-meta .livreur { text-align: end; overflow-wrap: break-word; }
  .party-table, .lines-table { width: 100%; max-width: 100%; border-collapse: collapse; table-layout: fixed; flex-shrink: 0; }
  .party-table th, .party-table td, .lines-table th, .lines-table td {
    border: 1pt solid #000; padding: 0.8mm 1.2mm; vertical-align: top; overflow-wrap: break-word;
  }
  .party-table th, .lines-table th { font-size: 7.5pt; font-weight: 700; text-align: center; background: #fff; }
  .party-table th { width: 50%; }
  .party-cell { font-size: 7.5pt; line-height: 1.25; }
  .party-name { font-weight: 700; }
  .client-name { font-weight: 800; font-size: 10pt; line-height: 1.15; overflow-wrap: anywhere; }
  .client-phone { font-weight: 800; font-size: 14pt; line-height: 1.1; margin: 0.5mm 0; }
  .client-addr { font-weight: 700; font-size: 9pt; line-height: 1.2; overflow-wrap: anywhere; }
  .lines-table { font-size: 8pt; }
  .lines-table col.col-qty { width: 10mm; }
  .lines-table col.col-des { width: auto; }
  .lines-table col.col-pu { width: 18mm; }
  .lines-table col.col-tot { width: 20mm; }
  .des-cell { text-align: start; line-height: 1.2; }
  .label.dense { gap: 0.5mm; }
  .lines-table.dense th, .lines-table.dense td { padding-top: 0.45mm; padding-bottom: 0.45mm; }
  .lines-table.dense .des-clamp { -webkit-line-clamp: 1; }
  .des-clamp { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
  .num-cell { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .qty-black { background: #000 !important; color: #fff !important; font-weight: 800; font-size: 10pt; text-align: center; }
  .qty-black span { color: #fff !important; }
  .qty-plain { background: #fff !important; color: #000 !important; font-weight: 700; text-align: center; }
  .vat-row {
    display: grid; grid-template-columns: repeat(3, 1fr); font-size: 8pt; font-weight: 700; border: 1pt solid #000;
    flex-shrink: 0; min-width: 0;
  }
  .vat-row > span { padding: 0.9mm 1.2mm; text-align: center; white-space: nowrap; }
  .vat-row > span + span { border-inline-start: 1pt solid #000; }
  .vat-row.ttc-only { grid-template-columns: 1fr; }
  .pay-bar {
    background: #000 !important; color: #fff !important; font-weight: 800; font-size: 14pt; line-height: 1.1;
    text-align: center; padding: 1.8mm 1mm; flex-shrink: 0;
  }
  .pack-row { display: flex; align-items: center; justify-content: space-between; gap: 2mm; flex-shrink: 0; }
  .pack { font-weight: 800; font-size: 14pt; line-height: 1.1; }
  .open-row { font-size: 8pt; font-weight: 700; text-align: end; line-height: 1.2; }
  .remark { font-size: 8pt; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; flex-shrink: 0; }
  .logo { max-height: 8mm; max-width: 28mm; display: block; margin-bottom: 0.5mm; }
  .footer { font-size: 7pt; text-align: center; color: #000; border-top: 0.5pt solid #000; padding-top: 0.5mm; flex-shrink: 0; }
  bdi { unicode-bidi: isolate; }
`
}

/** @deprecated kept for imports; the 100×150 mm thermal layout. */
export const LABEL_PRINT_CSS = labelPrintCss('A6_THERMAL')

export const PICKING_PRINT_CSS = `
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; background: #fff; color: #000;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial,
      'Noto Sans Arabic', sans-serif;
    font-size: 10pt; line-height: 1.35;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .doc { padding: 8mm 10mm; }
  h1 { font-size: 16pt; margin: 0 0 4mm; }
  .meta { font-size: 10pt; margin-bottom: 6mm; }
  h2 { font-size: 12pt; margin: 5mm 0 2mm; }
  .order {
    display: flex; gap: 4mm; page-break-inside: avoid; margin-bottom: 4mm;
    border-bottom: 1pt solid #000; padding-bottom: 3mm;
  }
  .order-ref { font-weight: 700; }
  .qr svg { width: 14mm; height: 14mm; display: block; }
  ul { margin: 0; padding-inline-start: 4mm; }
`

/**
 * Numbers / phones inside right-to-left text are isolated with markers; they are turned into real `<bdi dir="ltr">`
 * elements at the very end (CSS isolation), and dropped altogether in left-to-right documents (French / English), where
 * the invisible characters would only show up as stray boxes in some printers' fonts.
 */
export function finalizeBidi(html: string, loc: DocLocale): string {
  return loc === 'ar'
    ? html.replace(/\u2066/g, '<bdi dir="ltr">').replace(/\u2069/g, '</bdi>')
    : html.replace(/[\u2066\u2069]/g, '')
}

function renderLabelCard(label: PrintLabelRow, data: PrintLabelsPayload, logoDataUrl?: string | null): string {
  const loc = docLocale(data.documentLocale)
  const tx = (key: Parameters<typeof docText>[1], vars?: Record<string, string | number>) => docText(loc, key, vars)
  const phone = formatLabelPhone(label.customerPhone)
  const sender = label.sender ?? data.sender
  const d = data.decimals
  const money = (n: number) => docLtr(formatMoney(n, d, loc))
  // COD only: the customer always pays on delivery.
  const payText = escapeHtml(
    tx('printDoc.label.amountDue', { amount: docLtr(`${formatMoney(label.totalTtc, d, loc)} ${label.currency || 'TND'}`) }),
  )

  const qr = label.qrSvg ? `<span class="svg-wrap">${label.qrSvg}</span>` : `<div class="qr-ph">QR</div>`
  const barcode = label.barcodeSvg ? `<span class="svg-wrap">${label.barcodeSvg}</span>` : ''
  const code = (label.barcodeCode ?? label.trackingNumber).trim()
  const trackingText =
    label.trackingNumber && label.trackingNumber !== code
      ? `<div class="trk" dir="ltr">${escapeHtml(tx('printDoc.label.tracking', { number: label.trackingNumber }))}</div>`
      : ''

  const carrierShown = (label.carrierName ?? data.carrierName ?? '').trim()
  const carrierLogo =
    label.carrierLogoUrl && /^(data:|https?:)/.test(label.carrierLogoUrl)
      ? `<img alt="" src="${escapeHtml(label.carrierLogoUrl)}" />`
      : ''
  const carrierBanner =
    carrierShown && carrierShown !== '—'
      ? `<div class="carrier-banner">${carrierLogo}${bidi(escapeHtml(tx('printDoc.label.courier', { name: carrierShown })), 'span')}</div>`
      : ''

  const zone = [label.shippingLocality, label.shippingCity, docGovernorate(loc, label.shippingGov), label.shippingZip]
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(', ')
  const exact = carrierAddressLine(label.shippingAddress, label.shippingCity, label.shippingGov)
  const street = [exact, label.shippingLandmark]
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(' · ')

  // Fewer product rows when the shipping and discount rows also need room: the rest is « +N articles ».
  const extraRows = (label.shippingFee > 0 || label.discount > 0 ? 1 : 0) + (label.discount > 0 ? 1 : 0)
  const maxItems = Math.max(3, 6 - extraRows)
  const shown = label.lines.slice(0, maxItems)
  const hidden = label.linesOmitted + (label.lines.length - shown.length)
  const linesHtml = shown
    .map(
      (l) => `
      <tr>
        <td class="qty-black"><span>${escapeHtml(String(l.qty))}</span></td>
        <td class="des-cell"><div class="des-clamp" dir="auto" style="unicode-bidi:plaintext">${escapeHtml(l.title)}</div></td>
        <td class="num-cell">${money(l.unitPrice)}</td>
        <td class="num-cell">${money(l.lineTotal)}</td>
      </tr>`,
    )
    .join('')
  const dense = shown.length + extraRows + (hidden > 0 ? 1 : 0) >= 5
  const omitted =
    hidden > 0
      ? `<tr><td class="qty-plain">+</td><td class="des-cell" colspan="3">${escapeHtml(tx('printDoc.label.moreItems', { count: hidden }))}</td></tr>`
      : ''
  const shipping =
    label.shippingFee > 0 || label.discount > 0
      ? `<tr>
          <td class="qty-plain"></td>
          <td class="des-cell">${escapeHtml(tx('printDoc.label.shippingFee'))}</td>
          <td class="num-cell">${money(label.shippingFee)}</td>
          <td class="num-cell">${money(label.shippingFee)}</td>
        </tr>`
      : ''
  const discountName = label.discountUnits
    ? tx('printDoc.label.discountOffer', { units: label.discountUnits })
    : label.discountLabel
      ? `${tx('printDoc.discount')} (${label.discountLabel})`
      : tx('printDoc.discount')
  const discount =
    label.discount > 0
      ? `<tr>
          <td class="qty-plain"></td>
          <td class="des-cell">${escapeHtml(discountName)}</td>
          <td class="num-cell">−${money(label.discount)}</td>
          <td class="num-cell">−${money(label.discount)}</td>
        </tr>`
      : ''

  const vatRow = data.showHtVat
    ? `<div class="vat-row">
      <span>${escapeHtml(tx('printDoc.label.totalHt', { amount: money(label.totalHt) }))}</span>
      <span>${escapeHtml(tx('printDoc.label.vat', { rate: money0(label.vatRate, loc) }))}</span>
      <span>${escapeHtml(tx('printDoc.label.totalTtc', { amount: money(label.totalTtc) }))}</span>
    </div>`
    : `<div class="vat-row ttc-only"><span>${escapeHtml(tx('printDoc.label.total', { amount: money(label.totalTtc) }))}</span></div>`

  const pack = label.bagFormat?.trim() ? `<div class="pack">${escapeHtml(label.bagFormat.trim())}</div>` : '<div></div>'
  const remark = label.remark?.trim()
  const senderLogo = logoDataUrl || sender?.logo || data.sender?.logo || null
  const logo =
    senderLogo && /^(data:image\/|https?:\/\/)/i.test(senderLogo)
      ? `<img class="logo" alt="" src="${escapeHtml(senderLogo)}" />`
      : ''
  const courierName = carrierShown && carrierShown !== '—' ? carrierShown : (data.carrierName ?? '')

  return `
  <article class="label${dense ? ' dense' : ''}">
    ${carrierBanner}
    <div class="top-codes">
      <div class="qr-cell">${qr}</div>
      <div class="bc-cell">
        ${barcode}
        <div class="bc-code" dir="ltr">${escapeHtml(code)}</div>
        ${trackingText}
      </div>
    </div>
    <div class="cut-line"></div>
    <div class="header-box">
      ${logo}
      ${bidi(escapeHtml(tx('printDoc.label.title', { number: code })), 'div', 'bon-title')}
      <div class="bon-meta">
        <span>${escapeHtml(tx('printDoc.label.date', { date: label.dateLabel }))}</span>
        ${bidi(escapeHtml(tx('printDoc.label.courier', { name: courierName })), 'span', 'livreur')}
      </div>
    </div>
    <table class="party-table">
      <thead><tr><th>${escapeHtml(tx('printDoc.label.sender'))}</th><th>${escapeHtml(tx('printDoc.col.client'))}</th></tr></thead>
      <tbody><tr>
        <td class="party-cell">
          ${bidi(escapeHtml(sender.name), 'div', 'party-name')}
          ${label.warehouseName?.trim() ? bidi(escapeHtml(tx('printDoc.warehouse', { name: label.warehouseName.trim() })), 'div') : ''}
          ${sender.address?.trim() ? bidi(escapeHtml(tx('printDoc.label.address', { address: sender.address.trim() })), 'div') : ''}
          ${data.showTaxId === true && sender.mf?.trim() ? `<div>${escapeHtml(tx('printDoc.label.taxId', { value: docLtr(sender.mf.trim()) }))}</div>` : ''}
          ${sender.phone?.trim() ? `<div>${escapeHtml(tx('printDoc.label.phone', { phone: docLtr(formatLabelPhone(sender.phone)) }))}</div>` : ''}
        </td>
        <td class="party-cell">
          ${label.customerName?.trim() ? bidi(escapeHtml(label.customerName.trim()), 'div', 'client-name') : ''}
          ${phone ? `<div class="client-phone">${escapeHtml(docLtr(phone))}</div>` : ''}
          ${street ? bidi(escapeHtml(street), 'div', 'client-addr') : ''}
          ${zone ? bidi(escapeHtml(zone), 'div', 'client-addr') : ''}
        </td>
      </tr></tbody>
    </table>
    <table class="lines-table${dense ? ' dense' : ''}">
      <colgroup><col class="col-qty" /><col class="col-des" /><col class="col-pu" /><col class="col-tot" /></colgroup>
      <thead><tr><th>${escapeHtml(tx('printDoc.col.qty'))}</th><th>${escapeHtml(tx('printDoc.col.item'))}</th><th>${escapeHtml(tx('printDoc.col.unitPrice'))}</th><th>${escapeHtml(tx('printDoc.col.total'))}</th></tr></thead>
      <tbody>${linesHtml}${omitted}${shipping}${discount}</tbody>
    </table>
    ${vatRow}
    <div class="pay-bar">${payText}</div>
    <div class="pack-row">
      ${pack}
      <div class="open-row">${escapeHtml(tx('printDoc.label.packageOpen', { value: tx(label.packageOpen ? 'printDoc.yes' : 'printDoc.no') }))}</div>
    </div>
    ${remark ? bidi(escapeHtml(tx('printDoc.label.remark', { text: remark })), 'div', 'remark') : ''}
    <div class="footer">${escapeHtml(tx('printDoc.footer'))}</div>
  </article>`
}

/** Complete label document (browser preview and server-side PDF): one label per page, or four per A4 sheet. */
export function buildLabelsPrintHtml(
  data: PrintLabelsPayload,
  opts?: { logoDataUrl?: string | null },
): string {
  const loc = docLocale(data.documentLocale)
  const cards = data.labels.map((label) => renderLabelCard(label, data, opts?.logoDataUrl))
  const { perPage } = labelPageSpec(data.labelFormat)
  const body =
    perPage === 4
      ? Array.from({ length: Math.ceil(cards.length / 4) }, (_, i) =>
          `<div class="sheet">${cards
            .slice(i * 4, i * 4 + 4)
            .map((c) => `<div class="cell">${c}</div>`)
            .join('')}</div>`,
        ).join('\n')
      : cards.join('\n')
  return finalizeBidi(
    `<!DOCTYPE html>
<html lang="${loc}" dir="${docDir(loc)}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(docText(loc, 'printDoc.label.docTitle'))}</title>
<style>${labelPrintCss(data.labelFormat)}</style>
</head>
<body>
${body}
</body>
</html>`,
    loc,
  )
}

function pickingLocation(row: PrintPickingLocation): string {
  const code = row.locationCode?.trim()
  const hint = row.fifoHint?.trim()
  const text = [code ? `@ ${code}` : '', hint ?? ''].filter(Boolean).join(' — ')
  return text ? ` ${escapeHtml(docLtr(text))}` : ''
}

/** Document HTML complet — liste de préparation. */
export function buildPickingPrintHtml(data: PrintPickingPayload, opts?: PrintRenderOptions): string {
  const loc = docLocale(data.documentLocale)
  const tx = (key: Parameters<typeof docText>[1], vars?: Record<string, string | number>) =>
    escapeHtml(docText(loc, key, vars))
  const warehouseName =
    data.warehouseCount === 0
      ? docText(loc, 'printDoc.picking.allWarehouses')
      : (data.warehouseCount ?? 1) > 1
        ? docText(loc, 'printDoc.picking.warehouseCount', { count: data.warehouseCount ?? 0 })
        : data.warehouseName
  const renderAggregated = (rows: PrintPickingAggregatedRow[]) =>
    rows
      .map(
        (a) =>
          `<li dir="auto" style="unicode-bidi:plaintext">${escapeHtml(String(a.qty))}× ${escapeHtml(a.title)}${
            a.sku ? ` (${escapeHtml(a.sku)})` : ''
          }${pickingLocation(a)}</li>`,
      )
      .join('')

  const renderOrders = (rows: PrintPickingPayload['orders']) =>
    rows
      .map((o) => {
        const lines = o.lines
          .map(
            (l) =>
              `<li dir="auto" style="unicode-bidi:plaintext">${escapeHtml(String(l.qty))}× ${escapeHtml(l.title)}${pickingLocation(l)}</li>`,
          )
          .join('')
        const qr = o.qrSvg ? `<div class="qr">${o.qrSvg}</div>` : ''
        return `<div class="order">
        <div style="flex:1">
          <div class="order-ref" dir="auto" style="unicode-bidi:plaintext">${escapeHtml(o.ref)} — ${escapeHtml(o.customer)}</div>
          <ul>${lines}</ul>
        </div>
        ${qr}
      </div>`
      })
      .join('')

  // Plusieurs entrepôts : une section complète par entrepôt.
  const sections = data.sections ?? []
  const body =
    sections.length > 1
      ? sections
          .map(
            (s) => `<h2>${tx('printDoc.warehouse', { name: s.warehouseName })}</h2>
  <h3>${tx('printDoc.picking.aggregated')}</h3>
  <ul>${renderAggregated(s.aggregated)}</ul>
  <h3>${tx('printDoc.picking.byOrder')}</h3>
  ${renderOrders(s.orders)}`,
          )
          .join('\n')
      : `<h2>${tx('printDoc.picking.aggregated')}</h2>
  <ul>${renderAggregated(data.aggregated)}</ul>
  <h2>${tx('printDoc.picking.byOrder')}</h2>
  ${renderOrders(data.orders)}`

  return finalizeBidi(`<!DOCTYPE html>
<html lang="${loc}" dir="${docDir(loc)}">
<head>
<meta charset="utf-8" />
<title>${tx('printDoc.picking.title')}</title>
<style>${PICKING_PRINT_CSS}</style>
</head>
<body>
<div class="doc">
  <h1>${tx('printDoc.picking.title')}</h1>
  <div class="meta">
    ${data.storeName ? `<div>${escapeHtml(data.storeName)}</div>` : ''}
    <div>${tx('printDoc.warehouse', { name: warehouseName })}</div>
    <div>${tx('printDoc.generatedAt', { date: docDateTime(loc, data.generatedAt, opts?.timeZone) })}</div>
  </div>
  ${body}
</div>
</body>
</html>`, loc)
}

const MANIFEST_PRINT_CSS = `
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; background: #fff; color: #111;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;
    font-size: 11pt;
  }
  h1 { font-size: 18pt; margin: 0 0 4mm; }
  .meta { color: #444; font-size: 10pt; margin-bottom: 6mm; line-height: 1.45; }
  /* 1pt short of the page box: Chromium clips the outer half of the collapsed right border at the edge. */
  table { width: calc(100% - 1pt); border-collapse: collapse; }
  th, td { border: 0.6pt solid #222; padding: 2.5mm 2mm; text-align: start; vertical-align: top; }
  th { background: #f3f3f3; font-size: 9pt; }
  td { font-size: 9.5pt; }
  .totals { margin-top: 5mm; font-weight: 600; }
  .foot { margin-top: 8mm; font-size: 8pt; color: #666; }
  .head { display: flex; justify-content: space-between; gap: 6mm; align-items: flex-start; }
  .head-qr { text-align: center; font-size: 7pt; flex-shrink: 0; }
  .head-qr svg { width: 25mm; height: 25mm; display: block; }
  td.qr-cell { width: 12mm; padding: 1mm; }
  td.qr-cell svg { width: 10mm; height: 10mm; display: block; }
  tr { page-break-inside: avoid; }
  .signatures { display: flex; gap: 12mm; margin-top: 10mm; page-break-inside: avoid; }
  .signatures div { flex: 1; border-top: 0.6pt solid #222; padding-top: 2mm; font-size: 9pt; }
  .sign-boxes { display: flex; gap: 8mm; margin-top: 10mm; page-break-inside: avoid; }
  .sign-box { flex: 1; border: 0.6pt solid #222; padding: 3mm 4mm; height: 38mm; font-size: 9pt; }
  .sign-box strong { display: block; font-size: 10pt; margin-bottom: 3mm; }
  .sign-box div { margin-bottom: 4mm; }
  td.num, th.num { text-align: center; white-space: nowrap; }
  /* Phone and COD never wrap: they get the width they need, the other columns give way. */
  td.phone, th.phone { white-space: nowrap; min-width: 30mm; }
  td.cod, th.cod { white-space: nowrap; min-width: 30mm; text-align: end; }
  .carrier-big {
    font-size: 30pt; font-weight: 800; line-height: 1.05; text-transform: uppercase; letter-spacing: 0.5pt;
    border: 1.5pt solid #000; padding: 3mm 4mm; margin: 0 0 5mm; text-align: center; overflow-wrap: anywhere;
  }
  .manifest-page + .manifest-page { page-break-before: always; break-before: page; }
`

/** Sender block of a manifest: pickup address and phone under the store name. */
function senderLines(data: PrintManifestPayload, tx: (key: Parameters<typeof docText>[1], vars?: Record<string, string | number>) => string): string {
  const s = data.sender
  if (!s) return ''
  const logo =
    s.logo && /^(data:image\/|https?:\/\/)/i.test(s.logo)
      ? `<img class="sender-logo" alt="" src="${escapeHtml(s.logo)}" style="max-height:28px;max-width:72px;object-fit:contain;margin:0 0 2mm" />`
      : ''
  return [
    logo,
    s.address.trim()
      ? `<div dir="auto" style="unicode-bidi:plaintext">${tx('printDoc.manifestPage.pickupAddress', { address: s.address.trim() })}</div>`
      : '',
    s.phone.trim() ? `<div>${tx('printDoc.manifestPage.phone', { phone: docLtr(formatLabelPhone(s.phone)) })}</div>` : '',
  ].join('')
}

/** Document HTML — manifeste d’enlèvement (impression iframe srcdoc et PDF serveur). */
export function buildManifestPrintHtml(data: PrintManifestPayload, opts?: PrintRenderOptions): string {
  if (data.sheet) return buildManifestPageHtml(data, data.sheet, opts)
  const loc = docLocale(data.documentLocale)
  const tx = (key: Parameters<typeof docText>[1], vars?: Record<string, string | number>) =>
    escapeHtml(docText(loc, key, vars))
  const pickup = data.pickupDate ? docDate(loc, data.pickupDate, opts?.timeZone) : '—'
  const withQr = data.rows.some((r) => r.qrSvg)
  const withBrand = data.rows.some((r) => r.brand && r.brand !== '—')
  const headQr = data.manifestQrSvg
    ? `<div class="head-qr">${data.manifestQrSvg}<div>${tx('printDoc.manifest.qr')}</div></div>`
    : ''
  const rows = data.rows
    .map(
      (r, i) => `<tr>
      <td>${i + 1}</td>
      <td dir="auto" style="unicode-bidi:plaintext">${escapeHtml(r.ref)}</td>
      <td>${escapeHtml(r.tracking)}</td>
      <td dir="auto" style="unicode-bidi:plaintext">${escapeHtml(r.client)}</td>
      ${withBrand ? `<td dir="auto" style="unicode-bidi:plaintext">${escapeHtml(r.brand ?? '—')}</td>` : ''}
      <td class="phone">${escapeHtml(docLtr(formatLabelPhone(r.phone)))}</td>
      <td dir="auto" style="unicode-bidi:plaintext">${escapeHtml(
        [r.governorate && r.governorate !== '—' ? docGovernorate(loc, r.governorate) : '', r.city]
          .filter((x) => x && x !== '—')
          .join(' · ') || '—',
      )}</td>
      <td class="cod">${escapeHtml(docLtr(r.cod))}</td>
      ${withQr ? `<td class="qr-cell">${r.qrSvg ?? ''}</td>` : ''}
    </tr>`,
    )
    .join('')

  return finalizeBidi(`<!DOCTYPE html>
<html lang="${loc}" dir="${docDir(loc)}">
<head>
<meta charset="utf-8" />
<title>${tx('printDoc.manifest.docTitle', { code: data.code })}</title>
<style>${MANIFEST_PRINT_CSS}</style>
</head>
<body>
  <div class="head">
    <div>
      <h1>${tx('printDoc.manifest.title', { code: data.code })}</h1>
      <div class="meta">
        ${data.sender?.name?.trim() ? `<div dir="auto" style="unicode-bidi:plaintext">${tx('printDoc.manifest.sender', { name: data.sender.name.trim() })}</div>` : ''}
        ${senderLines(data, tx)}
        <div>${tx('printDoc.manifest.carrier', { name: data.hasCarrier === false ? docText(loc, 'printDoc.lot.noCarrier') : data.carrierName })}</div>
        <div>${tx('printDoc.warehouse', { name: data.warehouseName?.trim() || docText(loc, 'printDoc.noWarehouse') })}</div>
        <div>${tx('printDoc.manifest.pickupDate', { date: pickup })}</div>
        <div>${tx('printDoc.generatedAt', { date: docDateTime(loc, data.generatedAt, opts?.timeZone) })}</div>
      </div>
    </div>
    ${headQr}
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th><th>${tx('printDoc.col.ref')}</th><th>${tx('printDoc.col.tracking')}</th><th>${tx('printDoc.col.client')}</th>
        ${withBrand ? `<th>${tx('printDoc.col.brand')}</th>` : ''}<th class="phone">${tx('printDoc.col.phone')}</th><th>${tx('printDoc.col.governorate')}</th><th class="cod">${tx('printDoc.col.cod')}</th>
        ${withQr ? `<th>${tx('printDoc.col.qr')}</th>` : ''}
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    ${tx('printDoc.manifest.totals', { parcels: data.totalParcels, cod: docLtr(data.totalCod) })}
  </div>
  <div class="signatures">
    <div>${tx('printDoc.manifest.signWarehouse')}</div>
    <div>${tx('printDoc.manifest.signCourier')}</div>
  </div>
  <div class="foot">${tx('printDoc.footer')}</div>
</body>
</html>`, loc)
}

/** Manifest page: body of one page (un transporteur). */
/** Manifest (send from the scan station): A4, signature boxes Expéditeur / Livreur. */
function manifestPageBody(
  data: PrintManifestPayload,
  info: NonNullable<PrintManifestPayload['sheet']>,
  opts?: PrintRenderOptions,
): string {
  const loc = docLocale(data.documentLocale)
  const tx = (key: Parameters<typeof docText>[1], vars?: Record<string, string | number>) =>
    escapeHtml(docText(loc, key, vars))
  const rows = data.rows
    .map(
      (r, i) => `<tr>
      <td class="num">${i + 1}</td>
      <td dir="auto" style="unicode-bidi:plaintext">${escapeHtml(r.ref)}</td>
      <td>${escapeHtml(r.tracking)}</td>
      <td dir="auto" style="unicode-bidi:plaintext">${escapeHtml(r.client)}</td>
      <td class="phone">${escapeHtml(docLtr(formatLabelPhone(r.phone)))}</td>
      <td dir="auto" style="unicode-bidi:plaintext">${escapeHtml(
        [r.governorate && r.governorate !== '—' ? docGovernorate(loc, r.governorate) : '', r.city]
          .filter((x) => x && x !== '—')
          .join(' · ') || '—',
      )}</td>
      <td class="num">${r.parcels ?? 1}</td>
      <td class="cod">${escapeHtml(docLtr(r.cod))}</td>
    </tr>`,
    )
    .join('')
  const box = (key: Parameters<typeof docText>[1]) => `<div class="sign-box">
      <strong>${tx(key)}</strong>
      <div>${tx('printDoc.manifestPage.signName')}</div>
      <div>${tx('printDoc.manifestPage.signDate')}</div>
      <div>${tx('printDoc.manifestPage.signSignature')}</div>
    </div>`
  const carrierBig = data.hasCarrier === false ? docText(loc, 'printDoc.lot.noCarrier') : data.carrierName
  return `<section class="manifest-page">
  <div class="carrier-big">${bidi(escapeHtml(carrierBig), 'span', 'carrier-big-name')}</div>
  <h1>${tx('printDoc.manifestPage.title', { code: data.code })}</h1>
  <div class="meta">
    <div>${tx('printDoc.manifestPage.store', { name: info.storeName })}</div>
    ${senderLines(data, tx)}
    <div>${tx('printDoc.manifestPage.carrier', { name: data.hasCarrier === false ? docText(loc, 'printDoc.lot.noCarrier') : data.carrierName })}</div>
    <div>${tx('printDoc.manifestPage.dateTime', { date: docDateTime(loc, data.generatedAt, opts?.timeZone) })}</div>
    <div>${tx('printDoc.manifestPage.number', { code: data.code })}</div>
    <div>${tx('printDoc.manifestPage.preparedBy', { name: info.preparedBy })}</div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="num">#</th><th>${tx('printDoc.col.ref')}</th><th>${tx('printDoc.col.tracking')}</th><th>${tx('printDoc.col.client')}</th>
        <th class="phone">${tx('printDoc.col.phone')}</th><th>${tx('printDoc.manifestPage.colZone')}</th><th class="num">${tx('printDoc.manifestPage.colParcels')}</th><th class="cod">${tx('printDoc.col.cod')}</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    ${tx('printDoc.manifestPage.totals', { orders: data.totalParcels, parcels: info.totalPieces, cod: docLtr(data.totalCod) })}
  </div>
  <div class="sign-boxes">
    ${box('printDoc.manifestPage.signSender')}
    ${box('printDoc.manifestPage.signCourier')}
  </div>
  <div class="foot">${tx('printDoc.footer')}</div>
</section>`
}

function manifestPageDocument(
  datas: PrintManifestPayload[],
  opts?: PrintRenderOptions,
): string {
  const first = datas[0]!
  const loc = docLocale(first.documentLocale)
  const tx = (key: Parameters<typeof docText>[1], vars?: Record<string, string | number>) =>
    escapeHtml(docText(loc, key, vars))
  const title = datas.length === 1 ? tx('printDoc.manifestPage.docTitle', { code: first.code }) : datas.map((d) => d.code).join(' · ')
  const pages = datas.map((d) => manifestPageBody(d, d.sheet!, opts)).join('\n')
  return finalizeBidi(`<!DOCTYPE html>
<html lang="${loc}" dir="${docDir(loc)}">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>${MANIFEST_PRINT_CSS}</style>
</head>
<body>
${pages}
</body>
</html>`, loc)
}

/** Manifest (send from the scan station): A4, nom du transporteur en grand, boîtes de signature. */
function buildManifestPageHtml(data: PrintManifestPayload, _info: NonNullable<PrintManifestPayload['sheet']>, opts?: PrintRenderOptions): string {
  return manifestPageDocument([data], opts)
}

/**
 * Several manifests (one per carrier) in ONE document: one page set per carrier, the carrier name in big letters on
 * top of each. Payloads without `sheet` are ignored.
 */
export function buildManifestsPrintHtml(list: PrintManifestPayload[], opts?: PrintRenderOptions): string {
  const only = list.filter((d) => d.sheet)
  if (!only.length) throw new Error('no manifest')
  return manifestPageDocument(only, opts)
}

const QR_COVER_PRINT_CSS = `
  @page { size: 100mm 70mm; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; background: #fff; color: #000;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, 'Noto Sans Arabic', sans-serif;
  }
  .cover { width: 100mm; height: 70mm; padding: 4mm 5mm; overflow: hidden; display: flex; gap: 4mm; }
  .cover-text { flex: 1; min-width: 0; font-size: 9pt; line-height: 1.35; overflow-wrap: anywhere; }
  .cover-title { font-weight: 700; font-size: 10pt; margin-bottom: 1.5mm; }
  .cover-qr svg { width: 30mm; height: 30mm; display: block; }
`

/** Feuille QR placée devant une étiquette fournie par le transporteur (PDF serveur). */
export function buildQrCoverSheetHtml(data: PrintQrCoverPayload): string {
  const loc = docLocale(data.documentLocale)
  const tx = (key: Parameters<typeof docText>[1], vars?: Record<string, string | number>) =>
    escapeHtml(docText(loc, key, vars))
  return finalizeBidi(`<!DOCTYPE html>
<html lang="${loc}" dir="${docDir(loc)}">
<head>
<meta charset="utf-8" />
<title>${tx('printDoc.cover.title')}</title>
<style>${QR_COVER_PRINT_CSS}</style>
</head>
<body>
  <div class="cover">
    <div class="cover-text">
      <div class="cover-title">After Lead · ${tx('printDoc.cover.title')}</div>
      <div>${tx('printDoc.cover.ref', { ref: data.ref })}</div>
      ${bidi(escapeHtml(data.customerName))}
      <div>${escapeHtml(data.trackingNumber)}</div>
    </div>
    <div class="cover-qr">${data.qrSvg}</div>
  </div>
</body>
</html>`, loc)
}

const LOT_LABEL_PRINT_CSS = `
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
`

/** Étiquette lot 100×150 mm — SVG QR inline (jamais d’URL externe). */
export function buildLotLabelHtml(data: PrintLotLabelPayload): string {
  const loc = docLocale(data.documentLocale)
  const tx = (key: Parameters<typeof docText>[1], vars?: Record<string, string | number>) =>
    escapeHtml(docText(loc, key, vars))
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
            `<tr><td>${escapeHtml(o.ref)}</td><td>${escapeHtml(docGovernorate(loc, o.shippingGov) || '—')}</td><td class="num">${formatMoney(o.total, 3, loc)}</td></tr>`,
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
          <div class="ref">${escapeHtml(data.ref)}</div>
          <div class="meta">${carton}${cont}</div>
        </header>
        ${qrBlock}
        <div class="info">
          <div><strong>${escapeHtml(carrierName)}</strong></div>
          <div>${escapeHtml(data.warehouseName || '—')}</div>
          <div>${tx('printDoc.lot.summary', { date: data.dateLabel, count: data.parcelsCount, amount: docLtr(`${formatMoney(data.totalCod, 3, loc)} ${data.currency}`) })}</div>
        </div>
        <table>
          <thead><tr><th>${tx('printDoc.col.ref')}</th><th>${tx('printDoc.col.governorateShort')}</th><th>${tx('printDoc.col.cod')}</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="3">—</td></tr>'}</tbody>
        </table>
      </section>`
    })
    .join('\n')

  return finalizeBidi(`<!DOCTYPE html>
<html lang="${loc}" dir="${docDir(loc)}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(data.ref)}</title>
<style>${LOT_LABEL_PRINT_CSS}</style>
</head>
<body>${sheets}</body>
</html>`, loc)
}
