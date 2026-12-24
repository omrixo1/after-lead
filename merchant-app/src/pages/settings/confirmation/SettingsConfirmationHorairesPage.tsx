import { useState } from 'react'
import { Link } from 'react-router-dom'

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
  SettingsAddButton,
  SettingsDirtyBar,
  SettingsEmptyList,
  SettingsField,
  SettingsFieldGrid,
  SettingsHelper,
  SettingsListChip,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsSections,
  SettingsSegmented,
  SettingsToast,
  SettingsToggleChip,
  SettingsToggleChipGroup,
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
  const [closedAdding, setClosedAdding] = useState(false)
  const [excDraft, setExcDraft] = useState({ date: '', start: '', end: '' })
  const [excAdding, setExcAdding] = useState(false)

  if (!canManage) {
    return <SettingsReadonlyBanner />
  }
  if (loading || !settings) {
    return <SettingsPageSkeleton variant="form" withHeader={false} sections={5} />
  }

  const workDays = settings.workDays?.length ? settings.workDays : WEEKDAYS
  const closedDates = settings.closedDates ?? []
  const exceptionOpenings = settings.exceptionOpenings ?? []
  const allDay = isWorkdayAllDay(settings.workdayStart, settings.workdayEnd)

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
    setClosedAdding(false)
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
    setExcAdding(false)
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
      <SettingsSections>
        <SettingsSection span="2"
          title={t('settings.confirmationGroup.tab.horaires')}
          tip={t('settings.confirmation.horaires.desc')}
        >
          <SettingsFieldGrid>
            <SettingsField label={t('settings.confirmation.horaires.mode')}>
              <SettingsSegmented
                ariaLabel={t('settings.confirmation.horaires.mode')}
                disabled={!canManage}
                value={allDay ? 'all' : 'range'}
                onChange={(id) => {
                  setSettings((s) => {
                    if (!s) return s
                    if (id === 'all') {
                      return { ...s, workdayStart: ALL_DAY_START, workdayEnd: ALL_DAY_END }
                    }
                    const start = isWorkdayAllDay(s.workdayStart, s.workdayEnd)
                      ? DEFAULT_RANGE_START
                      : s.workdayStart
                    const end =
                      isWorkdayAllDay(s.workdayStart, s.workdayEnd) || s.workdayEnd === ALL_DAY_END
                        ? DEFAULT_RANGE_END
                        : s.workdayEnd
                    return { ...s, workdayStart: start, workdayEnd: end }
                  })
                }}
                items={[
                  { id: 'all', label: t('settings.confirmation.horaires.modeAll') },
                  { id: 'range', label: t('settings.confirmation.horaires.modeRange') },
                ]}
              />
            </SettingsField>
            {!allDay ? (
              <>
                <SettingsField
                  label={t('settings.confirmation.horaires.start')}
                  tip={t('settings.confirmation.horaires.timeHelp')}
                  kind="time"
                >
                  <Time24Input
                    value={settings.workdayStart}
                    disabled={!canManage}
                    onChange={(v) => setSettings((s) => (s ? { ...s, workdayStart: v } : s))}
                    className={sx.control}
                  />
                </SettingsField>
                <SettingsField
                  label={t('settings.confirmation.horaires.end')}
                  tip={t('settings.confirmation.horaires.timeHelp')}
                  kind="time"
                >
                  <Time24Input
                    value={
                      settings.workdayEnd === ALL_DAY_END ? DEFAULT_RANGE_END : settings.workdayEnd
                    }
                    disabled={!canManage}
                    onChange={(v) => setSettings((s) => (s ? { ...s, workdayEnd: v } : s))}
                    className={sx.control}
                  />
                </SettingsField>
              </>
            ) : null}
          </SettingsFieldGrid>
          <SettingsHelper>
            {allDay
              ? t('settings.confirmation.horaires.helpAllDay')
              : t('settings.confirmation.horaires.helpRange')}
            {' · '}
            {t('settings.confirmation.horaires.linkFilePrefix')}{' '}
            <Link to="/app/settings/confirmation/file" className={sx.helpLink}>
              {t('settings.confirmationGroup.tab.file')}
            </Link>
          </SettingsHelper>
        </SettingsSection>

        <SettingsSection span="1"
          title={t('settings.confirmation.horaires.timezone')}
        >
          <SettingsField label={t('settings.confirmation.horaires.timezone')} kind="select">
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
        </SettingsSection>

        <SettingsSection span="1"
          title={t('settings.confirmation.horaires.daysTitle')}
          tip={t('settings.confirmation.horaires.daysDesc')}
        >
          <SettingsToggleChipGroup>
            {WEEKDAYS.map((day) => (
              <SettingsToggleChip
                key={day}
                active={workDays.includes(day)}
                disabled={!canManage}
                onClick={() => toggleDay(day)}
              >
                {t(`settings.confirmation.horaires.day.${day}`)}
              </SettingsToggleChip>
            ))}
          </SettingsToggleChipGroup>
          <SettingsHelper>
            {t('settings.confirmation.horaires.daysActive', { n: workDays.length })}
          </SettingsHelper>
        </SettingsSection>

        <SettingsSection span="2"
          title={t('settings.confirmation.horaires.closedTitle')}
          tip={t('settings.confirmation.horaires.closedDesc')}
        >
          {closedDates.length ? (
            <div>
              {closedDates.map((d) => (
                <SettingsListChip
                  key={d}
                  disabled={!canManage}
                  removeLabel={t('common.remove')}
                  onRemove={canManage ? () => removeClosed(d) : undefined}
                >
                  {d}
                </SettingsListChip>
              ))}
            </div>
          ) : (
            <SettingsEmptyList
              action={
                canManage ? (
                  <SettingsAddButton onClick={() => setClosedAdding(true)}>
                    {t('settings.common.addDate')}
                  </SettingsAddButton>
                ) : null
              }
            >
              {t('settings.confirmation.horaires.closedEmpty')}
            </SettingsEmptyList>
          )}
          {closedDates.length && canManage && !closedAdding ? (
            <div>
              <SettingsAddButton onClick={() => setClosedAdding(true)}>
                {t('settings.common.addDate')}
              </SettingsAddButton>
            </div>
          ) : null}
          {closedAdding ? (
            <div className="flex flex-wrap items-end gap-2">
              <SettingsField label={t('settings.confirmation.horaires.closedDate')} kind="date">
                <DatePicker
                  value={closedDraft}
                  disabled={!canManage}
                  onChange={setClosedDraft}
                  className={cn(sx.control, 'justify-start text-start')}
                />
              </SettingsField>
              <SettingsAddButton disabled={!closedDraft} onClick={addClosed}>
                {t('settings.common.add')}
              </SettingsAddButton>
            </div>
          ) : null}
        </SettingsSection>

        <SettingsSection span="2"
          title={t('settings.confirmation.horaires.exceptionTitle')}
          tip={t('settings.confirmation.horaires.exceptionDesc')}
        >
          {exceptionOpenings.length ? (
            <div className="flex flex-col gap-2">
              {exceptionOpenings.map((e) => (
                <SettingsListChip
                  key={e.date}
                  disabled={!canManage}
                  removeLabel={t('common.remove')}
                  onRemove={canManage ? () => removeException(e.date) : undefined}
                >
                  {e.date}
                  {e.start || e.end
                    ? ` · ${e.start ?? settings.workdayStart}–${e.end ?? settings.workdayEnd}`
                    : ''}
                </SettingsListChip>
              ))}
            </div>
          ) : (
            <SettingsEmptyList
              action={
                canManage ? (
                  <SettingsAddButton onClick={() => setExcAdding(true)}>
                    {t('settings.common.add')}
                  </SettingsAddButton>
                ) : null
              }
            >
              {t('settings.confirmation.horaires.exceptionEmpty')}
            </SettingsEmptyList>
          )}
          {exceptionOpenings.length && canManage && !excAdding ? (
            <div>
              <SettingsAddButton onClick={() => setExcAdding(true)}>
                {t('settings.common.add')}
              </SettingsAddButton>
            </div>
          ) : null}
          {excAdding ? (
            <div className="flex flex-wrap items-end gap-2">
              <SettingsField label={t('settings.confirmation.horaires.closedDate')} kind="date">
                <DatePicker
                  value={excDraft.date}
                  disabled={!canManage}
                  onChange={(date) => setExcDraft((x) => ({ ...x, date }))}
                  className={cn(sx.control, 'justify-start text-start')}
                />
              </SettingsField>
              <SettingsField label={t('settings.confirmation.horaires.start')} kind="time">
                <Time24Input
                  value={excDraft.start || DEFAULT_RANGE_START}
                  disabled={!canManage}
                  onChange={(v) => setExcDraft((x) => ({ ...x, start: v }))}
                  className={sx.control}
                />
              </SettingsField>
              <SettingsField label={t('settings.confirmation.horaires.end')} kind="time">
                <Time24Input
                  value={excDraft.end || DEFAULT_RANGE_END}
                  disabled={!canManage}
                  onChange={(v) => setExcDraft((x) => ({ ...x, end: v }))}
                  className={sx.control}
                />
              </SettingsField>
              <SettingsAddButton disabled={!excDraft.date} onClick={addException}>
                {t('settings.common.add')}
              </SettingsAddButton>
            </div>
          ) : null}
        </SettingsSection>
      </SettingsSections>
      <SettingsDirtyBar
        dirty={dirty}
        saving={saving}
        error={error}
        onCancel={cancel}
        onSave={() => void save()}
      />
      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
    </>
  )
}
