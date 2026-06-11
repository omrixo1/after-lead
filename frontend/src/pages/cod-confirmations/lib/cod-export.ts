export type ExportRow = Record<string, string | number>

export function toCsvCell(v: string | number): string {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function downloadTextFile(filename: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function exportRowsCsv(rows: ExportRow[], filename: string) {
  if (rows.length === 0) return
  const headers = Object.keys(rows[0])
  const body = rows.map((r) => headers.map((h) => toCsvCell(r[h] ?? '')).join(',')).join('\n')
  downloadTextFile(filename, 'text/csv;charset=utf-8', `\uFEFF${headers.join(',')}\n${body}\n`)
}

export async function exportRowsXlsx(rows: ExportRow[], filename: string) {
  if (rows.length === 0) return
  const XLSX = await import('xlsx')
  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Confirmations')
  XLSX.writeFile(wb, filename)
}

export async function exportRowsPdf(rows: ExportRow[], filename: string, title: string) {
  if (rows.length === 0) return
  const jsPDF = (await import('jspdf')).default
  const autoTable = (await import('jspdf-autotable')).default
  const headers = Object.keys(rows[0])
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  doc.setFontSize(12)
  doc.text(title, 40, 36)
  autoTable(doc, {
    startY: 48,
    head: [headers],
    body: rows.map((r) => headers.map((h) => String(r[h] ?? ''))),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [58, 82, 38] },
  })
  doc.save(filename)
}
