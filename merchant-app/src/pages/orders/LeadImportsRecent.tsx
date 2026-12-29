import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, SkeletonTable, Switch, toast } from '@afterlead/ui'

import { apiMessageText } from '@/lib/api-text'
import { appDateLocale, TUNIS_TIME_ZONE } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import {
  cancelLeadImport,
  fetchLeadImportBatches,
  restoreLeadImport,
  type LeadImportBatchRow,
} from '@/lib/lead-import-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { LeadImportUndoConfirm } from '@/pages/orders/LeadImportUndoConfirm'

export const LEAD_IMPORTS_RECENT_LIMIT = 20

export function visibleLeadImportBatches(
  rows: LeadImportBatchRow[],
  showEmpty: boolean,
): LeadImportBatchRow[] {
  const filtered = showEmpty ? rows : rows.filter((row) => row.created > 0)
  return filtered.slice(0, LEAD_IMPORTS_RECENT_LIMIT)
}

export function LeadImportsRecent({
  token,
  onChanged,
  onViewLeads,
}: {
  token: string | null
  onChanged: () => void
  onViewLeads?: () => void
}) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const [undo, setUndo] = useState<LeadImportBatchRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [showEmpty, setShowEmpty] = useState(false)

  const q = useQuery({
    queryKey: scope ? queryKeys.orders.leadImports(scope) : ['orders', 'leadImports', 'off'],
    queryFn: () => fetchLeadImportBatches(token!),
    enabled: Boolean(token && scope),
  })

  const rows = useMemo(
    () => visibleLeadImportBatches(q.data ?? [], showEmpty),
    [q.data, showEmpty],
  )
  const showSkeleton = q.isPending && !q.data

  async function refresh() {
    if (scope) await qc.invalidateQueries({ queryKey: queryKeys.orders.leadImports(scope) })
    onChanged()
  }

  async function confirmUndo() {
    if (!token || !undo) return
    setBusy(true)
    try {
      const res = await cancelLeadImport(token, undo.id)
      toast.success(t('leads.cancelDone', { removed: res.removed }))
      setUndo(null)
      await refresh()
    } catch (err) {
      const body = err && typeof err === 'object' && 'body' in err ? (err as { body?: unknown }).body : err
      toast.error(apiMessageText(body as never, locale, t, err instanceof Error ? err.message : t('common.error')))
    } finally {
      setBusy(false)
    }
  }

  async function restore(row: LeadImportBatchRow) {
    if (!token) return
    setBusy(true)
    try {
      const res = await restoreLeadImport(token, row.id)
      toast.success(t('leads.restoreDone', { restored: res.restored }))
      await refresh()
    } catch (err) {
      const body = err && typeof err === 'object' && 'body' in err ? (err as { body?: unknown }).body : err
      toast.error(apiMessageText(body as never, locale, t, err instanceof Error ? err.message : t('common.error')))
    } finally {
      setBusy(false)
    }
  }

  function viewLeads(row: LeadImportBatchRow) {
    const params = new URLSearchParams({
      leadImportBatchId: row.id,
      leadCampaign: row.label,
      status: 'pending',
    })
    onViewLeads?.()
    navigate(`/app/orders?${params.toString()}`)
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2 text-body-sm text-content">
          <Switch size="sm" checked={showEmpty} onCheckedChange={(v) => setShowEmpty(v === true)} />
          {t('leads.recentShowEmpty')}
        </label>
        {showSkeleton ? (
          <SkeletonTable columns={7} rows={8} />
        ) : rows.length === 0 ? (
          <p className="text-body-sm text-content-secondary">{t('leads.recentEmpty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-start text-body-sm">
              <thead>
                <tr className="border-b border-surface-border-subtle text-content-secondary">
                  <th className="px-2 py-1.5 font-medium">{t('leads.campaign')}</th>
                  <th className="px-2 py-1.5 font-medium">{t('leads.recent.date')}</th>
                  <th className="px-2 py-1.5 font-medium">{t('leads.recent.by')}</th>
                  <th className="px-2 py-1.5 font-medium">{t('leads.recent.created')}</th>
                  <th className="px-2 py-1.5 font-medium">{t('leads.recent.called')}</th>
                  <th className="px-2 py-1.5 font-medium">{t('leads.recent.untouched')}</th>
                  <th className="px-2 py-1.5 font-medium">{t('leads.recent.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-surface-border-subtle last:border-0">
                    <td className="px-2 py-1.5 text-content">{row.label}</td>
                    <td className="px-2 py-1.5 text-content-secondary">
                      {new Date(row.createdAt).toLocaleString(appDateLocale(locale), {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                        timeZone: TUNIS_TIME_ZONE,
                      })}
                    </td>
                    <td className="px-2 py-1.5 text-content">
                      {row.createdByName?.trim() || t('orders.deletedMember')}
                    </td>
                    <td className="px-2 py-1.5 tabular-nums">{row.created}</td>
                    <td className="px-2 py-1.5 tabular-nums">{row.called}</td>
                    <td className="px-2 py-1.5 tabular-nums">{row.untouched}</td>
                    <td className="px-2 py-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        {row.canUndo ? (
                          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => setUndo(row)}>
                            {t('leads.deleteUntouched')}
                          </Button>
                        ) : null}
                        {row.created > 0 ? (
                          <Button type="button" size="sm" variant="secondary" onClick={() => viewLeads(row)}>
                            {t('leads.viewLeads')}
                          </Button>
                        ) : null}
                        {row.canRestore ? (
                          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void restore(row)}>
                            {t('leads.restore')}
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <LeadImportUndoConfirm
        open={undo != null}
        campaign={undo?.label ?? ''}
        count={undo?.untouched ?? 0}
        loading={busy}
        onOpenChange={(open) => {
          if (!open && !busy) setUndo(null)
        }}
        onConfirm={() => void confirmUndo()}
      />
    </>
  )
}
