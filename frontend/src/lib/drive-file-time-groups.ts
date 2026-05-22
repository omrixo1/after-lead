import { addDays, startOfDay } from '@/lib/calendar-utils'
import type { DriveFile } from '@/lib/drive-storage'

export type DriveFileTimeGroup = {
  id: string
  label: string
  files: DriveFile[]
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

function sortByRecent(files: DriveFile[]) {
  return [...files].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )
}

export function groupFilesByTimePeriod(files: DriveFile[], now = new Date()): DriveFileTimeGroup[] {
  const todayStart = startOfDay(now)
  const sevenDaysStart = addDays(todayStart, -7)
  const thirtyDaysStart = addDays(todayStart, -30)

  const today: DriveFile[] = []
  const last7: DriveFile[] = []
  const last30: DriveFile[] = []
  const byMonth = new Map<string, DriveFile[]>()

  for (const file of sortByRecent(files)) {
    const day = startOfDay(new Date(file.updatedAt))
    const ts = day.getTime()
    if (ts >= todayStart.getTime()) {
      today.push(file)
    } else if (ts >= sevenDaysStart.getTime()) {
      last7.push(file)
    } else if (ts >= thirtyDaysStart.getTime()) {
      last30.push(file)
    } else {
      const key = monthStorageKey(day)
      const bucket = byMonth.get(key) ?? []
      bucket.push(file)
      byMonth.set(key, bucket)
    }
  }

  const groups: DriveFileTimeGroup[] = []
  if (today.length > 0) {
    groups.push({ id: 'today', label: "Aujourd'hui", files: today })
  }
  if (last7.length > 0) {
    groups.push({ id: 'last7', label: '7 derniers jours', files: last7 })
  }
  if (last30.length > 0) {
    groups.push({ id: 'last30', label: '30 derniers jours', files: last30 })
  }

  for (const key of [...byMonth.keys()].sort((a, b) => b.localeCompare(a))) {
    const monthFiles = byMonth.get(key)
    if (monthFiles?.length) {
      groups.push({
        id: `month:${key}`,
        label: formatMonthGroupLabel(key),
        files: monthFiles,
      })
    }
  }

  return groups
}
