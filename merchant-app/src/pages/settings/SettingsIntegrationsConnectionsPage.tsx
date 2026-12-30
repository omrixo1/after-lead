import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Dialog, ModalContent, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  RowActions,
  ROW_ACTIONS_COLUMN_CLASS,
} from '@/components/ui/dropdown-menu'
import { disconnectAppConnection } from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { currentAppDateLocale } from '@/lib/date-format'
import { shopifyUserFacingError } from '@afterlead/shared'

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
  SettingsHubPage,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  useSettingsToast,
} from '@/pages/settings/settings-ui'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'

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
  const { token } = useAuth()
  const scope = useQueryScope()
  const navigate = useNavigate()
  const manage = hasUiPermission('settings.brands')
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

  const columns = useMemo((): Array<DataTableColumn<UnifiedConnectionRow>> => {
    const cols: Array<DataTableColumn<UnifiedConnectionRow>> = [
      {
        id: 'name',
        header: t('settings.integrations.col.name'),
        primary: true,
        hasSubtitle: true,
        sortValue: (row) => row.name,
        secondary: false,
        cell: (row) => (
          <span className="block min-w-0">
            <span className="font-medium text-neutral-900 dark:text-neutral-50">{row.name}</span>
            {row.lastError ? (
              <span
                className="block max-w-[260px] truncate text-[11.5px] font-normal text-red-500"
                title={
                  shopifyUserFacingError(row.lastError, t('channelsUi.conn.pcdWebhookFix')) ?? row.lastError
                }
              >
                {shopifyUserFacingError(row.lastError, t('channelsUi.conn.pcdWebhookFix'))}
              </span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'integration',
        header: t('settings.integrations.col.integration'),
        sortValue: (row) => row.providerName,
        cell: (row) => (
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
        ),
      },
      {
        id: 'account',
        header: t('settings.integrations.col.account'),
        sortValue: (row) => row.account,
        secondary: true,
        cell: (row) => row.account,
      },
      {
        id: 'status',
        header: t('settings.integrations.col.status'),
        cell: (row) => (
          <IntegrationStatusPill
            status={row.status}
            lastError={row.lastError}
            missingCredentials={row.rawStatus === 'MISSING_CREDENTIALS'}
          />
        ),
      },
      {
        id: 'usedBy',
        header: t('settings.integrations.col.usedBy'),
        secondary: true,
        cell: (row) =>
          row.usedBy.length === 0 ? (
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
                const text =
                  use.kind === 'default_carrier' || !value || (kindLabel && value === kindLabel)
                    ? kindLabel ?? value
                    : kindLabel
                      ? `${kindLabel} : ${value}`
                      : value
                return (
                  <span key={`${use.kind}-${use.label}`} className="text-neutral-600 dark:text-neutral-300">
                    {text}
                  </span>
                )
              })}
            </span>
          ),
      },
      {
        id: 'created',
        header: t('settings.integrations.col.created'),
        secondary: true,
        sortValue: (row) => row.createdAt,
        cell: (row) => new Date(row.createdAt).toLocaleDateString(currentAppDateLocale()),
      },
    ]
    if (manage) {
      cols.push({
        id: 'actions',
        header: t('settings.integrations.actions'),
        secondary: false,
        className: ROW_ACTIONS_COLUMN_CLASS,
        cell: (row) => (
          <span onClick={(e) => e.stopPropagation()}>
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
          </span>
        ),
      })
    }
    return cols
  }, [t, manage, busyId, navigate])

  return (
    <SettingsHubPage
      title={t('settings.integrations.connectionsTitle')}
      subtitle={t('settings.integrations.connectionsSubtitle')}
      action={
        manage ? (
          <Button type="button" size="sm" onClick={() => navigate('/app/settings/integrations')}>
            <Plus className="size-4" />
            {t('settings.integrations.newConnection')}
          </Button>
        ) : undefined
      }
    >
      {!manage ? <SettingsReadonlyBanner /> : null}

      <SettingsSection span="2"
        title={t('settings.integrations.connectionsTitle')}
        tip={t('settings.integrations.connectionsSubtitle')}
      >
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(row) => `${row.kind}-${row.id}`}
        loading={loading}
        skeletonRows={6}
        emptyHint={t('settings.integrations.empty')}
        aria-label={t('settings.integrations.connectionsTitle')}
      />
      </SettingsSection>

      <Dialog
        open={deleteState !== null}
        onOpenChange={(open) => {
          if (!open && !deleteState?.busy) setDeleteState(null)
        }}
      >
        {deleteState ? (
          <ModalContent size="md">
            <ModalHeader
              tone="danger"
              icon={<Trash2 className="size-4" />}
              title={t('settings.integrations.deleteTitle', { name: deleteState.row.name })}
              description={deleteState.checking ? '…' : (blockReason ?? t('settings.integrations.deleteBody'))}
              onClose={() => !deleteState.busy && setDeleteState(null)}
            />
            <ModalFooter>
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
                className="ms-auto"
                disabled={deleteState.checking || deleteState.busy}
                onClick={() => void confirmDelete()}
                loading={deleteState.busy}
              >
                {blockReason
                  ? t('settings.integrations.deleteForce')
                  : t('settings.integrations.action.delete')}
              </Button>
            </ModalFooter>
          </ModalContent>
        ) : null}
      </Dialog>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </SettingsHubPage>
  )
}
