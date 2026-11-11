import { Link } from 'react-router-dom'
import { Plus, X } from 'lucide-react'

import { Button } from '@afterlead/ui'
import { useGovernorateLabel } from '@/lib/governorate-labels'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
import type { TenantConfirmationSettings } from '@/lib/confirmation-api'
import { cn } from '@/lib/utils'
import { useConfirmationSettings } from '@/pages/settings/confirmation/use-confirmation-settings'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  SettingsToggleRow,
  sx,
} from '@/pages/settings/settings-ui'

type RoutingRule = NonNullable<TenantConfirmationSettings['assignmentRouting']>[number]

export function SettingsConfirmationFilePage() {
  const {
    t,
    canManage,
    settings,
    setSettings,
    stores,
    teams,
    assignmentCounts,
    loading,
    saving,
    error,
    dirty,
    toast,
    dismiss,
    save,
    cancel,
  } = useConfirmationSettings({ stores: true, teams: true, assignment: true })
  const govLabel = useGovernorateLabel()

  if (!canManage) {
    return <SettingsReadonlyBanner />
  }
  if (loading || !settings) {
    return <SettingsPageSkeleton variant="form" />
  }

  const routing = settings.assignmentRouting ?? []
  const push = settings.assignmentMode === 'PUSH'

  function updateRouting(next: RoutingRule[]) {
    setSettings((s) => (s ? { ...s, assignmentRouting: next } : s))
  }

  return (
    <>
      <SettingsDirtyBar
        dirty={dirty}
        saving={saving}
        error={error}
        onCancel={cancel}
        onSave={() => void save()}
      />
      <div className="space-y-5">
        <SettingsSection
          title={t('settings.confirmationGroup.tab.file')}
          description={t('settings.confirmation.file.desc')}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <SettingsField label={t('settings.confirmation.file.assignmentMode')}>
              <select
                className={sx.control}
                disabled={!canManage}
                value={settings.assignmentMode ?? 'SHARED_POOL'}
                onChange={(e) =>
                  setSettings((s) =>
                    s
                      ? {
                          ...s,
                          assignmentMode: e.target.value === 'PUSH' ? 'PUSH' : 'SHARED_POOL',
                        }
                      : s,
                  )
                }
              >
                <option value="SHARED_POOL">{t('settings.confirmation.file.modeShared')}</option>
                <option value="PUSH">{t('settings.confirmation.file.modePush')}</option>
              </select>
            </SettingsField>
            <SettingsField label={t('settings.confirmation.file.split')}>
              <select
                className={sx.control}
                disabled={!canManage || !push}
                value={settings.assignmentSplit ?? 'round_robin'}
                onChange={(e) =>
                  setSettings((s) =>
                    s
                      ? {
                          ...s,
                          assignmentSplit: e.target
                            .value as TenantConfirmationSettings['assignmentSplit'],
                        }
                      : s,
                  )
                }
              >
                <option value="round_robin">{t('settings.confirmation.file.splitFair')}</option>
                <option value="weighted">{t('settings.confirmation.file.splitWeighted')}</option>
                <option value="confirm_rate">{t('settings.confirmation.file.splitRate')}</option>
              </select>
            </SettingsField>
            <SettingsField label={t('settings.confirmation.file.maxOpen')}>
              <input
                type="number"
                min={1}
                className={sx.control}
                disabled={!canManage || !push}
                value={settings.assignmentMaxOpen ?? 20}
                onChange={(e) =>
                  setSettings((s) =>
                    s ? { ...s, assignmentMaxOpen: Number(e.target.value) || 20 } : s,
                  )
                }
              />
            </SettingsField>
            <SettingsField label={t('settings.confirmation.file.offlineMin')}>
              <input
                type="number"
                min={1}
                className={sx.control}
                disabled={!canManage || !push}
                value={settings.assignmentOfflineMin ?? 15}
                onChange={(e) =>
                  setSettings((s) =>
                    s ? { ...s, assignmentOfflineMin: Number(e.target.value) || 15 } : s,
                  )
                }
              />
            </SettingsField>
            <SettingsField label={t('settings.confirmation.file.capacity')}>
              <input
                type="number"
                min={1}
                max={200}
                value={settings.maxPerHour ?? ''}
                placeholder="—"
                disabled={!canManage}
                onChange={(e) =>
                  setSettings((s) =>
                    s
                      ? {
                          ...s,
                          maxPerHour: e.target.value === '' ? null : Number(e.target.value) || null,
                        }
                      : s,
                  )
                }
                className={sx.control}
              />
            </SettingsField>
            <SettingsField
              label={t('settings.confirmation.file.sla')}
              help={t('settings.confirmation.file.slaHelp')}
            >
              <input
                type="number"
                min={1}
                max={168}
                value={settings.slaHours ?? 24}
                disabled={!canManage}
                onChange={(e) =>
                  setSettings((s) =>
                    s ? { ...s, slaHours: Math.max(1, Number(e.target.value) || 24) } : s,
                  )
                }
                className={sx.control}
              />
            </SettingsField>
          </div>

          <div className="mt-5 space-y-2">
            <div>
              <p className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">
                {t('settings.confirmation.file.statusSlaTitle')}
              </p>
              <p className={cn(sx.help, 'mt-0.5')}>
                {t('settings.confirmation.file.statusSlaHelp')}
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(settings.statusSlaHours ?? {})
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([status, hours]) => {
                  const labelKey = `workflow.status.${status}` as Parameters<typeof t>[0]
                  return (
                    <SettingsField key={status} label={t(labelKey)}>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={720}
                          value={hours}
                          disabled={!canManage}
                          onChange={(e) => {
                            const next = Math.max(1, Math.min(720, Number(e.target.value) || 1))
                            setSettings((s) =>
                              s
                                ? {
                                    ...s,
                                    statusSlaHours: { ...(s.statusSlaHours ?? {}), [status]: next },
                                  }
                                : s,
                            )
                          }}
                          className={sx.control}
                        />
                        <span className="shrink-0 text-[12px] text-neutral-500">
                          {t('settings.confirmation.file.statusSlaUnit')}
                        </span>
                      </div>
                    </SettingsField>
                  )
                })}
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <SettingsToggleRow
              label={t('settings.confirmation.file.showPool')}
              help={t('settings.confirmation.file.showPoolHelp')}
              checked={settings.assignmentShowPool === true}
              disabled={!canManage || !push}
              onCheckedChange={(checked) =>
                setSettings((s) => (s ? { ...s, assignmentShowPool: checked } : s))
              }
            />
            <SettingsToggleRow
              label={t('settings.confirmation.file.stickiness')}
              help={t('settings.confirmation.file.stickinessHelp')}
              checked={settings.callbackStickiness === true}
              disabled={!canManage}
              onCheckedChange={(checked) =>
                setSettings((s) => (s ? { ...s, callbackStickiness: checked } : s))
              }
            />
            <SettingsToggleRow
              label={t('settings.confirmation.file.reassign')}
              help={t('settings.confirmation.file.reassignHelp')}
              checked={settings.reassignAfterNoAnswer === true}
              disabled={!canManage}
              onCheckedChange={(checked) =>
                setSettings((s) => (s ? { ...s, reassignAfterNoAnswer: checked } : s))
              }
            />
            <SettingsToggleRow
              label={t('settings.confirmation.file.recording')}
              help={t('settings.confirmation.file.recordingHelp')}
              checked={false}
              disabled
              onCheckedChange={() => undefined}
            />
          </div>

          <p className={cn(sx.help, 'mt-3')}>
            {t('settings.confirmation.file.workflowHint')}{' '}
            <Link
              to="/app/settings/workflow"
              className="font-medium text-neutral-800 underline-offset-2 hover:underline dark:text-neutral-100"
            >
              {t('settings.nav.workflow')}
            </Link>
            . {t('settings.confirmation.file.priorityHint')}{' '}
            <Link
              to="/app/settings/confirmation/priorisation"
              className="font-medium text-neutral-800 underline-offset-2 hover:underline dark:text-neutral-100"
            >
              {t('settings.confirmationGroup.tab.priorisation')}
            </Link>
            .
          </p>

          {assignmentCounts.length > 0 ? (
            <ul className="mt-3 divide-y divide-[var(--settings-border,#e5e5e5)] text-[13px]">
              {assignmentCounts.map((row) => (
                <li key={row.userId} className="flex items-center justify-between py-2">
                  <span>{row.name}</span>
                  <span>
                    {t('settings.confirmation.file.openCount', { count: row.openCount })}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </SettingsSection>

        <SettingsSection
          title={t('settings.confirmation.file.routingTitle')}
          description={t('settings.confirmation.file.routingDesc')}
        >
          <ul className="space-y-2">
            {routing.map((rule, i) => (
              <li
                key={`${rule.kind}-${rule.value}-${rule.teamId}-${i}`}
                className="flex flex-wrap items-end gap-2 rounded-lg border border-neutral-200 p-2.5 dark:border-neutral-700"
              >
                <SettingsField label={t('settings.confirmation.file.routingKind')} className="py-0 min-w-[120px] flex-1">
                  <select
                    className={sx.control}
                    disabled={!canManage || !push}
                    value={rule.kind}
                    onChange={(e) => {
                      const kind = e.target.value as RoutingRule['kind']
                      const next = routing.slice()
                      next[i] = { ...rule, kind, value: '' }
                      updateRouting(next)
                    }}
                  >
                    <option value="product">{t('settings.confirmation.file.routing.product')}</option>
                    <option value="store">{t('settings.confirmation.file.routing.store')}</option>
                    <option value="governorate">
                      {t('settings.confirmation.file.routing.governorate')}
                    </option>
                    <option value="city">{t('settings.confirmation.file.routing.city')}</option>
                  </select>
                </SettingsField>
                <SettingsField label={t('settings.confirmation.file.routingValue')} className="py-0 min-w-[140px] flex-1">
                  {rule.kind === 'store' ? (
                    <select
                      className={sx.control}
                      disabled={!canManage || !push}
                      value={rule.value}
                      onChange={(e) => {
                        const next = routing.slice()
                        next[i] = { ...rule, value: e.target.value }
                        updateRouting(next)
                      }}
                    >
                      <option value="">—</option>
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : rule.kind === 'governorate' ? (
                    <select
                      className={sx.control}
                      disabled={!canManage || !push}
                      value={rule.value}
                      onChange={(e) => {
                        const next = routing.slice()
                        next[i] = { ...rule, value: e.target.value }
                        updateRouting(next)
                      }}
                    >
                      <option value="">—</option>
                      {TN_GOVERNORATES.map((g) => (
                        <option key={g} value={g}>
                          {govLabel(g)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={sx.control}
                      disabled={!canManage || !push}
                      value={rule.value}
                      placeholder={
                        rule.kind === 'product'
                          ? t('settings.confirmation.file.routing.productPh')
                          : t('settings.confirmation.file.routing.cityPh')
                      }
                      onChange={(e) => {
                        const next = routing.slice()
                        next[i] = { ...rule, value: e.target.value }
                        updateRouting(next)
                      }}
                    />
                  )}
                </SettingsField>
                <SettingsField label={t('settings.confirmation.file.routingTeam')} className="py-0 min-w-[140px] flex-1">
                  <select
                    className={sx.control}
                    disabled={!canManage || !push}
                    value={rule.teamId}
                    onChange={(e) => {
                      const next = routing.slice()
                      next[i] = { ...rule, teamId: e.target.value }
                      updateRouting(next)
                    }}
                  >
                    <option value="">—</option>
                    {teams.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name}
                      </option>
                    ))}
                  </select>
                </SettingsField>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="shrink-0"
                  disabled={!canManage || !push}
                  onClick={() => updateRouting(routing.filter((_, j) => j !== i))}
                  aria-label={t('common.remove')}
                >
                  <X className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-3"
            disabled={!canManage || !push || teams.length === 0}
            onClick={() =>
              updateRouting([
                ...routing,
                { kind: 'governorate', value: '', teamId: teams[0]?.id ?? '' },
              ])
            }
          >
            <Plus className="size-3.5" />
            {t('settings.confirmation.file.routingAdd')}
          </Button>
          {!push ? (
            <p className={cn(sx.help, 'mt-2')}>{t('settings.confirmation.file.routingNeedPush')}</p>
          ) : null}
        </SettingsSection>
      </div>
      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
    </>
  )
}
