import { escapeHtml } from './print-doc-html.js'

/** One printed page (or more if long): heading, meta line, optional KPI grid, table, optional signature lines. */
export type TablePrintSection = {
  title: string
  meta?: string
  kpis?: [label: string, value: string | number][]
  table: {
    headers: string[]
    rows: (string | number)[][]
    /** Columns from this index are right-aligned numbers. */
    numericFrom?: number
    /** Non-zero values in this column are printed in bold red. */
    alertColumn?: number
  }
  signatures?: string[]
  /** Second titled list on the same sheet (e.g. parcels to assemble). */
  extra?: { title: string; lines: string[] }
}

export type TablePrintDocument = {
  lang: string
  title: string
  sections: TablePrintSection[]
}

/** Up to 5 boxes share one row (never one orphan box that wraps); more than 5 wrap in rows of 4. */
function kpiColumns(n: number): number {
  return n >= 1 && n <= 5 ? n : 4
}

const CSS = [
  '@page{size:A4;margin:12mm}',
  'body{font-family:system-ui,-apple-system,sans-serif;font-size:11px;color:#111;margin:0}',
  'h1{font-size:16px;margin:0 0 4px}',
  '.meta{color:#555;margin-bottom:10px}',
  'table{width:100%;border-collapse:collapse;margin:8px 0}',
  'th,td{border:1px solid #ccc;padding:4px 6px;text-align:start}',
  'th{background:#f3f3f3;font-weight:600}',
  '.n{text-align:end;font-variant-numeric:tabular-nums}',
  '.bad{color:#b91c1c;font-weight:700}',
  '.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:8px 0}',
  '.kpi{border:1px solid #ddd;border-radius:6px;padding:6px}',
  '.kpi b{display:block;font-size:14px}',
  '.sheet{page-break-after:always}',
  '.sheet:last-child{page-break-after:auto}',
  '.sign{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:28px}',
  '.sign div{border-top:1px solid #333;padding-top:4px}',
].join('')

const esc = (v: string | number) => escapeHtml(String(v))

function cell(tag: 'th' | 'td', value: string | number, classes: string[]) {
  const cls = classes.filter(Boolean).join(' ')
  return `<${tag}${cls ? ` class="${cls}"` : ''}>${esc(value)}</${tag}>`
}

function sectionHtml(s: TablePrintSection): string {
  const from = s.table.numericFrom ?? Number.POSITIVE_INFINITY
  const head = s.table.headers.map((h, i) => cell('th', h, [i >= from ? 'n' : ''])).join('')
  const rows = s.table.rows
    .map(
      (r) =>
        `<tr>${r
          .map((c, i) => cell('td', c, [i >= from ? 'n' : '', i === s.table.alertColumn && Number(c) !== 0 ? 'bad' : '']))
          .join('')}</tr>`,
    )
    .join('')
  return [
    '<section class="sheet">',
    `<h1>${esc(s.title)}</h1>`,
    s.meta ? `<div class="meta">${esc(s.meta)}</div>` : '',
    s.kpis?.length
      ? `<div class="kpis" style="grid-template-columns:repeat(${kpiColumns(s.kpis.length)},1fr)">${s.kpis.map(([k, v]) => `<div class="kpi">${esc(k)}<b>${esc(v)}</b></div>`).join('')}</div>`
      : '',
    `<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`,
    s.extra?.lines.length
      ? `<h1>${esc(s.extra.title)}</h1><ul>${s.extra.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`
      : '',
    s.signatures?.length ? `<div class="sign">${s.signatures.map((x) => `<div>${esc(x)}</div>`).join('')}</div>` : '',
    '</section>',
  ].join('')
}

/** Printable A4 document made of titled tables (reports, sign-off sheets). */
export function buildTablePrintHtml(doc: TablePrintDocument): string {
  const dir = doc.lang === 'ar' ? 'rtl' : 'ltr'
  return `<!DOCTYPE html>
<html lang="${esc(doc.lang)}" dir="${dir}">
<head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>${CSS}</style></head>
<body>${doc.sections.map(sectionHtml).join('')}</body>
</html>`
}
