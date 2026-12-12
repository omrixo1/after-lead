import { useMemo } from 'react'
import { Avatar } from '@afterlead/ui'

import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { formatAppTime } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { WmsTeamWorker } from '@/lib/wms-team-api'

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

  const columns = useMemo((): Array<DataTableColumn<WmsTeamWorker>> => {
    const cols: Array<DataTableColumn<WmsTeamWorker>> = [
      {
        id: 'worker',
        header: t('wmsTeam.col.worker'),
        primary: true,
        hasSubtitle: false,
        secondary: false,
        cell: (w) => (
          <button
            type="button"
            className="flex min-w-0 items-center gap-2 text-start font-medium hover:underline"
            onClick={(e) => {
              e.stopPropagation()
              onOpen(w.userId)
            }}
          >
            <Avatar name={w.name} size="sm" />
            <span className="truncate">{w.name}</span>
          </button>
        ),
      },
      {
        id: 'first',
        header: t('wmsTeam.col.first'),
        secondary: true,
        sortValue: (w) => w.firstAt,
        cell: (w) => <span className="text-content-secondary">{formatAppTime(w.firstAt)}</span>,
      },
      {
        id: 'last',
        header: t('wmsTeam.col.last'),
        secondary: true,
        sortValue: (w) => w.lastAt,
        cell: (w) => <span className="text-content-secondary">{formatAppTime(w.lastAt)}</span>,
      },
    ]
    for (const c of NUMERIC_COLS) {
      cols.push({
        id: c.key,
        header: t(c.key),
        align: 'end',
        secondary: true,
        sortValue: (w) => c.value(w),
        cell: (w) => {
          const v = c.value(w)
          return (
            <span
              className={cn(
                c.alert && v > 0 && 'font-semibold text-red-600 dark:text-red-400',
                !v && 'text-content-secondary',
              )}
            >
              {v}
            </span>
          )
        },
      })
    }
    cols.push({
      id: 'perHour',
      header: t('wmsTeam.col.perHour'),
      align: 'end',
      secondary: true,
      sortValue: (w) => w.ordersPerHour ?? null,
      cell: (w) => <span className="font-medium">{w.ordersPerHour ?? '—'}</span>,
    })
    return cols
  }, [t, onOpen])

  return (
    <DataTable
      rows={workers}
      columns={columns}
      rowKey={(w) => w.userId}
      onRowClick={(w) => onOpen(w.userId)}
      pageSize={50}
      aria-label={t('wmsTeam.col.worker')}
    />
  )
}