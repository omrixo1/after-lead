import { useState } from 'react'
import { Link } from 'react-router-dom'

import type { CallOutcomeRule } from '@/lib/confirmation-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { formatAppDateTime } from '@/lib/date-format'
import { defaultRelancePlan, normalizeRelancePlan } from '@/lib/relance-plan'
import {
  OutcomeRuleDrawer,
  OutcomesList,
} from '@/pages/settings/confirmation/confirmation-outcomes'
import { RelancePlanCard } from '@/pages/settings/confirmation/relance-plan-card'
import { useConfirmationSettings } from '@/pages/settings/confirmation/use-confirmation-settings'
import {
  SettingsDirtyBar,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
} from '@/pages/settings/settings-ui'

export function SettingsConfirmationResultatsPage() {
  const {
    t,
    canManage,
    settings,
    setSettings,
    stages,
    statusLabels,
    unreachable,
    loading,
    saving,
    error,
    dirty,
    toast,
    dismiss,
    save,
    cancel,
  } = useConfirmationSettings({ workflow: true, unreachable: true })

  const [editingRuleIndex, setEditingRuleIndex] = useState<number | null>(null)

  function patchRule(index: number, patch: Partial<CallOutcomeRule>) {
    setSettings((current) => {
      if (!current?.callOutcomeRules) return current
      const callOutcomeRules = current.callOutcomeRules.slice()
      callOutcomeRules[index] = { ...callOutcomeRules[index], ...patch }
      return { ...current, callOutcomeRules }
    })
  }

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
      <div id="resultats-appel" className="space-y-6">
        <SettingsSection title={t('settings.relance.title')} tip={t('settings.relance.desc')}>
          <RelancePlanCard
            plan={normalizeRelancePlan(settings.relancePlan ?? defaultRelancePlan())}
            callHours={{
              workdayStart: settings.workdayStart,
              workdayEnd: settings.workdayEnd,
              timezone: settings.timezone,
              workDays: settings.workDays,
              closedDates: settings.closedDates,
              exceptionOpenings: settings.exceptionOpenings,
            }}
            canManage={canManage}
            onChange={(relancePlan) =>
              setSettings((s) => (s ? { ...s, relancePlan } : s))
            }
          />
        </SettingsSection>

        <SettingsSection
          title={t('settings.outcomes.title')}
          tip={t('settings.outcomes.description')}
        >
          <p className="mb-3 text-body-md text-neutral-500 dark:text-neutral-400">
            {t('settings.outcomes.horairesHintPrefix')}{' '}
            <Link
              to="/app/settings/confirmation/horaires"
              className="font-medium text-neutral-800 underline-offset-2 hover:underline dark:text-neutral-100"
            >
              {t('settings.confirmationGroup.tab.horaires')}
            </Link>
            .
          </p>
          <OutcomesList
            rules={settings.callOutcomeRules ?? []}
            defaults={settings.callOutcomeDefaults}
            stages={stages}
            statusLabels={statusLabels}
            canManage={canManage}
            onResetAll={() =>
              setSettings((s) =>
                s?.callOutcomeDefaults
                  ? {
                      ...s,
                      callOutcomeRules: s.callOutcomeDefaults.map((r) => ({ ...r })),
                      relancePlan: defaultRelancePlan(),
                    }
                  : s,
              )
            }
            onEdit={setEditingRuleIndex}
            onToggle={(index, enabled) => patchRule(index, { enabled })}
          />
        </SettingsSection>

        {editingRuleIndex != null && settings.callOutcomeRules?.[editingRuleIndex] ? (
          <OutcomeRuleDrawer
            rule={settings.callOutcomeRules[editingRuleIndex]}
            stages={stages}
            statusLabels={statusLabels}
            defaults={settings.callOutcomeDefaults}
            canManage={canManage}
            onClose={() => setEditingRuleIndex(null)}
            onApply={(next) => {
              patchRule(editingRuleIndex, next)
              setEditingRuleIndex(null)
            }}
          />
        ) : null}

        <SettingsSection
          title={t('settings.confirmation.unreachable.title')}
          tip={t('settings.confirmation.unreachable.desc')}
        >
          {unreachable.length === 0 ? (
            <p className="text-body-md text-[var(--settings-body,#525252)]">
              {t('settings.confirmation.unreachable.empty')}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--settings-border,#e5e5e5)] text-body-md">
              {unreachable.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <Link
                      to={`/app/orders?open=${o.id}`}
                      className="font-medium text-[var(--settings-title,#171717)] underline-offset-2 hover:underline"
                    >
                      {formatOrderRef(o.externalNumber, o.id)}
                    </Link>
                    <div className="text-body-sm text-[var(--settings-body,#525252)]">
                      {o.customerName} · {o.phone} · {o.attemptCount}{' '}
                      {t('settings.confirmation.unreachable.attempts')}
                    </div>
                  </div>
                  <span className="text-body-sm text-[var(--settings-body,#525252)]">
                    {o.unreachableAt
                      ? formatAppDateTime(o.unreachableAt)
                      : '—'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SettingsSection>
      </div>
      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
    </>
  )
}
