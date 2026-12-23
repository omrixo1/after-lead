import { dateFormatter } from '@afterlead/shared'

import type { RecallPreset } from '@/lib/confirmation-api'
import { TUNIS_TIME_ZONE } from '@/lib/date-format'
import { getAppLocale, translate, type MessageKey } from '@/lib/i18n'

/** Options de rappel (un clic = planifié). « Ce soir » = fin des horaires
 * d’appel − 1 h ; « Demain matin » = début des horaires d’appel. */
export const RECALL_CHIPS: Array<{
  key: string
  label: MessageKey
  preset?: Exclude<RecallPreset, 'custom'>
  kind: 'preset' | 'custom'
}> = [
  { key: '1', label: 'confirmationQueue.recall.15m', preset: '15m', kind: 'preset' },
  { key: '2', label: 'confirmationQueue.recall.30m', preset: '30m', kind: 'preset' },
  { key: '3', label: 'confirmationQueue.recall.1h', preset: '1h', kind: 'preset' },
  { key: '4', label: 'confirmationQueue.recall.2h', preset: '2h', kind: 'preset' },
  { key: '5', label: 'confirmationQueue.recall.tonight', preset: 'tonight_18', kind: 'preset' },
  { key: '6', label: 'confirmationQueue.recall.tomorrowMorning', preset: 'tomorrow_morning', kind: 'preset' },
  { key: '7', label: 'confirmationQueue.recall.custom', kind: 'custom' },
]

const RECALL_OFFSET_MIN: Partial<Record<RecallPreset, number>> = { '15m': 15, '30m': 30, '1h': 60, '2h': 120 }

/** Heure cible affichée (heure de Tunis, mêmes règles que le serveur) :
 * une option qui tomberait après la fermeture affiche « Demain 09:00 » ;
 * « Ce soir » (fin des horaires − 1 h) est masqué une fois l’heure passée ;
 * « Demain matin » = début des horaires, 09:00 pour un espace 24 h/24. */
export function recallChipView(
  chip: (typeof RECALL_CHIPS)[number],
  workHours?: { start: string; end: string } | null,
  now: Date = new Date(),
): { hint: string; hidden: boolean } {
  const mins = (v: string | undefined, fallback: string) => {
    const [h, m] = (v || fallback).split(':').map((x) => Number(x))
    return (Number.isFinite(h) ? h : Number(fallback.split(':')[0])) * 60 + (Number.isFinite(m) ? m : 0)
  }
  const label = (total: number) =>
    `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
  const tunis = (d: Date) => {
    const parts = dateFormatter('en-GB', {
      timeZone: TUNIS_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d)
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '0'
    return { day: `${get('year')}-${get('month')}-${get('day')}`, mins: (Number(get('hour')) % 24) * 60 + Number(get('minute')) }
  }
  const start = mins(workHours?.start, '09:00')
  const end = mins(workHours?.end, '18:00')
  const allDay = start === 0 && end >= 23 * 60 + 59
  const morning = allDay || start < 6 * 60 ? 9 * 60 : start
  const evening = allDay ? 20 * 60 : Math.max(start, end - 60)
  const tomorrow = translate(getAppLocale(), 'confirmationQueue.recall.tomorrowAt', { time: label(morning) })
  const today = tunis(now)

  const offset = chip.preset ? RECALL_OFFSET_MIN[chip.preset] : undefined
  if (offset != null) {
    const target = tunis(new Date(now.getTime() + offset * 60_000))
    if (allDay) return { hint: label(target.mins), hidden: false }
    if (target.day !== today.day || target.mins >= end) return { hint: tomorrow, hidden: false }
    if (target.mins < start) return { hint: label(start), hidden: false }
    return { hint: label(target.mins), hidden: false }
  }
  if (chip.preset === 'tonight_18') return { hint: label(evening), hidden: today.mins >= evening }
  if (chip.preset === 'tomorrow_morning') return { hint: tomorrow, hidden: false }
  return { hint: '', hidden: false }
}
