import type { IdeaTimeFilter } from '@/lib/idea-dump-constants'

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)
}

export function isInTimeRange(iso: string, filter: IdeaTimeFilter, now = new Date()): boolean {
  if (filter === 'all') return true

  const t = new Date(iso).getTime()
  const todayStart = startOfDay(now).getTime()
  const todayEnd = endOfDay(now).getTime()

  if (filter === 'today') {
    return t >= todayStart && t <= todayEnd
  }

  if (filter === 'week') {
    const weekStart = new Date(now)
    const day = weekStart.getDay()
    const mondayOffset = day === 0 ? -6 : 1 - day
    weekStart.setDate(weekStart.getDate() + mondayOffset)
    weekStart.setHours(0, 0, 0, 0)
    const weekEnd = new Date(weekStart)
    weekEnd.setDate(weekEnd.getDate() + 6)
    weekEnd.setHours(23, 59, 59, 999)
    return t >= weekStart.getTime() && t <= weekEnd.getTime()
  }

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
  return t >= monthStart.getTime() && t <= monthEnd.getTime()
}

export function isInCalendarMonth(iso: string, month: Date): boolean {
  const t = new Date(iso)
  return t.getFullYear() === month.getFullYear() && t.getMonth() === month.getMonth()
}
