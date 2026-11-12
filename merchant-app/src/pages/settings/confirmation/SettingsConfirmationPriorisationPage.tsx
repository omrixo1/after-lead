import { Link } from 'react-router-dom'

import {
  CallOrderPriorityEditor,
  DEFAULT_PRIORITY_ORDER,
} from '@/pages/orders/confirmation-priority-criteria'
import { AgentPriorityEditor } from '@/pages/settings/agent-priority-editor'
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
import type { TenantConfirmationSettings } from '@/lib/confirmation-api'

export function SettingsConfirmationPriorisationPage() {
  const {
    t,
    canManage,
    settings,
    setSettings,
    stores,
    scoresComputedAt,
    recalculating,
    loading,
    saving,
    error,
    dirty,
    toast,
    dismiss,
    save,
    cancel,
    handleRecalculateScores,
    defaultAgentPriority,
  } = useConfirmationSettings({ stores: true, scores: true })

  if (!canManage) {
    return <SettingsReadonlyBanner />
  }
  if (loading || !settings) {
    return <SettingsPageSkeleton variant="form" />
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
          title={t('settings.confirmation.priority.queueTitle')}
          description={t('settings.confirmation.priority.queueDesc')}
        >
          <SettingsField label={t('settings.confirmation.priority.queueOrder')}>
            <select
              className={sx.control}
              value={settings.queueOrder ?? 'priority'}
              disabled={!canManage}
              onChange={(e) =>
                setSettings((s) =>
                  s
                    ? {
                        ...s,
                        queueOrder: e.target.value as TenantConfirmationSettings['queueOrder'],
                      }
                    : s,
                )
              }
            >
              <option value="recent">{t('settings.confirmation.priority.orderRecent')}</option>
              <option value="oldest">{t('settings.confirmation.priority.orderOldest')}</option>
              <option value="priority">{t('settings.confirmation.priority.orderPriority')}</option>
            </select>
          </SettingsField>
          <p className="mb-3 mt-2 text-[13px] text-neutral-500 dark:text-neutral-400">
            {t('settings.confirmation.priority.fileHintPrefix')}{' '}
            <Link
              to="/app/settings/confirmation/file"
              className="font-medium text-neutral-800 underline-offset-2 hover:underline dark:text-neutral-100"
            >
              {t('settings.confirmationGroup.tab.file')}
            </Link>
            .
          </p>
          <CallOrderPriorityEditor
            settings={{
              ...settings,
              priorityOrder: settings.priorityOrder?.length
                ? settings.priorityOrder
                : DEFAULT_PRIORITY_ORDER.map((i) => ({ ...i, params: { ...i.params } })),
            }}
            onChange={(next) => setSettings(next)}
            stores={stores}
            readOnly={!canManage}
            embedded
          />
          <button
            type="button"
            className="mt-2 text-[12px] text-neutral-600 underline-offset-2 hover:underline dark:text-neutral-300"
            onClick={() =>
              setSettings((s) =>
                s
                  ? {
                      ...s,
                      prioritizeEnabled: true,
                      priorityOrder: DEFAULT_PRIORITY_ORDER.map((i) => ({
                        ...i,
                        params: { ...i.params },
                      })),
                      slaHours: 24,
                      callbackLatenessCapHours: 2,
                    }
                  : s,
              )
            }
          >
            {t('settings.confirmation.priority.resetOrder')}
          </button>
          <div className="mt-4 border-t border-neutral-100 pt-4 dark:border-white/[0.06]">
            <SettingsToggleRow
              label={t('settings.confirmation.priority.agentFilters')}
              help={t('settings.confirmation.priority.agentFiltersHelp')}
              checked={settings.allowAgentFilters === true}
              disabled={!canManage}
              onCheckedChange={(v) =>
                setSettings((s) => (s ? { ...s, allowAgentFilters: v } : s))
              }
            />
          </div>
        </SettingsSection>

        <SettingsSection
          title={t('settings.confirmation.priority.inactiveTitle')}
          description={t('settings.confirmation.priority.inactiveDesc')}
        >
          <SettingsField
            label={t('settings.confirmation.priority.inactiveMinutes')}
            help={t('settings.confirmation.priority.inactiveMinutesHelp')}
          >
            <input
              type="number"
              min={5}
              max={240}
              className={sx.control}
              disabled={!canManage}
              value={settings.inactiveAfterMinutes ?? 10}
              onChange={(e) =>
                setSettings((s) =>
                  s ? { ...s, inactiveAfterMinutes: Number(e.target.value) || 10 } : s,
                )
              }
            />
          </SettingsField>
          <SettingsField
            label={t('settings.confirmation.priority.inactiveFallback')}
            help={t('settings.confirmation.priority.inactiveFallbackHelp')}
          >
            <select
              className={sx.control}
              value={settings.inactiveFallback ?? 'ANY_ONLINE'}
              disabled={!canManage}
              onChange={(e) =>
                setSettings((s) =>
                  s
                    ? {
                        ...s,
                        inactiveFallback: e.target
                          .value as TenantConfirmationSettings['inactiveFallback'],
                      }
                    : s,
                )
              }
            >
              <option value="ANY_ONLINE">{t('settings.confirmation.priority.inactiveAny')}</option>
              <option value="SAME_TEAM">{t('settings.confirmation.priority.inactiveTeam')}</option>
              <option value="WAIT">{t('settings.confirmation.priority.inactiveWait')}</option>
            </select>
          </SettingsField>
        </SettingsSection>

        {canManage ? (
          <SettingsSection
            title={t('settings.agentPriority.title')}
            description={t('settings.agentPriority.description')}
          >
            <AgentPriorityEditor
              value={settings.agentPriority ?? defaultAgentPriority}
              onChange={(agentPriority) =>
                setSettings((s) => (s ? { ...s, agentPriority } : s))
              }
              stores={stores}
              readOnly={!canManage}
              onRecalculate={() => void handleRecalculateScores()}
              recalculating={recalculating}
              lastComputedAt={scoresComputedAt}
            />
          </SettingsSection>
        ) : null}
      </div>
      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
    </>
  )
}
