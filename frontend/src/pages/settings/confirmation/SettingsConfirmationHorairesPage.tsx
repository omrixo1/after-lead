import { Link } from 'react-router-dom'

import { Time24Input } from '@/components/ui/time-24-input'
import { cn } from '@/lib/utils'
import {
  ALL_DAY_END,
  ALL_DAY_START,
  CONFIRMATION_TIMEZONES,
  DEFAULT_RANGE_END,
  DEFAULT_RANGE_START,
  isWorkdayAllDay,
} from '@/pages/settings/confirmation/confirmation-shared'
import { useConfirmationSettings } from '@/pages/settings/confirmation/use-confirmation-settings'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  sx,
} from '@/pages/settings/settings-ui'

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

export function SettingsConfirmationHorairesPage() {
  const {
    t,
    canManage,
    settings,
    setSettings,
    loading,
    saving,
    error,
    dirty,
    toast,
    dismiss,
    save,
    cancel,
  } = useConfirmationSettings()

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
          title={t('settings.confirmationGroup.tab.horaires')}
          description={t('settings.confirmation.horaires.desc')}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <SettingsField label={t('settings.confirmation.horaires.mode')} className="py-0 sm:col-span-2">
              <div
                className="inline-flex rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 dark:border-neutral-700 dark:bg-neutral-950"
                role="group"
                aria-label={t('settings.confirmation.horaires.mode')}
              >
                {(
                  [
                    { id: 'all' as const, labelKey: 'settings.confirmation.horaires.modeAll' as const },
                    { id: 'range' as const, labelKey: 'settings.confirmation.horaires.modeRange' as const },
                  ] as const
                ).map((opt) => {
                  const allDay = isWorkdayAllDay(settings.workdayStart, settings.workdayEnd)
                  const selected = opt.id === 'all' ? allDay : !allDay
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!canManage}
                      onClick={() => {
                        setSettings((s) => {
                          if (!s) return s
                          if (opt.id === 'all') {
                            return { ...s, workdayStart: ALL_DAY_START, workdayEnd: ALL_DAY_END }
                          }
                          const start = isWorkdayAllDay(s.workdayStart, s.workdayEnd)
                            ? DEFAULT_RANGE_START
                            : s.workdayStart
                          const end =
                            isWorkdayAllDay(s.workdayStart, s.workdayEnd) ||
                            s.workdayEnd === ALL_DAY_END
                              ? DEFAULT_RANGE_END
                              : s.workdayEnd
                          return { ...s, workdayStart: start, workdayEnd: end }
                        })
                      }}
                      className={cn(
                        'rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors',
                        selected
                          ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-800 dark:text-neutral-50'
                          : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200',
                        !canManage && 'opacity-60',
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  )
                })}
              </div>
            </SettingsField>
            {!isWorkdayAllDay(settings.workdayStart, settings.workdayEnd) ? (
              <>
                <SettingsField
                  label={t('settings.confirmation.horaires.start')}
                  help={t('settings.confirmation.horaires.timeHelp')}
                  className="py-0"
                >
                  <Time24Input
                    value={settings.workdayStart}
                    disabled={!canManage}
                    onChange={(v) => setSettings((s) => (s ? { ...s, workdayStart: v } : s))}
                  />
                </SettingsField>
                <SettingsField
                  label={t('settings.confirmation.horaires.end')}
                  help={t('settings.confirmation.horaires.timeHelp')}
                  className="py-0"
                >
                  <Time24Input
                    value={
                      settings.workdayEnd === ALL_DAY_END ? DEFAULT_RANGE_END : settings.workdayEnd
                    }
                    disabled={!canManage}
                    onChange={(v) => setSettings((s) => (s ? { ...s, workdayEnd: v } : s))}
                  />
                </SettingsField>
              </>
            ) : null}
            <SettingsField label={t('settings.confirmation.horaires.timezone')} className="py-0">
              <select
                value={settings.timezone}
                disabled={!canManage}
                onChange={(e) =>
                  setSettings((s) => (s ? { ...s, timezone: e.target.value } : s))
                }
                className={sx.control}
              >
                {CONFIRMATION_TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
                {!CONFIRMATION_TIMEZONES.some((tz) => tz.value === settings.timezone) &&
                settings.timezone ? (
                  <option value={settings.timezone}>{settings.timezone}</option>
                ) : null}
              </select>
            </SettingsField>
          </div>
          <p className={cn(sx.help, 'mt-2')}>
            {isWorkdayAllDay(settings.workdayStart, settings.workdayEnd)
              ? t('settings.confirmation.horaires.helpAllDay')
              : t('settings.confirmation.horaires.helpRange')}
          </p>
          <p className={cn(sx.help, 'mt-1')}>
            {t('settings.confirmation.horaires.linkFilePrefix')}{' '}
            <Link
              to="/app/settings/confirmation/file"
              className="font-medium text-neutral-800 underline-offset-2 hover:underline dark:text-neutral-100"
            >
              {t('settings.confirmationGroup.tab.file')}
            </Link>
            .
          </p>
        </SettingsSection>

        <SettingsSection
          title={t('settings.confirmation.horaires.daysTitle')}
          description={t('settings.confirmation.horaires.daysSoon')}
        >
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day) => (
              <button
                key={day}
                type="button"
                disabled
                className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-[12px] font-medium text-neutral-400 opacity-70 dark:border-neutral-700"
              >
                {t(`settings.confirmation.horaires.day.${day}`)}
              </button>
            ))}
          </div>
          <p className={cn(sx.help, 'mt-3')}>{t('settings.confirmation.horaires.closedSoon')}</p>
          <p className={cn(sx.help, 'mt-1')}>{t('settings.confirmation.horaires.exceptionSoon')}</p>
        </SettingsSection>
      </div>
      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
    </>
  )
}
