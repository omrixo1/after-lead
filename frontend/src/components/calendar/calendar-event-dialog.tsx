import { Dialog as DialogPrimitive } from 'radix-ui'
import { CalendarDays, Clock, Loader2, StickyNote, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  createCalendarEvent,
  deleteCalendarEvent,
  updateCalendarEvent,
  type CalendarEventRecord,
} from '@/lib/calendar-api'
import {
  addMinutesToTime,
  defaultFormState,
  formDurationMinutes,
  formEndTimeInvalid,
  formatDurationLabel,
  formatFormWhenLabel,
  formStateFromRecord,
  formStateToApiBody,
  type CalendarEventFormState,
} from '@/lib/calendar-event-form'
import {
  CALENDAR_COLOR_OPTIONS,
  EVENT_COLOR_CLASS,
  type EventColor,
} from '@/lib/calendar-types'
import { ApiError } from '@/lib/api'
import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

type CalendarEventDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  token: string | null
  editing: CalendarEventRecord | null
  defaultDate?: Date
  onSaved: () => void
}

const DURATION_PRESETS = [
  { label: '30 min', minutes: 30 },
  { label: '1 h', minutes: 60 },
  { label: '1 h 30', minutes: 90 },
  { label: '2 h', minutes: 120 },
] as const

function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label
      htmlFor={htmlFor}
      className="text-xs font-medium uppercase tracking-wide text-[#868C98] dark:text-muted-foreground"
    >
      {children}
    </label>
  )
}

function SectionCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'rounded-xl border border-[#E8EAED] bg-[#FAFBFC]/80 p-3.5 dark:border-border dark:bg-muted/20',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function CalendarEventDialog({
  open,
  onOpenChange,
  token,
  editing,
  defaultDate,
  onSaved,
}: CalendarEventDialogProps) {
  const [form, setForm] = useState<CalendarEventFormState>(() => defaultFormState(defaultDate))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setForm(editing ? formStateFromRecord(editing) : defaultFormState(defaultDate))
  }, [open, editing, defaultDate])

  const colorStyles = EVENT_COLOR_CLASS[form.color]
  const whenLabel = useMemo(() => formatFormWhenLabel(form), [form])
  const durationMinutes = useMemo(() => formDurationMinutes(form), [form])
  const endInvalid = useMemo(() => formEndTimeInvalid(form), [form])
  const displayTitle = form.title.trim() || (editing ? 'Sans titre' : 'Nouvel événement')

  function applyDuration(minutes: number) {
    setForm((f) => ({
      ...f,
      endTime: addMinutesToTime(f.startTime, minutes),
    }))
  }

  function handleStartTimeChange(startTime: string) {
    setForm((f) => {
      const prevDuration = formDurationMinutes(f) ?? 60
      const safeDuration = prevDuration > 0 ? prevDuration : 60
      return {
        ...f,
        startTime,
        endTime: addMinutesToTime(startTime, safeDuration),
      }
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token || !form.title.trim()) return

    let payload = form
    if (formEndTimeInvalid(form)) {
      payload = { ...form, endTime: addMinutesToTime(form.startTime, 60) }
      setForm(payload)
    }

    setBusy(true)
    setError(null)
    try {
      const body = formStateToApiBody(payload)
      if (editing) {
        await updateCalendarEvent(token, editing.id, body)
      } else {
        await createCalendarEvent(token, body)
      }
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!token || !editing) return
    if (!window.confirm(`Supprimer « ${editing.title} » ?`)) return
    setBusy(true)
    setError(null)
    try {
      await deleteCalendarEvent(token, editing.id)
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 flex max-h-[min(92vh,680px)] w-[calc(100vw-1.5rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-[#E8EAED]/90 bg-white shadow-2xl outline-none dark:border-border dark:bg-card',
          )}
        >
          {/* Live preview strip */}
          <div className={cn('border-b border-[#E8EAED]/80 px-5 py-4 dark:border-border', colorStyles.card)}>
            <div className={cn('rounded-lg border-l-4 px-3 py-2.5 shadow-sm', colorStyles.stripe, colorStyles.card)}>
              <p className={cn('truncate text-base font-semibold', colorStyles.title)}>{displayTitle}</p>
              <p className="mt-0.5 truncate text-xs text-[#5F6368] dark:text-muted-foreground">{whenLabel}</p>
              {durationMinutes != null && durationMinutes > 0 ? (
                <span className="mt-2 inline-flex rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[#3C4043] dark:bg-black/20 dark:text-foreground">
                  {formatDurationLabel(durationMinutes)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-start justify-between gap-3 border-b border-[#E8EAED]/80 px-5 py-3 dark:border-border">
            <div className="flex min-w-0 items-start gap-3">
              <div
                className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF4F0] text-[var(--brand-orange)] dark:bg-[var(--brand-orange)]/15"
                aria-hidden
              >
                <CalendarDays className="size-5" />
              </div>
              <div className="min-w-0">
                <DialogPrimitive.Title className="text-base font-semibold tracking-tight">
                  {editing ? 'Modifier l’événement' : 'Nouvel événement'}
                </DialogPrimitive.Title>
                <p className="mt-0.5 text-xs text-[#868C98] dark:text-muted-foreground">
                  Visible par toute votre équipe
                </p>
              </div>
            </div>
            <DialogPrimitive.Close
              type="button"
              className="rounded-lg p-2 text-[#868C98] transition-colors hover:bg-[#F5F6F8] dark:hover:bg-muted"
              aria-label="Fermer"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {error ? (
                <p
                  className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                  role="alert"
                >
                  {error}
                </p>
              ) : null}

              <div className="space-y-1.5">
                <FieldLabel htmlFor="cal-title">Titre</FieldLabel>
                <Input
                  id="cal-title"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Ex. Réunion équipe, appel client…"
                  required
                  autoFocus
                  className="h-11 border-[#E8EAED] text-base font-medium shadow-sm dark:border-border"
                />
              </div>

              <SectionCard>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Clock className="size-4 text-[#868C98] dark:text-muted-foreground" aria-hidden />
                    <span className="text-sm font-medium">Toute la journée</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.allDay}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        allDay: !f.allDay,
                        endDate: f.endDate || f.date,
                      }))
                    }
                    className={cn(
                      'relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors',
                      form.allDay ? 'bg-[var(--brand-orange)]' : 'bg-[#E8EAED] dark:bg-muted',
                    )}
                  >
                    <span
                      className={cn(
                        'absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform',
                        form.allDay ? 'translate-x-[22px]' : 'translate-x-0.5',
                      )}
                    />
                  </button>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <FieldLabel htmlFor="cal-date">{form.allDay ? 'Date de début' : 'Date'}</FieldLabel>
                    <Input
                      id="cal-date"
                      type="date"
                      value={form.date}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          date: e.target.value,
                          endDate: f.endDate < e.target.value ? e.target.value : f.endDate,
                        }))
                      }
                      required
                      className="border-[#E8EAED] dark:border-border"
                    />
                  </div>

                  {form.allDay ? (
                    <div className="space-y-1.5 sm:col-span-2">
                      <FieldLabel htmlFor="cal-end-date">Date de fin</FieldLabel>
                      <Input
                        id="cal-end-date"
                        type="date"
                        value={form.endDate}
                        min={form.date}
                        onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                        required
                        className="border-[#E8EAED] dark:border-border"
                      />
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <FieldLabel htmlFor="cal-start">Début</FieldLabel>
                        <Input
                          id="cal-start"
                          type="time"
                          value={form.startTime}
                          onChange={(e) => handleStartTimeChange(e.target.value)}
                          required
                          className="border-[#E8EAED] tabular-nums dark:border-border"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <FieldLabel htmlFor="cal-end">Fin</FieldLabel>
                        <Input
                          id="cal-end"
                          type="time"
                          value={form.endTime}
                          onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
                          required
                          aria-invalid={endInvalid}
                          className={cn(
                            'border-[#E8EAED] tabular-nums dark:border-border',
                            endInvalid && 'border-amber-400 ring-1 ring-amber-400/40',
                          )}
                        />
                      </div>
                    </>
                  )}
                </div>

                {!form.allDay ? (
                  <div className="mt-3 space-y-2">
                    <FieldLabel>Durée rapide</FieldLabel>
                    <div className="flex flex-wrap gap-1.5">
                      {DURATION_PRESETS.map((preset) => {
                        const active = durationMinutes === preset.minutes
                        return (
                          <button
                            key={preset.minutes}
                            type="button"
                            onClick={() => applyDuration(preset.minutes)}
                            className={cn(
                              'rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                              active
                                ? 'border-[var(--brand-orange)] bg-[#FFF4F0] text-[var(--brand-orange)]'
                                : 'border-[#E8EAED] bg-white text-[#525866] hover:border-[#D1D5DB] dark:border-border dark:bg-card dark:text-foreground',
                            )}
                          >
                            {preset.label}
                          </button>
                        )
                      })}
                    </div>
                    {endInvalid ? (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        L&apos;heure de fin doit être après le début — ajustez ou enregistrez pour corriger
                        automatiquement (+1 h).
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </SectionCard>

              <div className="space-y-2">
                <FieldLabel>Couleur</FieldLabel>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Couleur de l’événement">
                  {CALENDAR_COLOR_OPTIONS.map((opt) => {
                    const active = form.color === opt.id
                    const styles = EVENT_COLOR_CLASS[opt.id]
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.label}
                        aria-label={opt.label}
                        aria-pressed={active}
                        onClick={() => setForm((f) => ({ ...f, color: opt.id as EventColor }))}
                        className={cn(
                          'flex size-9 items-center justify-center rounded-full border transition-all',
                          active
                            ? 'border-[var(--brand-orange)] bg-[#FFF4F0] shadow-sm ring-2 ring-[var(--brand-orange)]/25'
                            : 'border-[#E8EAED] bg-white hover:border-[#D1D5DB] dark:border-border dark:bg-card',
                        )}
                      >
                        <span className={cn('size-5 rounded-full', styles.dot)} />
                      </button>
                    )
                  })}
                </div>
              </div>

              <SectionCard>
                <div className="mb-2 flex items-center gap-2">
                  <StickyNote className="size-4 text-[#868C98] dark:text-muted-foreground" aria-hidden />
                  <FieldLabel htmlFor="cal-notes">Notes</FieldLabel>
                </div>
                <textarea
                  id="cal-notes"
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  rows={3}
                  placeholder="Lien visio, ordre du jour, participants…"
                  className="w-full resize-y rounded-lg border border-[#E8EAED] bg-white px-3 py-2 text-sm outline-none placeholder:text-[#868C98] focus-visible:border-[var(--brand-orange)]/40 focus-visible:ring-2 focus-visible:ring-[var(--brand-orange)]/15 dark:border-border dark:bg-card dark:placeholder:text-muted-foreground"
                />
              </SectionCard>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8EAED]/80 bg-[#FAFBFC]/60 px-5 py-4 dark:border-border dark:bg-muted/10">
              {editing ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={busy}
                  onClick={() => void handleDelete()}
                >
                  <Trash2 className="size-4" aria-hidden />
                  Supprimer
                </Button>
              ) : (
                <span className="text-xs text-[#868C98] dark:text-muted-foreground">
                  Échap pour fermer
                </span>
              )}
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onOpenChange(false)}
                  className="border-[#E8EAED] dark:border-border"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className={cn('min-w-[7rem]', academyPrimarySolidButtonClass)}
                  disabled={busy || !form.title.trim()}
                >
                  {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                  {editing ? 'Enregistrer' : 'Créer'}
                </Button>
              </div>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
