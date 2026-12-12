import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { AlertTriangle, ClipboardList, Download, ExternalLink } from 'lucide-react'
import {
  Avatar,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  StatusBadge,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { TablePageSkeleton } from '@/components/skeletons/page-skeletons'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  fetchWmsTeamHandout,
  type WmsTeamFilters,
  type WmsTeamHandout,
  type WmsTeamHandoutRow,
} from '@/lib/wms-team-api'
import { downloadTeamCsv, downloadTeamXlsx, handoutGap, handoutTable } from '@/lib/wms-team-export'

const COLS: { key: MessageKey; value: (r: WmsTeamHandoutRow) => number }[] = [
  { key: 'wmsTeam.handout.col.taken', value: (r) => r.taken },
  { key: 'wmsTeam.handout.col.parcels', value: (r) => r.parcels },
  { key: 'wmsTeam.handout.col.prepacked', value: (r) => r.prepacked },
  { key: 'wmsTeam.handout.col.returnedGood', value: (r) => r.returnedGood },
  { key: 'wmsTeam.handout.col.returnedDamaged', value: (r) => r.returnedDamaged },
]

type TableRow = WmsTeamHandoutRow & { id: string }

function handoutLink(id: string) {
  return `/app/wms/dotations?h=${encodeURIComponent(id)}`
}

function sum(items: WmsTeamHandoutRow[], pick: (r: WmsTeamHandoutRow) => number) {
  return items.reduce((n, r) => n + pick(r), 0)
}

function HandoutTable({ h }: { h: WmsTeamHandout }) {
  const { t } = useI18n()

  const rows = useMemo((): TableRow[] => {
    const data = h.items.map((r) => ({ ...r, id: r.handoutId }))
    const totalRow: TableRow = {
      id: '__total__',
      handoutId: '__total__',
      userId: '',
      name: '',
      date: '',
      shift: 'morning',
      status: 'CLOSED',
      warehouse: { id: '', name: '' },
      openedAt: '',
      closedAt: null,
      closeNote: null,
      taken: sum(h.items, (r) => r.taken),
      prepacked: sum(h.items, (r) => r.prepacked),
      parcels: sum(h.items, (r) => r.parcels),
      returnedGood: sum(h.items, (r) => r.returnedGood),
      returnedDamaged: sum(h.items, (r) => r.returnedDamaged),
      lost: sum(h.items, (r) => r.lost),
      held: sum(h.items, (r) => r.held),
      overdue: false,
    }
    return [...data, totalRow]
  }, [h.items])

  const gapTotal = useMemo(() => sum(h.items, handoutGap), [h.items])

  const columns = useMemo((): Array<DataTableColumn<TableRow>> => {
    const cols: Array<DataTableColumn<TableRow>> = [
      {
        id: 'worker',
        header: t('wmsTeam.col.worker'),
        primary: true,
        hasSubtitle: true,
        secondary: false,
        cell: (r) =>
          r.id === '__total__' ? (
            <span className="font-medium">{t('wmsTeam.handout.total')}</span>
          ) : (
            <span className="flex min-w-0 flex-col">
              <Link to={handoutLink(r.handoutId)} className="flex items-center gap-2 font-medium hover:underline">
                <Avatar name={r.name} size="sm" />
                <span className="truncate">{r.name}</span>
              </Link>
              {r.closeNote ? (
                <span className="truncate text-body-xs text-content-secondary">{r.closeNote}</span>
              ) : null}
            </span>
          ),
      },
      {
        id: 'date',
        header: t('wmsTeam.handout.col.date'),
        secondary: false,
        cell: (r) =>
          r.id === '__total__' ? null : (
            <span className="whitespace-nowrap text-content-secondary">
              {r.date} · {t(`wmsTeam.handout.shift.${r.shift}`)}
            </span>
          ),
      },
      {
        id: 'status',
        header: t('wmsTeam.handout.col.status'),
        secondary: false,
        cell: (r) =>
          r.id === '__total__' ? null : (
            <StatusBadge
              tone={r.overdue ? 'warning' : r.status === 'OPEN' ? 'info' : 'success'}
              progress={r.status === 'OPEN' || r.overdue ? 'partial' : 'complete'}
            >
              {r.overdue ? t('wmsTeam.handout.status.overdue') : t(`wmsTeam.handout.status.${r.status}`)}
            </StatusBadge>
          ),
      },
    ]
    for (const c of COLS) {
      cols.push({
        id: c.key,
        header: t(c.key),
        align: 'end',
        secondary: true,
        cell: (r) => {
          const v = c.value(r)
          return <span className={cn(!v && r.id !== '__total__' && 'text-content-secondary')}>{v}</span>
        },
      })
    }
    cols.push({
      id: 'gap',
      header: t('wmsTeam.handout.col.gap'),
      align: 'end',
      secondary: true,
      cell: (r) => {
        const gap = r.id === '__total__' ? gapTotal : handoutGap(r)
        return (
          <span
            className={cn(
              'font-semibold',
              gap > 0 ? 'text-red-600 dark:text-red-400' : 'text-content-secondary',
            )}
          >
            {gap}
          </span>
        )
      },
    })
    return cols
  }, [t, gapTotal])

  return (
    <DataTable rows={rows} columns={columns} rowKey={(r) => r.id} pageSize={100} aria-label={t('wmsTeam.tab.handout')} />
  )
}

