import type { LotPrintData } from '@/lib/shipping-lots-api'

function esc(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Étiquette lot 100×150 mm — même pipeline d’impression HTML. */
export function buildLotLabelHtml(data: LotPrintData): string {
  const pages = data.pages.length ? data.pages : [{
    boxIndex: 1,
    boxCount: 1,
    continuation: 1,
    continuationTotal: 1,
    orders: [],
  }]

  const sheets = pages
    .map((page, pageIdx) => {
      const carton =
        page.boxCount > 1
          ? `Carton ${page.boxIndex}/${page.boxCount}`
          : 'Colis 1/1'
      const cont =
        page.continuationTotal > 1
          ? ` · suite ${page.continuation}/${page.continuationTotal}`
          : ''
      const rows = page.orders
        .map(
          (o) =>
            `<tr><td>${esc(o.ref)}</td><td>${esc(o.shippingGov || '—')}</td><td class="num">${o.total.toFixed(3)}</td></tr>`,
        )
        .join('')
      const qrBlock =
        pageIdx === 0 || page.continuation === 1
          ? `<div class="qr"><img src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(data.qrUrl)}" alt="QR" width="180" height="180" /></div>`
          : ''
      return `
      <section class="sheet">
        <header>
          <div class="brand">AFTER LEAD · LOT</div>
          <div class="ref">${esc(data.ref)}</div>
          <div class="meta">${esc(carton)}${esc(cont)}</div>
        </header>
        ${qrBlock}
        <div class="info">
          <div><strong>${esc(data.carrierName)}</strong></div>
          <div>${esc(data.warehouseName || '—')}</div>
          <div>${esc(data.dateLabel)} · ${data.parcelsCount} colis · ${data.totalCod.toFixed(3)} ${esc(data.currency)}</div>
        </div>
        <table>
          <thead><tr><th>Réf</th><th>Gouv.</th><th>COD</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="3">—</td></tr>'}</tbody>
        </table>
      </section>`
    })
    .join('\n')

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>${esc(data.ref)}</title>
<style>
  @page { size: 100mm 150mm; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, sans-serif; color: #111; }
  .sheet {
    width: 100mm; height: 150mm; padding: 4mm 5mm;
    page-break-after: always; overflow: hidden;
  }
  .sheet:last-child { page-break-after: auto; }
  .brand { font-size: 9px; letter-spacing: 0.08em; color: #666; }
  .ref { font-size: 22px; font-weight: 700; margin-top: 2mm; }
  .meta { font-size: 11px; color: #333; margin-top: 1mm; }
  .qr { display: flex; justify-content: center; margin: 3mm 0; }
  .info { font-size: 11px; line-height: 1.35; margin-bottom: 2mm; }
  table { width: 100%; border-collapse: collapse; font-size: 9px; }
  th, td { border-bottom: 1px solid #ddd; padding: 1.2mm 0; text-align: left; }
  th { color: #666; font-weight: 600; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; }
</style>
</head>
<body>${sheets}</body>
</html>`
}

export function printLotLabelHtml(html: string) {
  const w = window.open('', '_blank', 'noopener,noreferrer,width=480,height=720')
  if (!w) throw new Error('Popup bloquée — autorisez les fenêtres pour imprimer')
  w.document.open()
  w.document.write(html)
  w.document.close()
  w.focus()
  setTimeout(() => {
    w.print()
  }, 350)
}
