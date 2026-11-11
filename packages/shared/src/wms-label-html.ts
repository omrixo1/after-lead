import { escapeHtml } from './print-doc-html.js'
import type { LocationLabelFormat } from './warehouse-layout.js'

/** WMS location / product labels (server-side PDF). Data only (codes, titles): nothing to translate. */

export type ProductLabelFormat = '50x30' | '100x150'

export type PrintLocationLabelsPayload = {
  format: LocationLabelFormat
  /** `qrSvg` empty when the QR could not be generated: the payload is printed as text instead. */
  labels: Array<{ code: string; payload: string; qrSvg: string }>
}

export type PrintProductLabelsPayload = {
  format: ProductLabelFormat
  labels: Array<{ title: string; code: string; barcodeSvg: string }>
}

const BASE_CSS = `
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; background: #fff; color: #000;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, 'Noto Sans Arabic', sans-serif;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .sheet { overflow: hidden; page-break-after: always; break-after: page; }
  .sheet:last-child { page-break-after: auto; break-after: auto; }
  .svg-box svg { display: block; width: 100%; height: 100%; }
`

function wmsDocument(title: string, css: string, body: string): string {
  return `<!DOCTYPE html>
<html dir="ltr">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>${BASE_CSS}${css}</style>
</head>
<body>${body}</body>
</html>`
}

const LOCATION_SIZES: Record<Exclude<LocationLabelFormat, 'A4'>, { w: number; h: number; font: number; qr: number }> = {
  '50x30': { w: 50, h: 30, font: 14, qr: 14 },
  '50x25': { w: 50, h: 25, font: 11, qr: 10 },
  '100x50': { w: 100, h: 50, font: 18, qr: 28 },
}

function locationQr(label: PrintLocationLabelsPayload['labels'][number]): string {
  return label.qrSvg
    ? `<div class="qr svg-box">${label.qrSvg}</div>`
    : `<div class="qr-text">${escapeHtml(label.payload)}</div>`
}

/** Étiquettes emplacement : thermique (une étiquette par page) ou planche A4 3 × 8. */
export function buildLocationLabelsHtml(data: PrintLocationLabelsPayload): string {
  if (data.format === 'A4') {
    const perPage = 24
    const pages: string[] = []
    for (let i = 0; i < data.labels.length; i += perPage) {
      const cells = data.labels
        .slice(i, i + perPage)
        .map((l) => `<div class="cell"><div class="code">${escapeHtml(l.code)}</div>${locationQr(l)}</div>`)
        .join('')
      pages.push(`<section class="sheet a4">${cells}</section>`)
    }
    return wmsDocument(
      'Locations',
      `
  @page { size: A4; margin: 0; }
  .a4 {
    width: 210mm; height: 297mm; padding: 12mm 0 0 10mm;
    display: grid; grid-template-columns: repeat(3, 60mm); grid-auto-rows: 32mm; gap: 4mm;
  }
  .cell { border: 0.5pt solid #ccc; padding: 2mm; display: flex; flex-direction: column; align-items: center; }
  .code { font-weight: 700; font-size: 10pt; text-align: center; overflow-wrap: anywhere; }
  .qr { width: 16mm; height: 16mm; margin-top: auto; margin-bottom: 2mm; }
  .qr-text { font-size: 8pt; margin-top: auto; overflow-wrap: anywhere; text-align: center; }
`,
      pages.join('\n'),
    )
  }
  const size = LOCATION_SIZES[data.format] ?? LOCATION_SIZES['50x30']
  const sheets = data.labels
    .map((l) => `<section class="sheet loc"><div class="code">${escapeHtml(l.code)}</div>${locationQr(l)}</section>`)
    .join('\n')
  return wmsDocument(
    'Locations',
    `
  @page { size: ${size.w}mm ${size.h}mm; margin: 0; }
  .loc {
    width: ${size.w}mm; height: ${size.h}mm; padding: 2mm;
    display: flex; flex-direction: column; align-items: center; gap: 1mm;
  }
  .code { font-weight: 700; font-size: ${size.font}pt; line-height: 1.1; text-align: center; overflow-wrap: anywhere; }
  .qr { width: ${size.qr}mm; height: ${size.qr}mm; }
  .qr-text { font-size: 8pt; text-align: center; overflow-wrap: anywhere; }
`,
    sheets,
  )
}

/** Étiquettes produit : 50 × 30 (titre, Code128, code) ou 100 × 150. */
export function buildProductLabelsHtml(data: PrintProductLabelsPayload): string {
  const large = data.format === '100x150'
  const sheets = data.labels
    .map(
      (l) => `<section class="sheet prod">
  <div class="title" dir="auto">${escapeHtml(l.title)}</div>
  ${large ? `<div class="code-top" dir="auto">${escapeHtml(l.code)}</div>` : ''}
  ${l.barcodeSvg ? `<div class="barcode svg-box">${l.barcodeSvg}</div>` : ''}
  <div class="code" dir="auto">${escapeHtml(l.code)}</div>
</section>`,
    )
    .join('\n')
  const css = large
    ? `
  @page { size: 100mm 150mm; margin: 0; }
  .prod { width: 100mm; height: 150mm; padding: 6mm; display: flex; flex-direction: column; align-items: center; gap: 4mm; }
  .title { font-weight: 700; font-size: 18pt; text-align: center; overflow-wrap: anywhere; }
  .code-top { font-size: 12pt; text-align: center; }
  .barcode { width: 80mm; height: 22mm; margin-top: 14mm; }
  .code { font-size: 11pt; text-align: center; letter-spacing: 0.5pt; }
`
    : `
  @page { size: 50mm 30mm; margin: 0; }
  .prod { width: 50mm; height: 30mm; padding: 2mm 3mm; display: flex; flex-direction: column; align-items: center; gap: 1mm; }
  .title {
    font-weight: 700; font-size: 9pt; line-height: 1.15; text-align: center; max-height: 10mm; overflow: hidden;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  }
  .barcode { width: 42mm; height: 10mm; }
  .code { font-size: 7pt; text-align: center; margin-top: auto; }
`
  return wmsDocument('Products', css, sheets)
}
