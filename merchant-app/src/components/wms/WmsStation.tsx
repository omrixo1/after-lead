import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ClipboardList } from 'lucide-react'
import { DataTable, DataTableCell, DataTableRow, EmptyState, PageHeader, dt } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/** WMS scan station page: full width, header with a breadcrumb back to the list and (?) help. */
export function WmsStation({
  title,
  help,
  back,
  meta,
  children,
}: {
  title: string
  help?: string
  back?: { to: string; label: string }
  meta?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex w-full flex-col p-4 md:p-5">
      <PageHeader
        title={title}
        help={help}
        meta={meta}
        breadcrumb={back ? [<Link key="back" to={back.to}>{back.label}</Link>] : undefined}
      />
      {children}
    </div>
  )
}

/** Active task: the step to scan on the start side, the path / lines next to it on wide screens. */
export function WmsStationColumns({ children }: { children: ReactNode }) {
  return (
    <div className="grid flex-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">{children}</div>
  )
}

export type WmsTaskRow = {
  id: string
  to: string
  title: ReactNode
  status: string
  done: number
  total: number
}

/** Open tasks of a station as a table; a row opens the task. */
export function WmsTaskTable({ rows, label, empty }: { rows: WmsTaskRow[]; label: string; empty: string }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  return (
    <DataTable
      label={label}
      density="compact"
      isEmpty={rows.length === 0}
      empty={<EmptyState icon={ClipboardList} title={empty} size="compact" className="mx-auto max-w-md" />}
      columns={[
        { id: 'task', header: t('wms.st.col.task'), width: '50%' },
        { id: 'status', header: t('wms.st.col.status'), width: '25%' },
        { id: 'progress', header: t('wms.st.col.progress'), width: '25%', align: 'end' },
      ]}
    >
      {rows.map((row) => {
        const pct = row.total > 0 ? Math.round((row.done / row.total) * 100) : 0
        return (
          <DataTableRow key={row.id} onOpen={() => navigate(row.to)}>
            <DataTableCell>
              <Link to={row.to} className={cn('font-medium', dt.primary)}>
                {row.title}
              </Link>
            </DataTableCell>
            <DataTableCell className={dt.secondary}>{row.status}</DataTableCell>
            <DataTableCell align="end">
              <span className="inline-flex items-center gap-2">
                <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-neutral-100 sm:inline-block dark:bg-white/10">
                  <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                </span>
                <span className={dt.nums}>
                  {row.done}/{row.total}
                </span>
              </span>
            </DataTableCell>
          </DataTableRow>
        )
      })}
    </DataTable>
  )
}
