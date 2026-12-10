import { Avatar } from '@afterlead/ui'

import { dt, dtFont } from '@/components/data-table'
import { formatAppTime } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { WmsTeamWorker } from '@/lib/wms-team-api'

const NUM = 'whitespace-nowrap px-3 py-2 text-end tabular-nums'

/** ≤ 10 columns; the rest live in the worker drawer. */
const NUMERIC_COLS: { key: MessageKey; value: (w: WmsTeamWorker) => number; alert?: boolean }[] = [
  { key: 'wmsTeam.col.ordersPicked', value: (w) => w.ordersPicked },
  { key: 'wmsTeam.col.ordersPacked', value: (w) => w.ordersPacked },
  { key: 'wmsTeam.col.itemsPacked', value: (w) => w.itemsPacked },
  { key: 'wmsTeam.col.damaged', value: (w) => w.damaged, alert: true },
  { key: 'wmsTeam.col.missing', value: (w) => w.missing, alert: true },
  { key: 'wmsTeam.col.parcelsPrepacked', value: (w) => w.parcelsPrepacked },
]

export function WmsTeamWorkersTable({
  workers,
  onOpen,
}: {
  workers: WmsTeamWorker[]
  idleAfterMinutes: number
  onOpen: (userId: string) => void
}) {
  const { t } = useI18n()
  return (
    <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card" style={dtFont}>
      <table className="w-full min-w-[880px] text-start text-body-md">
        <thead className="border-b border-neutral-200 bg-white/85 text-body-xs uppercase tracking-[0.04em] text-neutral-500 dark:border-white/[0.08] dark:bg-neutral-900/85">
          <tr>
            <th className="sticky start-0 z-10 bg-inherit px-3 py-2 text-start">{t('wmsTeam.col.worker')}</th>
            <th className="px-3 py-2 text-start">{t('wmsTeam.col.first')}</th>
            <th className="px-3 py-2 text-start">{t('wmsTeam.col.last')}</th>
            {NUMERIC_COLS.map((c) => (
              <th key={c.key} className="px-3 py-2 text-end">
                {t(c.key)}
              </th>
            ))}
            <th className="px-3 py-2 text-end">{t('wmsTeam.col.perHour')}</th>
          </tr>
        </thead>
        <tbody>
          {workers.map((w) => (
            <tr
              key={w.userId}
              className="cursor-pointer border-t border-neutral-100 hover:bg-neutral-50 dark:border-white/[0.06] dark:hover:bg-white/[0.03]"
              onClick={() => onOpen(w.userId)}
            >
              <td className="sticky start-0 z-10 bg-surface-2 px-3 py-2">
                <button
                  type="button"
                  className="flex items-center gap-2 text-start font-medium hover:underline"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpen(w.userId)
                  }}
                >
                  <Avatar name={w.name} size="sm" />
                  <span className="truncate">{w.name}</span>
                </button>
              </td>
              <td className={cn('whitespace-nowrap px-3 py-2 tabular-nums', dt.secondary)}>{formatAppTime(w.firstAt)}</td>
              <td className={cn('whitespace-nowrap px-3 py-2 tabular-nums', dt.secondary)}>{formatAppTime(w.lastAt)}</td>
              {NUMERIC_COLS.map((c) => {
                const v = c.value(w)
                return (
                  <td
                    key={c.key}
                    className={cn(NUM, dt.nums, c.alert && v > 0 && 'font-semibold text-red-600 dark:text-red-400', !v && dt.tertiary)}
                  >
                    {v}
                  </td>
                )
              })}
              <td className={cn(NUM, dt.nums, 'font-medium')}>{w.ordersPerHour ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
