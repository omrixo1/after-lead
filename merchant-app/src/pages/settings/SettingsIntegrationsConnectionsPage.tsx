import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  RowActions,
  ROW_ACTIONS_COLUMN_CLASS,
} from '@/components/ui/dropdown-menu'
import { disconnectAppConnection } from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  useConnectionStatesQuery,
  useInvalidateConnectionStates,
  useUnifiedConnectionsQuery,
} from '@/lib/integrations-queries'
import {
  fetchConnectionUsage,
  testAppConnection,
  type ConnectionUsageResult,
  type UnifiedConnectionRow,
} from '@/lib/integrations-api'
import { disconnectShipper, syncShipper } from '@/lib/shipper-api'
import { patchCarrierAccount } from '@/lib/shipping-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { IntegrationStatusPill } from '@/pages/settings/integrations-ui'
import {
  SettingsPageHeader,
  SettingsReadonlyBanner,
  SettingsToast,
  useSettingsToast,
} from '@/pages/settings/settings-ui'
import { SkeletonTable } from '@afterlead/ui'

const USED_BY_LABEL: Record<string, MessageKey> = {
  sales_channel: 'settings.integrations.usedBy.sales_channel',
  warehouse: 'settings.integrations.usedBy.warehouse',
  default_carrier: 'settings.integrations.usedBy.default_carrier',
  fulfillment: 'settings.integrations.usedBy.fulfillment',
}

type DeleteState = {
  row: UnifiedConnectionRow
  usage: ConnectionUsageResult | null
  checking: boolean
  busy: boolean
}

export function SettingsIntegrationsConnectionsPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const navigate = useNavigate()
  const manage = canManageApps(user)
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const connectionsQ = useUnifiedConnectionsQuery(token, scope)
  // Same shared key as Transporteurs / catalog cards — warm on Connexions load.
  useConnectionStatesQuery(token, scope)
  const invalidateConnections = useInvalidateConnectionStates()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteState, setDeleteState] = useState<DeleteState | null>(null)

  const rows = connectionsQ.data ?? []
  const loading = connectionsQ.isLoading

  useEffect(() => {
    if (connectionsQ.error instanceof Error) showError(connectionsQ.error.message)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionsQ.error])

  async function refresh() {
    await invalidateConnections(scope)
  }

  function detailPath(row: UnifiedConnectionRow) {
    return row.kind === 'carrier'
      ? `/app/settings/livraison/${row.provider}`
      : `/app/settings/integrations/p/${row.provider}`
  }

  async function test(row: UnifiedConnectionRow) {
    if (!token) return
    setBusyId(row.id)
    try {
      if (row.kind === 'shipper') {
        await syncShipper(token)
        showSuccess(t('settings.integrations.testOk'))
      } else if (row.kind === 'app') {
        const res = await testAppConnection(token, row.id)
        if (res.ok) showSuccess(res.message || t('settings.integrations.testOk'))
        else showError(res.message)
      }
      await refresh()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusyId(null)
    }
  }

  async function deactivate(row: UnifiedConnectionRow) {
    if (!token) return
    setBusyId(row.id)
    try {
      await patchCarrierAccount(token, row.id, { active: false })
      showSuccess(t('settings.integrations.deactivated'))
      await refresh()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusyId(null)
    }
  }

  function openDelete(row: UnifiedConnectionRow) {
    if (row.kind !== 'app' || !token) {
      setDeleteState({ row, usage: null, checking: false, busy: false })
      return
    }
    setDeleteState({ row, usage: null, checking: true, busy: false })
    fetchConnectionUsage(token, row.id)
      .then((usage) =>
        setDeleteState((prev) =>
          prev && prev.row.id === row.id ? { ...prev, usage, checking: false } : prev,
        ),
      )
      .catch(() =>
        setDeleteState((prev) =>
          prev && prev.row.id === row.id ? { ...prev, checking: false } : prev,
        ),
      )
  }

  async function confirmDelete() {
    if (!token || !deleteState || deleteState.busy) return
    const { row } = deleteState
    setDeleteState({ ...deleteState, busy: true })
    try {
      if (row.kind === 'shipper') {
        await disconnectShipper(token)
      } else {
        await disconnectAppConnection(token, row.id, undefined, { force: true })
      }
      showSuccess(t('settings.integrations.deleted'))
      setDeleteState(null)
      await refresh()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
      setDeleteState((prev) => (prev ? { ...prev, busy: false } : prev))
    }
  }

  const blockReason = deleteState?.usage?.blockReason ?? null
  const firstChannel = deleteState?.usage?.salesChannels[0] ?? null

  return (
    <div>
      <SettingsPageHeader
        title={t('settings.integrations.connectionsTitle')}
        description={t('settings.integrations.connectionsSubtitle')}
        action={
          manage ? (
            <Button type="button" size="sm" onClick={() => navigate('/app/settings/integrations')}>
              <Plus className="size-4" />
              {t('settings.integrations.newConnection')}
            </Button>
          ) : undefined
        }
      />
      {!manage ? <SettingsReadonlyBanner /> : null}

      <div className="overflow-x-auto rounded-2xl border border-surface-border bg-surface-2 shadow-card">
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="border-b border-neutral-100 text-[11px] uppercase tracking-wide text-neutral-400 dark:border-white/[0.06]">
              <th className="px-4 py-2.5 font-medium">{t('settings.integrations.col.name')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.integrations.col.integration')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.integrations.col.account')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.integrations.col.status')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.integrations.col.usedBy')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.integrations.col.created')}</th>
              <th className={ROW_ACTIONS_COLUMN_CLASS}>
                <span className="sr-only">{t('settings.integrations.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={`${row.kind}-${row.id}`}
                className="border-b border-neutral-50 last:border-0 hover:bg-neutral-50/60 dark:border-white/[0.04] dark:hover:bg-white/[0.03]"
              >
                <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-50">
                  {row.name}
                  {row.lastError ? (
                    <span className="block max-w-[260px] truncate text-[11.5px] font-normal text-red-500" title={row.lastError}>
                      {row.lastError}
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-3">
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-black/5 p-1 dark:border-white/10',
                        appLogoBg(row.provider),
                      )}
                    >
                      <img src={appLogoSrc(row.provider, row.logo || undefined)} alt="" className="size-full object-contain" />
                    </span>
                    <span className="text-neutral-700 dark:text-neutral-200">{row.providerName}</span>
                  </span>
                </td>
                <td className="px-3 py-3 text-neutral-600 dark:text-neutral-300">{row.account}</td>
                <td className="px-3 py-3">
                  <IntegrationStatusPill
                    status={row.status}
                    lastError={row.lastError}
                    missingCredentials={row.rawStatus === 'MISSING_CREDENTIALS'}
                  />
                </td>
                <td className="px-3 py-3">
                  {row.usedBy.length === 0 ? (
                    <span className="text-neutral-400">—</span>
                  ) : (
                    <span className="grid gap-0.5">
                      {row.usedBy.map((use) => {
                        const kindLabel =
                          use.kind !== 'service_mode' && USED_BY_LABEL[use.kind]
                            ? t(USED_BY_LABEL[use.kind]!)
                            : null
                        const value =
                          use.kind === 'service_mode'
                            ? t('shippingUi.app.modeDelivery')
                            : use.label.trim()
                        // « Livreur par défaut : Livreur par défaut » → show the kind once.
                        const text =
                          use.kind === 'default_carrier' || !value || (kindLabel && value === kindLabel)
                            ? kindLabel ?? value
                            : kindLabel
                              ? `${kindLabel} : ${value}`
                              : value
                        return (
                          <span
                            key={`${use.kind}-${use.label}`}
                            className="text-neutral-600 dark:text-neutral-300"
                          >
                            {text}
                          </span>
                        )
                      })}
                    </span>
                  )}
                </td>
                <td className="px-3 py-3 text-neutral-500">
                  {new Date(row.createdAt).toLocaleDateString(currentAppDateLocale())}
                </td>
                <td className={ROW_ACTIONS_COLUMN_CLASS}>
                  {manage ? (
                    <RowActions label={row.name} disabled={busyId === row.id}>
                      {row.kind !== 'carrier' ? (
                        <DropdownMenuItem onSelect={() => void test(row)}>
                          {t('settings.integrations.action.test')}
                        </DropdownMenuItem>
                      ) : null}
                      {row.status === 'disconnected' || row.status === 'action_required' ? (
                        <DropdownMenuItem onSelect={() => navigate(detailPath(row))}>
                          {t('settings.integrations.action.reconnect')}
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onSelect={() => navigate(detailPath(row))}>
                          {t('settings.integrations.action.edit')}
                        </DropdownMenuItem>
                      )}
                      {row.kind === 'carrier' ? (
                        <DropdownMenuItem onSelect={() => navigate(detailPath(row))}>
                          {t('settings.integrations.action.openInShipping')}
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuSeparator />
                      {row.kind === 'carrier' ? (
                        <DropdownMenuItem variant="destructive" onSelect={() => void deactivate(row)}>
                          {t('settings.integrations.action.deactivate')}
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem variant="destructive" onSelect={() => openDelete(row)}>
                          {t('settings.integrations.action.delete')}
                        </DropdownMenuItem>
                      )}
                    </RowActions>
                  ) : null}
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-neutral-400">
                  {t('settings.integrations.empty')}
                </td>
              </tr>
            ) : null}
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-3">
                  <SkeletonTable rows={3} columns={6} />
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Dialog
        open={deleteState !== null}
        onOpenChange={(open) => {
          if (!open && !deleteState?.busy) setDeleteState(null)
        }}
      >
        {deleteState ? (
          <DialogContent className="gap-0 p-0 sm:max-w-[520px]">
            <DialogHeader className="border-b border-neutral-100 px-5 py-4 dark:border-white/[0.06]">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400">
                  <Trash2 className="size-4" />
                </span>
                <div className="min-w-0 space-y-1">
                  <DialogTitle className="text-[16px]">
                    {t('settings.integrations.deleteTitle', { name: deleteState.row.name })}
                  </DialogTitle>
                  <DialogDescription className="text-[12.5px] leading-relaxed">
                    {deleteState.checking
                      ? '…'
                      : (blockReason ?? t('settings.integrations.deleteBody'))}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            <DialogFooter className="px-5 py-4">
              {blockReason && firstChannel ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    navigate(`/app/settings/canaux/canaux-vente/${firstChannel.id}`)
                  }
                >
                  {t('settings.integrations.deleteOpenChannel')}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={deleteState.checking || deleteState.busy}
                onClick={() => void confirmDelete()}
                loading={deleteState.busy}
              >
                {blockReason
                  ? t('settings.integrations.deleteForce')
                  : t('settings.integrations.action.delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
