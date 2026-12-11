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
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { fetchWmsTeamHandout, type WmsTeamFilters, type WmsTeamHandoutRow } from '@/lib/wms-team-api'
import { downloadTeamCsv, downloadTeamXlsx, handoutGap, handoutTable } from '@/lib/wms-team-export'

const COLS: { key: MessageKey; value: (r: WmsTeamHandoutRow) => number }[] = [
  { key: 'wmsTeam.handout.col.taken', value: (r) => r.taken },
  { key: 'wmsTeam.handout.col.parcels', value: (r) => r.parcels },
  { key: 'wmsTeam.handout.col.prepacked', value: (r) => r.prepacked },
  { key: 'wmsTeam.handout.col.returnedGood', value: (r) => r.returnedGood },
  { key: 'wmsTeam.handout.col.returnedDamaged', value: (r) => r.returnedDamaged },
]

function handoutLink(id: string) {
  return `/app/wms/dotations?h=${encodeURIComponent(id)}`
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
  const total = (pick: (r: WmsTeamHandoutRow) => number) => h.items.reduce((n, r) => n + pick(r), 0)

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
        <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('wmsTeam.col.worker')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('wmsTeam.handout.col.date')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('wmsTeam.handout.col.status')}</th>
                {COLS.map((c) => (
                  <th key={c.key} className="px-3 py-2 text-end font-medium">
                    {t(c.key)}
                  </th>
                ))}
                <th className="px-3 py-2 text-end font-medium">{t('wmsTeam.handout.col.gap')}</th>
              </tr>
            </thead>
            <tbody>
              {h.items.map((r) => {
                const gap = handoutGap(r)
                return (
                  <tr
                    key={r.handoutId}
                    className={cn(
                      'border-t border-neutral-100 dark:border-white/[0.06]',
                      gap > 0 && 'bg-red-50 dark:bg-red-950/30',
                    )}
                  >
                    <td className="px-3 py-2">
                      <Link to={handoutLink(r.handoutId)} className="flex items-center gap-2 font-medium hover:underline">
                        <Avatar name={r.name} size="sm" />
                        <span className="truncate">{r.name}</span>
                      </Link>
                      {r.closeNote ? <p className="mt-0.5 truncate text-xs text-neutral-500">{r.closeNote}</p> : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums text-neutral-600 dark:text-neutral-300">
                      {r.date} · {t(`wmsTeam.handout.shift.${r.shift}`)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge
                        tone={r.overdue ? 'warning' : r.status === 'OPEN' ? 'info' : 'success'}
                        progress={r.status === 'OPEN' || r.overdue ? 'partial' : 'complete'}
                      >
                        {r.overdue ? t('wmsTeam.handout.status.overdue') : t(`wmsTeam.handout.status.${r.status}`)}
                      </StatusBadge>
                    </td>
                    {COLS.map((c) => (
                      <td key={c.key} className={cn('px-3 py-2 text-end tabular-nums', !c.value(r) && 'text-neutral-400')}>
                        {c.value(r)}
                      </td>
                    ))}
                    <td
                      className={cn(
                        'px-3 py-2 text-end font-semibold tabular-nums',
                        gap > 0 ? 'text-red-600 dark:text-red-400' : 'text-neutral-400',
                      )}
                    >
                      {gap}
                    </td>
                  </tr>
                )
              })}
              <tr className="border-t border-neutral-200 font-medium dark:border-white/[0.1]">
                <td className="px-3 py-2" colSpan={3}>
                  {t('wmsTeam.handout.total')}
                </td>
                {COLS.map((c) => (
                  <td key={c.key} className="px-3 py-2 text-end tabular-nums">
                    {total(c.value)}
                  </td>
                ))}
                <td className={cn('px-3 py-2 text-end tabular-nums', total(handoutGap) > 0 && 'text-red-600 dark:text-red-400')}>
                  {total(handoutGap)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
