import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { ClipboardList, Download, Printer } from 'lucide-react'
import {
  Avatar,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  StatusBadge,
  toast,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { TablePageSkeleton } from '@/components/skeletons/page-skeletons'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { fetchWmsTeamHandout, type WmsTeamFilters, type WmsTeamHandoutLine } from '@/lib/wms-team-api'
import { downloadTeamCsv, downloadTeamXlsx, handoutHtml, handoutTable, productLabel } from '@/lib/wms-team-export'
import { printHtmlDocument } from '@/print/run-print'

const COLS: { key: MessageKey; value: (l: WmsTeamHandoutLine) => number }[] = [
  { key: 'wmsTeam.handout.col.taken', value: (l) => l.taken },
  { key: 'wmsTeam.handout.col.packed', value: (l) => l.packed },
  { key: 'wmsTeam.handout.col.returned', value: (l) => l.returned },
  { key: 'wmsTeam.handout.col.declared', value: (l) => l.declared },
  { key: 'wmsTeam.handout.col.inProgress', value: (l) => l.inProgress },
]

function sum(lines: WmsTeamHandoutLine[], pick: (l: WmsTeamHandoutLine) => number) {
  return lines.reduce((acc, l) => acc + pick(l), 0)
}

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
  const { t, locale } = useI18n()
  const q = useQuery({
    queryKey: scope ? queryKeys.orders.wmsTeam(scope, 'handout', filters) : ['orders', 'wmsTeam', 'handout', 'disabled'],
    queryFn: () => fetchWmsTeamHandout(token!, filters),
    enabled: Boolean(token && scope && ready),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const h = q.data

  async function print(userId?: string) {
    if (!h) return
    const res = await printHtmlDocument(handoutHtml(t, h, locale, userId), {
      toastMessage: null,
      expectedPages: userId ? 1 : Math.max(1, h.workers.length),
      pageSelector: '.sheet',
    })
    if (!res.printed && !res.openedPreview && res.error) toast.error(t('wmsTeam.print.failed'))
  }

  if (!h) return q.isLoading ? <TablePageSkeleton /> : null

  const file = `${fileBase}-sortie`

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[12px] text-neutral-500">{t('wmsTeam.handout.intro')}</p>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="sm" disabled={h.workers.length === 0}>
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
        <Button variant="secondary" size="sm" disabled={h.workers.length === 0} onClick={() => void print()}>
          <Printer className="size-4" />
          {t('wmsTeam.handout.printAll')}
        </Button>
      </div>

      {h.workers.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={t('wmsTeam.handout.empty.title')}
          description={t('wmsTeam.handout.empty.body')}
        />
      ) : (
        h.workers.map((w) => {
          const diffs = w.lines.filter((l) => l.difference !== 0).length
          return (
            <div key={w.userId} className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
              <div className="flex flex-wrap items-center gap-2 border-b border-surface-border px-3 py-2">
                <Avatar name={w.name} size="sm" />
                <span className="font-semibold">{w.name}</span>
                <StatusBadge tone={diffs ? 'red' : 'green'}>
                  {diffs ? t('wmsTeam.handout.diff', { n: diffs }) : t('wmsTeam.handout.ok')}
                </StatusBadge>
                <Button variant="ghost" size="sm" className="ms-auto" onClick={() => void print(w.userId)}>
                  <Printer className="size-4" />
                  {t('wmsTeam.handout.print')}
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-[13px]">
                  <thead className="text-[11px] uppercase tracking-[0.04em] text-neutral-500">
                    <tr>
                      <th className="px-3 py-1.5 text-start font-medium">{t('wmsTeam.handout.col.product')}</th>
                      {COLS.map((c) => (
                        <th key={c.key} className="px-3 py-1.5 text-end font-medium">
                          {t(c.key)}
                        </th>
                      ))}
                      <th className="px-3 py-1.5 text-end font-medium">{t('wmsTeam.handout.col.difference')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {w.lines.map((l) => (
                      <tr
                        key={l.variantId}
                        className={cn(
                          'border-t border-neutral-100 dark:border-white/[0.06]',
                          l.difference !== 0 && 'bg-red-50 dark:bg-red-950/30',
                        )}
                      >
                        <td className="px-3 py-1.5">
                          <div className="font-medium">{productLabel(l.product, l.variant)}</div>
                          {l.sku ? <div className="text-[11px] text-neutral-500">{l.sku}</div> : null}
                        </td>
                        {COLS.map((c) => (
                          <td key={c.key} className={cn('px-3 py-1.5 text-end tabular-nums', !c.value(l) && 'text-neutral-400')}>
                            {c.value(l)}
                          </td>
                        ))}
                        <td
                          className={cn(
                            'px-3 py-1.5 text-end font-semibold tabular-nums',
                            l.difference !== 0 ? 'text-red-600 dark:text-red-400' : 'text-neutral-400',
                          )}
                        >
                          {l.difference}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-neutral-200 font-semibold dark:border-white/[0.1]">
                      <td className="px-3 py-1.5">{t('wmsTeam.handout.total')}</td>
                      {COLS.map((c) => (
                        <td key={c.key} className="px-3 py-1.5 text-end tabular-nums">
                          {sum(w.lines, c.value)}
                        </td>
                      ))}
                      <td
                        className={cn(
                          'px-3 py-1.5 text-end tabular-nums',
                          sum(w.lines, (l) => Math.abs(l.difference)) > 0 && 'text-red-600 dark:text-red-400',
                        )}
                      >
                        {sum(w.lines, (l) => l.difference)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )
        })
      )}
    </div>
  )
}
