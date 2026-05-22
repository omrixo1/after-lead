import { Dialog as DialogPrimitive } from 'radix-ui'
import { Loader2, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  createCalendarEvent,
  deleteCalendarEvent,
  updateCalendarEvent,
  type CalendarEventRecord,
} from '@/lib/calendar-api'
import {
  defaultFormState,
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token || !form.title.trim()) return
    setBusy(true)
    setError(null)
    try {
      const body = formStateToApiBody(form)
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
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px]" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 flex max-h-[min(90vh,720px)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl outline-none',
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <DialogPrimitive.Title className="text-lg font-semibold">
                {editing ? 'Modifier l’événement' : 'Nouvel événement'}
              </DialogPrimitive.Title>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Titre, date, couleur et notes — enregistré pour votre équipe.
              </p>
            </div>
            <DialogPrimitive.Close
              type="button"
              className="rounded-lg p-2 text-muted-foreground hover:bg-muted"
              aria-label="Fermer"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {error ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                  {error}
                </p>
              ) : null}

              <div className="space-y-1.5">
                <label className="text-sm font-medium" htmlFor="cal-title">
                  Titre
                </label>
                <Input
                  id="cal-title"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Ex. Réunion équipe"
                  required
                  autoFocus
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 rounded border-input accent-[#1F2937]"
                  checked={form.allDay}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      allDay: e.target.checked,
                      endDate: f.endDate || f.date,
                    }))
                  }
                />
                Toute la journée
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium" htmlFor="cal-date">
                    {form.allDay ? 'Date de début' : 'Date'}
                  </label>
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
                  />
                </div>
                {form.allDay ? (
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium" htmlFor="cal-end-date">
                      Date de fin
                    </label>
                    <Input
                      id="cal-end-date"
                      type="date"
                      value={form.endDate}
                      min={form.date}
                      onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                      required
                    />
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium" htmlFor="cal-start">
                        Début
                      </label>
                      <Input
                        id="cal-start"
                        type="time"
                        value={form.startTime}
                        onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
                        required
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2 sm:grid sm:grid-cols-2 sm:gap-3">
                      <div className="space-y-1.5">
                        <label className="text-sm font-medium" htmlFor="cal-end">
                          Fin
                        </label>
                        <Input
                          id="cal-end"
                          type="time"
                          value={form.endTime}
                          onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
                          required
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium">Couleur</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Couleur de l’événement">
                  {CALENDAR_COLOR_OPTIONS.map((opt) => {
                    const active = form.color === opt.id
                    const swatch = EVENT_COLOR_CLASS[opt.id].dot
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.label}
                        aria-label={opt.label}
                        aria-pressed={active}
                        onClick={() => setForm((f) => ({ ...f, color: opt.id as EventColor }))}
                        className={cn(
                          'flex size-9 items-center justify-center rounded-full border-2 transition-transform',
                          active ? 'scale-110 border-[#1F2937] dark:border-primary' : 'border-transparent',
                        )}
                      >
                        <span className={cn('size-6 rounded-full', swatch)} />
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium" htmlFor="cal-notes">
                  Notes
                </label>
                <textarea
                  id="cal-notes"
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  rows={3}
                  placeholder="Détails optionnels…"
                  className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
              </div>

            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-4">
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
                <span />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
                  Annuler
                </Button>
                <Button type="submit" className={academyPrimarySolidButtonClass} disabled={busy || !form.title.trim()}>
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
