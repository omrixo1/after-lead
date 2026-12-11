import { useState } from 'react'
import { Button } from '@afterlead/ui'

import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import type { CalendarEventDto, CalendarTone } from '@/lib/calendar-api'
import { cn } from '@/lib/utils'

export type EventDraft = {
  title: string
  description: string
  startAt: string
  endAt: string
  allDay: boolean
  calendar: 'personal' | 'team'
  recurrenceFreq: 'none' | 'daily' | 'weekly' | 'monthly'
  reminderMinutes: number[]
  colour: CalendarTone
  kind: 'event' | 'task'
  location: string
}

const emptyDraft = (startIso?: string): EventDraft => {
  const start = startIso ? new Date(startIso) : new Date()
  const end = new Date(start.getTime() + 60 * 60_000)
  const toLocal = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  return {
    title: '',
    description: '',
    startAt: toLocal(start),
    endAt: toLocal(end),
    allDay: false,
    calendar: 'personal',
    recurrenceFreq: 'none',
    reminderMinutes: [15],
    colour: 'info',
    kind: 'event',
    location: '',
  }
}

export function CalendarEventModal({
  open,
  onOpenChange,
  initialStart,
  editing,
  onSave,
  onDelete,
  busy,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  initialStart?: string
  editing?: CalendarEventDto | null
  onSave: (draft: EventDraft) => void | Promise<void>
  onDelete?: () => void | Promise<void>
  busy?: boolean
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<EventDraft>(() => emptyDraft(initialStart))
  const [forKey, setForKey] = useState(`${open}:${editing?.id ?? initialStart ?? ''}`)
  const key = `${open}:${editing?.id ?? initialStart ?? ''}`
  if (forKey !== key) {
    setForKey(key)
    if (editing) {
      const toLocal = (iso: string) => {
        const d = new Date(iso)
        const pad = (n: number) => String(n).padStart(2, '0')
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
      }
      setDraft({
        title: editing.title,
        description: editing.description ?? '',
        startAt: toLocal(editing.start),
        endAt: editing.end ? toLocal(editing.end) : toLocal(editing.start),
        allDay: editing.allDay,
        calendar: editing.calendar ?? 'personal',
        recurrenceFreq: editing.recurrence?.includes('DAILY')
          ? 'daily'
          : editing.recurrence?.includes('WEEKLY')
            ? 'weekly'
            : editing.recurrence?.includes('MONTHLY')
              ? 'monthly'
              : 'none',
        reminderMinutes: editing.reminderMinutes?.length ? editing.reminderMinutes : [],
        colour: editing.colour ?? editing.tone,
        kind: editing.kind ?? 'event',
        location: editing.location ?? '',
      })
    } else {
      setDraft(emptyDraft(initialStart))
    }
  }

  const field = 'h-9 w-full rounded-lg border border-surface-border bg-surface-1 px-3 text-body-md text-content'
  const label = 'mb-1 block text-label text-content-secondary'

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent className="max-w-lg">
        <ModalHeader title={editing ? t('calendar.modal.edit') : t('calendar.modal.title')} />
        <ModalBody className="flex flex-col gap-3">
          <div>
            <label className={label}>{t('calendar.modal.field.title')}</label>
            <input
              className={field}
              value={draft.title}
              onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>{t('calendar.modal.field.kind')}</label>
              <select
                className={field}
                value={draft.kind}
                onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value as 'event' | 'task' }))}
              >
                <option value="event">{t('calendar.modal.kind.event')}</option>
                <option value="task">{t('calendar.modal.kind.task')}</option>
              </select>
            </div>
            <div>
              <label className={label}>{t('calendar.modal.field.calendar')}</label>
              <select
                className={field}
                value={draft.calendar}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, calendar: e.target.value as 'personal' | 'team' }))
                }
              >
                <option value="personal">{t('calendar.source.personal')}</option>
                <option value="team">{t('calendar.source.team')}</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-body-md text-content">
            <input
              type="checkbox"
              checked={draft.allDay}
              onChange={(e) => setDraft((d) => ({ ...d, allDay: e.target.checked }))}
            />
            {t('calendar.modal.field.allDay')}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>{t('calendar.modal.field.start')}</label>
              <input
                type={draft.allDay ? 'date' : 'datetime-local'}
                className={field}
                value={draft.allDay ? draft.startAt.slice(0, 10) : draft.startAt}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    startAt: draft.allDay ? `${e.target.value}T09:00` : e.target.value,
                  }))
                }
              />
            </div>
            {draft.kind !== 'task' ? (
              <div>
                <label className={label}>{t('calendar.modal.field.end')}</label>
                <input
                  type={draft.allDay ? 'date' : 'datetime-local'}
                  className={field}
                  value={draft.allDay ? draft.endAt.slice(0, 10) : draft.endAt}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      endAt: draft.allDay ? `${e.target.value}T18:00` : e.target.value,
                    }))
                  }
                />
              </div>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>{t('calendar.modal.field.recurrence')}</label>
              <select
                className={field}
                value={draft.recurrenceFreq}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    recurrenceFreq: e.target.value as EventDraft['recurrenceFreq'],
                  }))
                }
              >
                <option value="none">{t('calendar.modal.recurrence.none')}</option>
                <option value="daily">{t('calendar.modal.recurrence.daily')}</option>
                <option value="weekly">{t('calendar.modal.recurrence.weekly')}</option>
                <option value="monthly">{t('calendar.modal.recurrence.monthly')}</option>
              </select>
            </div>
            <div>
              <label className={label}>{t('calendar.modal.field.reminder')}</label>
              <select
                className={field}
                value={draft.reminderMinutes[0] ?? 0}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  setDraft((d) => ({ ...d, reminderMinutes: n > 0 ? [n] : [] }))
                }}
              >
                <option value={0}>{t('calendar.modal.reminder.none')}</option>
                <option value={15}>{t('calendar.modal.reminder.m', { n: 15 })}</option>
                <option value={30}>{t('calendar.modal.reminder.m', { n: 30 })}</option>
                <option value={60}>{t('calendar.modal.reminder.h', { n: 1 })}</option>
                <option value={1440}>{t('calendar.modal.reminder.h', { n: 24 })}</option>
              </select>
            </div>
          </div>
          <div>
            <label className={label}>{t('calendar.modal.field.location')}</label>
            <input
              className={field}
              value={draft.location}
              onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))}
            />
          </div>
          <div>
            <label className={label}>{t('calendar.modal.field.notes')}</label>
            <textarea
              className={cn(field, 'h-20 py-2')}
              value={draft.description}
              onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
            />
          </div>
        </ModalBody>
        <ModalFooter>
          {onDelete ? (
            <Button type="button" variant="tertiary" className="me-auto text-critical" onClick={() => void onDelete()}>
              {t('calendar.modal.delete')}
            </Button>
          ) : null}
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            {t('calendar.modal.cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={busy}
            disabled={!draft.title.trim()}
            onClick={() => void onSave(draft)}
          >
            {t('calendar.modal.save')}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
