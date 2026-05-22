import { addDays, startOfDay } from '@/lib/calendar-utils'
import type { IdeaNote } from '@/lib/idea-dump-storage'

export type IdeaNoteTimeGroup = {
  id: string
  label: string
  notes: IdeaNote[]
}

function monthStorageKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function formatMonthGroupLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number)
  const label = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(
    new Date(year, month - 1, 1),
  )
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function sortByRecent(notes: IdeaNote[]) {
  return [...notes].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )
}

/**
 * Regroupe les notes comme Apple Notes : épinglées, aujourd’hui, 7 j, 30 j, puis par mois.
 */
export function groupNotesByTimePeriod(notes: IdeaNote[], now = new Date()): IdeaNoteTimeGroup[] {
  const todayStart = startOfDay(now)
  const sevenDaysStart = addDays(todayStart, -7)
  const thirtyDaysStart = addDays(todayStart, -30)

  const pinned: IdeaNote[] = []
  const today: IdeaNote[] = []
  const last7: IdeaNote[] = []
  const last30: IdeaNote[] = []
  const byMonth = new Map<string, IdeaNote[]>()

  for (const note of sortByRecent(notes)) {
    if (note.pinned) {
      pinned.push(note)
      continue
    }
    const day = startOfDay(new Date(note.updatedAt))
    const ts = day.getTime()
    if (ts >= todayStart.getTime()) {
      today.push(note)
    } else if (ts >= sevenDaysStart.getTime()) {
      last7.push(note)
    } else if (ts >= thirtyDaysStart.getTime()) {
      last30.push(note)
    } else {
      const key = monthStorageKey(day)
      const bucket = byMonth.get(key) ?? []
      bucket.push(note)
      byMonth.set(key, bucket)
    }
  }

  const groups: IdeaNoteTimeGroup[] = []
  if (pinned.length > 0) {
    groups.push({ id: 'pinned', label: 'Épinglées', notes: pinned })
  }
  if (today.length > 0) {
    groups.push({ id: 'today', label: "Aujourd'hui", notes: today })
  }
  if (last7.length > 0) {
    groups.push({ id: 'last7', label: '7 derniers jours', notes: last7 })
  }
  if (last30.length > 0) {
    groups.push({ id: 'last30', label: '30 derniers jours', notes: last30 })
  }

  for (const key of [...byMonth.keys()].sort((a, b) => b.localeCompare(a))) {
    const monthNotes = byMonth.get(key)
    if (monthNotes?.length) {
      groups.push({
        id: `month:${key}`,
        label: formatMonthGroupLabel(key),
        notes: monthNotes,
      })
    }
  }

  return groups
}
