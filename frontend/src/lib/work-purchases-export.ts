import type { WorkPurchaseRow } from '@/lib/work-purchases-api'

function safeAmount(n: unknown): number {
  const x = typeof n === 'number' ? n : Number(n)
  return Number.isFinite(x) ? x : 0
}

/** Une ligne pour PDF / tableaux (évite undefined et sauts de ligne problématiques). */
function pdfCell(v: unknown): string {
  if (v == null) return ''
  return String(v).replace(/\r\n|\n|\r/g, ' ').trim()
}

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function exportFilenameStem() {
  const d = new Date()
  return `achats_${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}`
}

function formatSpentFr(iso: string) {
  try {
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
  } catch {
    return iso
  }
}

function formatTndFr(n: number) {
  return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(n)
}

function escapeCsvCell(v: string): string {
  const s = String(v)
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  try {
    a.click()
  } finally {
    window.setTimeout(() => {
      a.remove()
      URL.revokeObjectURL(url)
    }, 400)
  }
}

export function downloadPurchasesCsv(list: WorkPurchaseRow[], isSuper: boolean) {
  const headers = isSuper
    ? ['Employé', 'Email', 'Motif', 'Description', 'Date dépense', 'Montant TND', 'Reçu']
    : ['Motif', 'Description', 'Date dépense', 'Montant TND', 'Reçu']
  const lines: string[] = [headers.map(escapeCsvCell).join(',')]
  for (const r of list) {
    const cells = isSuper
      ? [
          r.employeeFullName?.trim() || '—',
          r.employeeEmail ?? '',
          r.motive,
          r.description?.trim() || '',
          formatSpentFr(r.spentAt),
          String(safeAmount(r.amountTnd)).replace('.', ','),
          r.receiptAvailable ? 'Oui' : 'Non',
        ]
      : [
          r.motive,
          r.description?.trim() || '',
          formatSpentFr(r.spentAt),
          String(safeAmount(r.amountTnd)).replace('.', ','),
          r.receiptAvailable ? 'Oui' : 'Non',
        ]
    lines.push(cells.map((c) => escapeCsvCell(c)).join(','))
  }
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' })
  triggerBlobDownload(blob, `${exportFilenameStem()}.csv`)
}

export async function downloadPurchasesXlsx(list: WorkPurchaseRow[], isSuper: boolean) {
  const XLSX = await import('xlsx')
  const rows: Record<string, string | number | boolean>[] = []
  for (const r of list) {
    if (isSuper) {
      rows.push({
        Employé: r.employeeFullName?.trim() || '—',
        Email: r.employeeEmail ?? '',
        Motif: r.motive,
        Description: r.description?.trim() || '',
        'Date dépense': formatSpentFr(r.spentAt),
        'Montant TND': safeAmount(r.amountTnd),
        Reçu: r.receiptAvailable ? 'Oui' : 'Non',
      })
    } else {
      rows.push({
        Motif: r.motive,
        Description: r.description?.trim() || '',
        'Date dépense': formatSpentFr(r.spentAt),
        'Montant TND': safeAmount(r.amountTnd),
        Reçu: r.receiptAvailable ? 'Oui' : 'Non',
      })
    }
  }
  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Achats')
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  triggerBlobDownload(blob, `${exportFilenameStem()}.xlsx`)
}

export async function downloadPurchasesPdf(list: WorkPurchaseRow[], isSuper: boolean) {
  const jsPDF = (await import('jspdf')).default
  const autoTable = (await import('jspdf-autotable')).default
  const head = isSuper
    ? [['Employé', 'Email', 'Motif', 'Description', 'Date', 'Montant (TND)', 'Reçu']]
    : [['Motif', 'Description', 'Date', 'Montant (TND)', 'Reçu']]
  const body = list.map((r) =>
    isSuper
      ? [
          pdfCell(r.employeeFullName?.trim() || '—'),
          pdfCell(r.employeeEmail ?? ''),
          pdfCell(r.motive),
          pdfCell(r.description?.trim() || '—'),
          pdfCell(formatSpentFr(r.spentAt)),
          pdfCell(formatTndFr(safeAmount(r.amountTnd))),
          pdfCell(r.receiptAvailable ? 'Oui' : 'Non'),
        ]
      : [
          pdfCell(r.motive),
          pdfCell(r.description?.trim() || '—'),
          pdfCell(formatSpentFr(r.spentAt)),
          pdfCell(formatTndFr(safeAmount(r.amountTnd))),
          pdfCell(r.receiptAvailable ? 'Oui' : 'Non'),
        ],
  )
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.text('Liste des dépenses', 14, 12)
  doc.setFontSize(8)
  doc.setTextColor(100, 100, 100)
  doc.text(`Généré le ${formatSpentFr(new Date().toISOString())}`, 14, 18)
  doc.setTextColor(0, 0, 0)
  autoTable(doc, {
    startY: 22,
    head: head.map((row) => row.map((c) => pdfCell(c))),
    body: body,
    styles: { fontSize: 7, cellPadding: 1.2, font: 'helvetica' },
    headStyles: { fillColor: [58, 82, 38], textColor: [255, 255, 255] },
    margin: { left: 10, right: 10 },
  })
  doc.save(`${exportFilenameStem()}.pdf`)
}
