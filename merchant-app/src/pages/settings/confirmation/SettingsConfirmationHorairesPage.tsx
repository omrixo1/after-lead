import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Time24Input } from '@/components/ui/time-24-input'
import type { ExceptionOpening, WeekdayKey } from '@/lib/confirmation-api'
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

const WEEKDAYS: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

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

  const [closedDraft, setClosedDraft] = useState('')
  const [excDraft, setExcDraft] = useState({ date: '', start: '', end: '' })

  if (!canManage) {
    return <SettingsReadonlyBanner />
  }
  if (loading || !settings) {
    return <SettingsPageSkeleton variant="form" />
  }

  const workDays = settings.workDays?.length ? settings.workDays : WEEKDAYS
  const closedDates = settings.closedDates ?? []
  const exceptionOpenings = settings.exceptionOpenings ?? []

  function toggleDay(day: WeekdayKey) {
    setSettings((s) => {
      if (!s) return s
      const cur = new Set(s.workDays?.length ? s.workDays : WEEKDAYS)
      if (cur.has(day)) cur.delete(day)
      else cur.add(day)
      const next = WEEKDAYS.filter((d) => cur.has(d))
      return { ...s, workDays: next.length ? next : [day] }
    })
  }

  function addClosed() {
    const d = closedDraft.trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return
    setSettings((s) => {
      if (!s) return s
      const set = new Set(s.closedDates ?? [])
      set.add(d)
      return { ...s, closedDates: [...set].sort() }
    })
    setClosedDraft('')
  }

  function removeClosed(date: string) {
    setSettings((s) =>
      s ? { ...s, closedDates: (s.closedDates ?? []).filter((x) => x !== date) } : s,
    )
  }

  function addException() {
    const date = excDraft.date.trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    const row: ExceptionOpening = { date }
    if (/^\d{2}:\d{2}$/.test(excDraft.start)) row.start = excDraft.start
    if (/^\d{2}:\d{2}$/.test(excDraft.end)) row.end = excDraft.end
    setSettings((s) => {
      if (!s) return s
      const rest = (s.exceptionOpenings ?? []).filter((e) => e.date !== date)
      return {
        ...s,
        exceptionOpenings: [...rest, row].sort((a, b) => a.date.localeCompare(b.date)),
      }
    })
    setExcDraft({ date: '', start: '', end: '' })
  }

  function removeException(date: string) {
    setSettings((s) =>
      s
        ? { ...s, exceptionOpenings: (s.exceptionOpenings ?? []).filter((e) => e.date !== date) }
        : s,
    )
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
          tip={t('settings.confirmation.horaires.desc')}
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
                        'rounded-md px-3 py-1.5 text-body-sm transition-colors',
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
                  tip={t('settings.confirmation.horaires.timeHelp')}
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
                  tip={t('settings.confirmation.horaires.timeHelp')}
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
                    {t(tz.labelKey)}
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
          tip={t('settings.confirmation.horaires.daysDesc')}
        >
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day) => {
              const on = workDays.includes(day)
              return (
                <button
                  key={day}
                  type="button"
                  disabled={!canManage}
                  onClick={() => toggleDay(day)}
                  className={cn(
                    'rounded-md border px-2.5 py-1.5 text-body-sm transition-colors',
                    on
                      ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900'
                      : 'border-neutral-200 text-neutral-500 dark:border-neutral-700 dark:text-neutral-400',
                  )}
                >
                  {t(`settings.confirmation.horaires.day.${day}`)}
                </button>
              )
            })}
          </div>
        </SettingsSection>

        <SettingsSection
          title={t('settings.confirmation.horaires.closedTitle')}
          tip={t('settings.confirmation.horaires.closedDesc')}
        >
          <div className="flex flex-wrap items-end gap-2">
            <SettingsField label={t('settings.confirmation.horaires.closedDate')} className="py-0">
              <DatePicker
                value={closedDraft}
                disabled={!canManage}
                onChange={setClosedDraft}
                className={cn(sx.control, 'h-10 w-full justify-start text-start')}
              />
            </SettingsField>
            <Button type="button" size="sm" disabled={!canManage || !closedDraft} onClick={addClosed}>
              {t('settings.confirmation.horaires.addClosed')}
            </Button>
          </div>
          {closedDates.length ? (
            <ul className="mt-3 space-y-1">
              {closedDates.map((d) => (
                <li
                  key={d}
                  className="flex items-center justify-between rounded-md border border-neutral-200 px-2.5 py-1.5 text-body-md dark:border-neutral-700"
                >
                  <span className="tabular-nums">{d}</span>
                  <button
                    type="button"
                    className="text-button text-red-600 underline"
                    onClick={() => removeClosed(d)}
                  >
                    {t('common.remove')}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={cn(sx.help, 'mt-2')}>{t('settings.confirmation.horaires.closedEmpty')}</p>
          )}
        </SettingsSection>

        <SettingsSection
          title={t('settings.confirmation.horaires.exceptionTitle')}
          tip={t('settings.confirmation.horaires.exceptionDesc')}
        >
          <div className="grid gap-2 sm:grid-cols-4 sm:items-end">
            <SettingsField label={t('settings.confirmation.horaires.closedDate')} className="py-0">
              <DatePicker
                value={excDraft.date}
                disabled={!canManage}
                onChange={(date) => setExcDraft((x) => ({ ...x, date }))}
                className={cn(sx.control, 'h-10 w-full justify-start text-start')}
              />
            </SettingsField>
            <SettingsField label={t('settings.confirmation.horaires.start')} className="py-0">
              <Time24Input
                value={excDraft.start || DEFAULT_RANGE_START}
                disabled={!canManage}
                onChange={(v) => setExcDraft((x) => ({ ...x, start: v }))}
              />
            </SettingsField>
            <SettingsField label={t('settings.confirmation.horaires.end')} className="py-0">
              <Time24Input
                value={excDraft.end || DEFAULT_RANGE_END}
                disabled={!canManage}
                onChange={(v) => setExcDraft((x) => ({ ...x, end: v }))}
              />
            </SettingsField>
            <Button type="button" size="sm" disabled={!canManage || !excDraft.date} onClick={addException}>
              {t('settings.confirmation.horaires.addException')}
            </Button>
          </div>
          {exceptionOpenings.length ? (
            <ul className="mt-3 space-y-1">
              {exceptionOpenings.map((e) => (
                <li
                  key={e.date}
                  className="flex items-center justify-between rounded-md border border-neutral-200 px-2.5 py-1.5 text-body-md dark:border-neutral-700"
                >
                  <span className="tabular-nums">
                    {e.date}
                    {e.start || e.end
                      ? ` · ${e.start ?? settings.workdayStart}–${e.end ?? settings.workdayEnd}`
                      : ''}
                  </span>
                  <button
                    type="button"
                    className="text-button text-red-600 underline"
                    onClick={() => removeException(e.date)}
                  >
                    {t('common.remove')}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={cn(sx.help, 'mt-2')}>{t('settings.confirmation.horaires.exceptionEmpty')}</p>
          )}
        </SettingsSection>
      </div>
      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
    </>
  )
}
