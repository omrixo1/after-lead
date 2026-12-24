import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isYmd, rangeForPreset, ymdInTimeZone } from '@afterlead/ui'

import type { AnalyticsDateBase, AnalyticsPreset } from '@/lib/analytics-api'
import { useTenantTimeZone } from '@/lib/tenant-timezone'

export type AnalyticsCompareMode = 'previous' | 'year' | 'none'

export const ANALYTICS_PERIODS: AnalyticsPreset[] = [
  'today',
  'yesterday',
  '7d',
  '30d',
  '90d',
  'month',
  'lastMonth',
  'custom',
]

const PRESET_SET = new Set<string>(ANALYTICS_PERIODS)
const COMPARE_SET = new Set<AnalyticsCompareMode>(['previous', 'year', 'none'])

export type AnalyticsUrlFilters = {
  preset: AnalyticsPreset
  from?: string
  to?: string
  dateBase: AnalyticsDateBase
  compare: AnalyticsCompareMode
  boutiqueId: string | null
}

function parsePreset(raw: string | null): AnalyticsPreset {
  if (raw && PRESET_SET.has(raw)) return raw as AnalyticsPreset
  return '30d'
}

function parseCompare(raw: string | null): AnalyticsCompareMode {
  if (raw && COMPARE_SET.has(raw as AnalyticsCompareMode)) return raw as AnalyticsCompareMode
  return 'previous'
}

/**
 * Shopify-style analytics filters synced to the URL (`p`, `from`, `to`, `compare`, `shop`).
 * Defaults: 30d · compare previous · no boutique (= all visible).
 */
export function useAnalyticsUrlFilters(defaults?: Partial<AnalyticsUrlFilters>) {
  const [params, setParams] = useSearchParams()
  const timeZone = useTenantTimeZone()
  const today = ymdInTimeZone(new Date(), timeZone)

  const filters = useMemo<AnalyticsUrlFilters>(() => {
    const preset = parsePreset(params.get('p') ?? defaults?.preset ?? null)
    const compare = parseCompare(params.get('compare') ?? defaults?.compare ?? null)
    let from = params.get('from') ?? undefined
    let to = params.get('to') ?? undefined
    if (!isYmd(from) || !isYmd(to)) {
      const range = rangeForPreset(preset === 'custom' ? '30d' : preset, today)
      from = range.from
      to = range.to
    } else if (from > to) {
      const swap = from
      from = to
      to = swap
    }
    const dateBase = params.get('dateBase') === 'action' ? 'action' : 'created'
    const boutiqueId = params.get('shop') || null
    return { preset, from, to, dateBase, compare, boutiqueId }
  }, [params, defaults?.preset, defaults?.compare, today])

  const setFilters = useCallback(
    (next: Partial<AnalyticsUrlFilters> | ((prev: AnalyticsUrlFilters) => AnalyticsUrlFilters)) => {
      setParams(
        (prev) => {
          const cur: AnalyticsUrlFilters = {
            preset: parsePreset(prev.get('p')),
            from: prev.get('from') ?? undefined,
            to: prev.get('to') ?? undefined,
            dateBase: prev.get('dateBase') === 'action' ? 'action' : 'created',
            compare: parseCompare(prev.get('compare')),
            boutiqueId: prev.get('shop') || null,
          }
          const merged = typeof next === 'function' ? next(cur) : { ...cur, ...next }
          const out = new URLSearchParams(prev)
          // Keep unrelated params (e.g. tab).
          if (merged.preset === '30d') out.delete('p')
          else out.set('p', merged.preset)
          if (merged.from) out.set('from', merged.from)
          else out.delete('from')
          if (merged.to) out.set('to', merged.to)
          else out.delete('to')
          if (merged.dateBase === 'created') out.delete('dateBase')
          else out.set('dateBase', merged.dateBase)
          if (merged.compare === 'previous') out.delete('compare')
          else out.set('compare', merged.compare)
          if (merged.boutiqueId) out.set('shop', merged.boutiqueId)
          else out.delete('shop')
          return out
        },
        { replace: true },
      )
    },
    [setParams],
  )

  return { filters, setFilters }
}