/** Analytique › Entrepôt › Dotations: per-handout reconciliation of the period + open-handout alert. */
export function WmsTeamHandout({
  filters,
  ready,
  fileBase,
}: {
  filters: WmsTeamFilters
  ready: boolean
  fileBase: string
}) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const q = useQuery({
    queryKey: scope ? queryKeys.orders.wmsTeam(scope, 'handout', filters) : ['orders', 'wmsTeam', 'handout', 'disabled'],
    queryFn: () => fetchWmsTeamHandout(token!, filters),
    enabled: Boolean(token && scope && ready),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const h = q.data

  if (!h) return q.isLoading ? <TablePageSkeleton /> : null

  const file = `${fileBase}-dotations`

  return (
    <div className="flex flex-col gap-3">
      {h.alerts.length > 0 ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <p className="mb-1 flex items-center gap-1.5 font-medium">
            <AlertTriangle className="size-3.5" />
            {t('wmsTeam.handout.alert', { n: h.alerts.length })}
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {h.alerts.map((a) => (
              <li key={a.handoutId}>
                <Link
                  to={handoutLink(a.handoutId)}
                  className="inline-flex items-center gap-1 rounded-md bg-white/70 px-1.5 py-0.5 underline-offset-2 hover:underline dark:bg-white/10"
                >
                  <span className="font-medium">{a.name}</span>
                  <span className="tabular-nums opacity-75">
                    {a.date} · {t(`wmsTeam.handout.shift.${a.shift}`)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-xs text-neutral-500">{t('wmsTeam.handout.intro')}</p>
        <Button variant="secondary" size="sm" asChild>
          <Link to="/app/wms/dotations">
            <ExternalLink className="size-4" />
            {t('wmsTeam.handout.manage')}
          </Link>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="sm" disabled={h.items.length === 0}>
              <Download className="size-4" />
              {t('wmsTeam.export')}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => downloadTeamCsv(`${file}.csv`, handoutTable(t, h))}>
              {t('wmsTeam.export.csv')}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                void downloadTeamXlsx(`${file}.xlsx`, [{ name: t('wmsTeam.tab.handout'), table: handoutTable(t, h) }])
              }
            >
              {t('wmsTeam.export.xlsx')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {h.items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={t('wmsTeam.handout.empty.title')}
          description={t('wmsTeam.handout.empty.body')}
        />
      ) : (
        <HandoutTable h={h} />
      )}
    </div>
  )
}