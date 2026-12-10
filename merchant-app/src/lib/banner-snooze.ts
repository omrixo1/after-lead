// i18n-ignore-file — storage helpers, no UI copy.
import { storageGet, storageSet, storageSubscribe } from '@/lib/storage'
import { useSyncExternalStore } from 'react'

const TZ = 'Africa/Tunis'

export type BannerSnoozeMap = Record<string, { untilDay: string; fingerprint: string }>

/** Calendar day YYYY-MM-DD in the workspace timezone (Tunisia). */
export function bannerDayKey(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** Next calendar day key (snooze expires at start of that day). */
export function bannerTomorrowKey(now = new Date()): string {
  // Noon UTC→Tunis-safe: add 36h then format day, then walk until > today.
  const today = bannerDayKey(now)
  for (let h = 24; h <= 72; h += 12) {
    const next = bannerDayKey(new Date(now.getTime() + h * 3600_000))
    if (next > today) return next
  }
  return today
}

function readMap(): BannerSnoozeMap {
  return storageGet<BannerSnoozeMap>('bannerSnooze') ?? {}
}

/**
 * True when the user dismissed this banner and neither the day nor the set of
 * items has changed. Critical banners use the same snooze (never permanent).
 */
export function isBannerSnoozed(alertKey: string, fingerprint: string, now = new Date()): boolean {
  const row = readMap()[alertKey]
  if (!row) return false
  const today = bannerDayKey(now)
  if (row.untilDay <= today) return false
  return row.fingerprint === fingerprint
}

export function snoozeBanner(alertKey: string, fingerprint: string, now = new Date()): void {
  const map = { ...readMap() }
  map[alertKey] = { untilDay: bannerTomorrowKey(now), fingerprint }
  storageSet('bannerSnooze', map)
}

export function clearBannerSnooze(alertKey: string): void {
  const map = { ...readMap() }
  if (!(alertKey in map)) return
  delete map[alertKey]
  storageSet('bannerSnooze', map)
}

/** Stable fingerprint of item ids (order-independent). */
export function bannerFingerprint(ids: string[]): string {
  return [...ids].sort().join('|')
}

/** React: re-render when snooze map changes. */
export function useBannerSnoozeVersion(): number {
  return useSyncExternalStore(
    (cb) => storageSubscribe('bannerSnooze', cb),
    () => {
      const raw = JSON.stringify(readMap())
      let h = 0
      for (let i = 0; i < raw.length; i++) h = (h * 31 + raw.charCodeAt(i)) >>> 0
      return h
    },
    () => 0,
  )
}
