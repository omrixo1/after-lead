import { buildTablePrintHtml } from '@afterlead/shared'

import { formatAppDateTime, formatAppTime } from '@/lib/date-format'
import type { MessageKey } from '@/lib/i18n'
import { displayProductTitle } from '@/lib/variant-display'
import type { WmsTeamBoard, WmsTeamHandout, WmsTeamRange, WmsTeamWorker } from '@/lib/wms-team-api'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

export type TeamTable = { headers: string[]; rows: (string | number)[][] }

export function formatDuration(t: T, ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—'
  const total = Math.round(ms / 1000)
  if (total < 60) return t('wmsTeam.dur.s', { s: total })
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  if (h > 0) return t('wmsTeam.dur.hm', { h, m })
  return `${m}:${String(total % 60).padStart(2, '0')}`
}

export function formatRange(t: T, range: WmsTeamRange): string {
  return range.from === range.to ? range.from : t('wmsTeam.range', { from: range.from, to: range.to })
}

export function workersTable(t: T, workers: WmsTeamWorker[]): TeamTable {
  return {
    headers: [
      t('wmsTeam.col.worker'),
      t('wmsTeam.col.first'),
      t('wmsTeam.col.last'),
      t('wmsTeam.col.ordersPicked'),
      t('wmsTeam.col.itemsPicked'),
      t('wmsTeam.col.ordersPacked'),
      t('wmsTeam.col.itemsPacked'),
      t('wmsTeam.col.damaged'),
      t('wmsTeam.col.missing'),
      t('wmsTeam.col.notFound'),
      t('wmsTeam.col.avgPick'),
      t('wmsTeam.col.avgPack'),
      t('wmsTeam.col.perHour'),
      t('wmsTeam.col.idle'),
    ],
    rows: workers.map((w) => [
      w.name,
      formatAppTime(w.firstAt),
      formatAppTime(w.lastAt),
      w.ordersPicked,
      w.itemsPicked,
      w.ordersPacked,
      w.itemsPacked,
      w.damaged,
      w.missing,
      w.notFound,
      formatDuration(t, w.avgPickMs),
      formatDuration(t, w.avgPackMs),
      w.ordersPerHour ?? '',
      formatDuration(t, w.idleMs),
    ]),
  }
}

export function handoutTable(t: T, handout: WmsTeamHandout): TeamTable {
  return {
    headers: [
      t('wmsTeam.col.worker'),
      t('wmsTeam.handout.col.product'),
      t('wmsTeam.handout.col.sku'),
      t('wmsTeam.handout.col.taken'),
      t('wmsTeam.handout.col.packed'),
      t('wmsTeam.handout.col.returned'),
      t('wmsTeam.handout.col.declared'),
      t('wmsTeam.handout.col.inProgress'),
      t('wmsTeam.handout.col.difference'),
    ],
    rows: handout.workers.flatMap((w) =>
      w.lines.map((l) => [
        w.name,
        productLabel(l.product, l.variant),
        l.sku ?? '',
        l.taken,
        l.packed,
        l.returned,
        l.declared,
        l.inProgress,
        l.difference,
      ]),
    ),
  }
}

export function productLabel(product: string, variant: string): string {
  return displayProductTitle(product, variant)
}

function csvCell(v: string | number): string {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadTeamCsv(filename: string, table: TeamTable) {
  const lines = [table.headers, ...table.rows].map((r) => r.map(csvCell).join(','))
  saveBlob(new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' }), filename)
}

export async function downloadTeamXlsx(filename: string, sheets: { name: string; table: TeamTable }[]) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const s of sheets) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([s.table.headers, ...s.table.rows]), s.name.slice(0, 31))
  }
  XLSX.writeFile(wb, filename)
}

export function teamSummaryHtml(t: T, board: WmsTeamBoard, lang: string): string {
  const s = board.summary
  const title = t('wmsTeam.print.summaryTitle')
  return buildTablePrintHtml({
    lang,
    title,
    sections: [
      {
        title,
        meta: printMeta(t, board.range),
        kpis: [
          [t('wmsTeam.kpi.orders'), `${s.ordersPicked} / ${s.ordersPacked}`],
          [t('wmsTeam.kpi.items'), `${s.itemsPicked} / ${s.itemsPacked}`],
          [t('wmsTeam.kpi.damaged'), s.damaged],
          [t('wmsTeam.kpi.missing'), s.missing],
          [t('wmsTeam.kpi.notFound'), s.notFound],
          [t('wmsTeam.kpi.returned'), s.returned],
          [t('wmsTeam.kpi.gap'), s.gap],
          [
            t('wmsTeam.kpi.avgTime'),
            t('wmsTeam.kpi.avgTimeValue', { pick: formatDuration(t, s.avgPickMs), pack: formatDuration(t, s.avgPackMs) }),
          ],
          [t('wmsTeam.kpi.cadence'), s.ordersPerHour != null ? t('wmsTeam.kpi.cadenceValue', { n: s.ordersPerHour }) : '—'],
          [t('wmsTeam.kpi.late'), s.lateOrders],
        ],
        table: { ...workersTable(t, board.workers), numericFrom: 3 },
      },
    ],
  })
}

function printMeta(t: T, range: WmsTeamRange): string {
  return `${t('wmsTeam.print.period', { range: formatRange(t, range) })} · ${t('wmsTeam.print.generated', { date: formatAppDateTime(new Date()) })}`
}

export function handoutHtml(t: T, handout: WmsTeamHandout, lang: string, userId?: string): string {
  const headers = handoutTable(t, { ...handout, workers: [] }).headers.slice(1)
  const workers = userId ? handout.workers.filter((w) => w.userId === userId) : handout.workers
  return buildTablePrintHtml({
    lang,
    title: t('wmsTeam.tab.handout'),
    sections: workers.map((w) => ({
      title: t('wmsTeam.handout.sheetTitle', { name: w.name }),
      meta: printMeta(t, handout.range),
      table: {
        headers,
        rows: w.lines.map((l) => [
          productLabel(l.product, l.variant),
          l.sku ?? '',
          l.taken,
          l.packed,
          l.returned,
          l.declared,
          l.inProgress,
          l.difference,
        ]),
        numericFrom: 2,
        alertColumn: 7,
      },
      signatures: [t('wmsTeam.handout.signWorker'), t('wmsTeam.handout.signManager')],
    })),
  })
}
