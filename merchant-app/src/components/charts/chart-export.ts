import html2canvas from 'html2canvas'

export type ChartSeriesDef = {
  key: string
  label: string
  color: string
  /** Comparison period: lighter/dotted stroke rendered under the primary (§8). */
  comparison?: boolean
}

function downloadBlob(filename: string, blob: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

/** CSV of x + each series value. */
export function downloadChartCsv(
  filename: string,
  rows: Array<Record<string, unknown>>,
  xKey: string,
  series: ChartSeriesDef[],
) {
  const header = [xKey, ...series.map((s) => s.label)].join(',')
  const body = rows
    .map((row) =>
      [row[xKey], ...series.map((s) => row[s.key] ?? 0)]
        .map((v) => {
          const s = String(v ?? '')
          return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(','),
    )
    .join('\n')
  downloadBlob(filename.endsWith('.csv') ? filename : `${filename}.csv`, new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8' }))
}

/** PNG snapshot of a chart card element. */
export async function downloadChartPng(filename: string, el: HTMLElement | null) {
  if (!el) return
  const canvas = await html2canvas(el, {
    backgroundColor: null,
    scale: 2,
    logging: false,
    useCORS: true,
  })
  await new Promise<void>((resolve) => {
    canvas.toBlob((blob) => {
      if (blob) downloadBlob(filename.endsWith('.png') ? filename : `${filename}.png`, blob)
      resolve()
    }, 'image/png')
  })
}
