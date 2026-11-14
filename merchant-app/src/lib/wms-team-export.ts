import { buildTablePrintHtml } from '@afterlead/shared'

import { formatAppDateTime, formatAppTime } from '@/lib/date-format'
import type { MessageKey } from '@/lib/i18n'
import { displayProductTitle } from '@/lib/variant-display'
import type { WmsTeamBoard, WmsTeamHandout, WmsTeamHandoutRow, WmsTeamRange, WmsTeamWorker } from '@/lib/wms-team-api'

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
      t('wmsTeam.col.parcelsPrepacked'),
      t('wmsTeam.col.handoutReturned'),
      t('wmsTeam.col.handoutDamaged'),
      t('wmsTeam.col.handoutMissing'),
      t('wmsTeam.col.ordersFromParcels'),
      t('wmsTeam.col.ordersPackedNormal'),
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
      w.parcelsPrepacked,
      w.handoutReturned,
      w.handoutDamaged,
      w.handoutMissing,
      w.ordersFromParcels,
      w.ordersPackedNormal,
    ]),
  }
}

/** Écart of a handout: still held while open, booked loss once closed. */
export function handoutGap(row: Pick<WmsTeamHandoutRow, 'held' | 'lost'>): number {
  return row.held + row.lost
}

export function handoutTable(t: T, handout: WmsTeamHandout): TeamTable {
  return {
    headers: [
      t('wmsTeam.col.worker'),
      t('wmsTeam.handout.col.date'),
      t('wmsTeam.handout.col.status'),
      t('wmsTeam.handout.col.taken'),
      t('wmsTeam.handout.col.parcels'),
      t('wmsTeam.handout.col.prepacked'),
      t('wmsTeam.handout.col.returnedGood'),
      t('wmsTeam.handout.col.returnedDamaged'),
      t('wmsTeam.handout.col.gap'),
      t('wmsTeam.handout.col.note'),
    ],
    rows: handout.items.map((r) => [
      r.name,
      `${r.date} · ${t(`wmsTeam.handout.shift.${r.shift}`)}`,
      t(`wmsTeam.handout.status.${r.status}`),
      r.taken,
      r.parcels,
      r.prepacked,
      r.returnedGood,
      r.returnedDamaged,
      handoutGap(r),
      r.closeNote ?? '',
    ]),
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
          [t('wmsTeam.kpi.parcels'), s.parcelsPrepacked],
          [t('wmsTeam.kpi.fromParcels'), s.ordersFromParcels],
          [t('wmsTeam.kpi.handoutMissing'), s.handoutMissing],
        ],
        table: { ...workersTable(t, board.workers), numericFrom: 3 },
      },
    ],
  })
}

function printMeta(t: T, range: WmsTeamRange): string {
  return `${t('wmsTeam.print.period', { range: formatRange(t, range) })} · ${t('wmsTeam.print.generated', { date: formatAppDateTime(new Date()) })}`
}
