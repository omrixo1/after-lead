// i18n-ignore-file — print HTML for demo cash payment sheets.
import { millimesToLabel } from '@/lib/hr-format'
import type { HrPayslipLine } from '@/lib/hr-types'

function esc(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function openCashPaymentEtatPdf(args: {
  title: string
  periodLabel: string
  companyName: string
  signatureLabel: string
  lines: HrPayslipLine[]
}) {
  const rows = args.lines
    .filter((l) => !l.excluded && l.paymentMode === 'CASH')
    .map(
      (l) => `
      <tr>
        <td>${esc(l.employeeName)}</td>
        <td style="text-align:right">${esc(millimesToLabel(l.netMillimes))} TND</td>
        <td>${l.paidAt ? esc(l.paidAt.slice(0, 10)) : '—'}</td>
        <td style="height:36px;border-bottom:1px solid #ccc"></td>
      </tr>`,
    )
    .join('')
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(args.title)}</title>
    <style>
      body{font-family:system-ui,sans-serif;padding:32px;color:#111}
      h1{font-size:18px;margin:0 0 4px}
      p{margin:0 0 16px;color:#555;font-size:13px}
      table{width:100%;border-collapse:collapse;font-size:13px}
      th,td{border:1px solid #ddd;padding:8px;text-align:left}
      th{background:#f6f6f6}
    </style></head><body>
    <h1>${esc(args.title)}</h1>
    <p>${esc(args.companyName)} · ${esc(args.periodLabel)}</p>
    <table>
      <thead><tr><th>Nom</th><th>Montant</th><th>Date</th><th>${esc(args.signatureLabel)}</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4">—</td></tr>'}</tbody>
    </table>
    <script>window.onload=()=>window.print()</script>
    </body></html>`
  const w = window.open('', '_blank', 'noopener,noreferrer,width=900,height=700')
  if (!w) return
  w.document.write(html)
  w.document.close()
}

export function openCashReceiptPdf(args: {
  title: string
  companyName: string
  periodLabel: string
  line: HrPayslipLine
}) {
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(args.title)}</title>
    <style>
      body{font-family:system-ui,sans-serif;padding:40px;color:#111;max-width:420px}
      h1{font-size:16px;margin:0 0 12px}
      .row{display:flex;justify-content:space-between;margin:6px 0;font-size:13px}
      .sig{margin-top:48px;border-top:1px solid #ccc;padding-top:8px;font-size:12px;color:#666}
    </style></head><body>
    <h1>${esc(args.title)}</h1>
    <div class="row"><span>${esc(args.companyName)}</span><span>${esc(args.periodLabel)}</span></div>
    <div class="row"><span>${esc(args.line.employeeName)}</span><strong>${esc(millimesToLabel(args.line.netMillimes))} TND</strong></div>
    <div class="row"><span>Date</span><span>${args.line.paidAt ? esc(args.line.paidAt.slice(0, 10)) : '—'}</span></div>
    <div class="sig">Signature</div>
    <script>window.onload=()=>window.print()</script>
    </body></html>`
  const w = window.open('', '_blank', 'noopener,noreferrer,width=480,height=640')
  if (!w) return
  w.document.write(html)
  w.document.close()
}
