import { Avatar, HelpTooltip } from '@afterlead/ui'

import { dt, dtFont } from '@/components/data-table'
import { formatAppTime } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { WmsTeamWorker } from '@/lib/wms-team-api'
import { formatDuration } from '@/lib/wms-team-export'

const NUM = 'whitespace-nowrap px-3 py-2 text-end tabular-nums'

const NUMERIC_COLS: { key: MessageKey; value: (w: WmsTeamWorker) => number; alert?: boolean }[] = [
  { key: 'wmsTeam.col.ordersPicked', value: (w) => w.ordersPicked },
  { key: 'wmsTeam.col.itemsPicked', value: (w) => w.itemsPicked },
  { key: 'wmsTeam.col.ordersPacked', value: (w) => w.ordersPacked },
  { key: 'wmsTeam.col.ordersFromParcels', value: (w) => w.ordersFromParcels },
  { key: 'wmsTeam.col.ordersPackedNormal', value: (w) => w.ordersPackedNormal },
  { key: 'wmsTeam.col.itemsPacked', value: (w) => w.itemsPacked },
  { key: 'wmsTeam.col.damaged', value: (w) => w.damaged, alert: true },
  { key: 'wmsTeam.col.missing', value: (w) => w.missing, alert: true },
  { key: 'wmsTeam.col.notFound', value: (w) => w.notFound, alert: true },
  { key: 'wmsTeam.col.parcelsPrepacked', value: (w) => w.parcelsPrepacked },
  { key: 'wmsTeam.col.handoutReturned', value: (w) => w.handoutReturned },
  { key: 'wmsTeam.col.handoutDamaged', value: (w) => w.handoutDamaged, alert: true },
  { key: 'wmsTeam.col.handoutMissing', value: (w) => w.handoutMissing, alert: true },
]

export function WmsTeamWorkersTable({
  workers,
  idleAfterMinutes,
  onOpen,
}: {
  workers: WmsTeamWorker[]
  idleAfterMinutes: number
  onOpen: (userId: string) => void
}) {
  const { t } = useI18n()
  return (
    <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card" style={dtFont}>
      <table className="w-full min-w-[1440px] text-start text-[13px]">
        <thead className="border-b border-neutral-200 bg-white/85 text-[11px] font-medium uppercase tracking-[0.04em] text-neutral-500 dark:border-white/[0.08] dark:bg-neutral-900/85">
          <tr>
            <th className="sticky start-0 z-10 bg-inherit px-3 py-2 text-start">{t('wmsTeam.col.worker')}</th>
            <th className="px-3 py-2 text-start">{t('wmsTeam.col.first')}</th>
            <th className="px-3 py-2 text-start">{t('wmsTeam.col.last')}</th>
            {NUMERIC_COLS.map((c) => (
              <th key={c.key} className="px-3 py-2 text-end">
                {t(c.key)}
              </th>
            ))}
            <th className="px-3 py-2 text-end">{t('wmsTeam.col.avgPick')}</th>
            <th className="px-3 py-2 text-end">{t('wmsTeam.col.avgPack')}</th>
            <th className="px-3 py-2 text-end">{t('wmsTeam.col.perHour')}</th>
            <th className="px-3 py-2 text-end">
              <span className="inline-flex items-center gap-1">
                {t('wmsTeam.col.idle')}
                <HelpTooltip text={t('wmsTeam.idleHelp', { m: idleAfterMinutes })} />
              </span>
            </th>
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
              <td className={cn(NUM, dt.nums)}>{formatDuration(t, w.avgPickMs)}</td>
              <td className={cn(NUM, dt.nums)}>{formatDuration(t, w.avgPackMs)}</td>
              <td className={cn(NUM, dt.nums, 'font-medium')}>{w.ordersPerHour ?? '—'}</td>
              <td className={cn(NUM, dt.nums, dt.secondary)}>{w.idleMs > 0 ? formatDuration(t, w.idleMs) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
