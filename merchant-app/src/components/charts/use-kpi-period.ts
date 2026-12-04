import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'

/** KPI / dashboard period presets shared by Commandes, Accueil, Analytique. */
export type KpiPeriod = 'today' | '7d' | '30d' | 'month'

export const KPI_PERIODS: KpiPeriod[] = ['today', '7d', '30d', 'month']

const URL_KEY = 'kpiPeriod'
const storageKey = (userId: string) => `kpiPeriod:${userId}`

function parsePeriod(raw: string | null | undefined): KpiPeriod | null {
  if (raw === 'today' || raw === '7d' || raw === '30d' || raw === 'month') return raw
  return null
}

function readStored(userId: string | null | undefined): KpiPeriod | null {
  if (!userId) return null
  try {
    return parsePeriod(localStorage.getItem(storageKey(userId)))
  } catch {
    return null
  }
}

function writeStored(userId: string | null | undefined, period: KpiPeriod) {
  if (!userId) return
  try {
    localStorage.setItem(storageKey(userId), period)
  } catch {
    /* private mode */
  }
}

/**
 * Resolve KPI period: URL `?kpiPeriod=` → localStorage per user → default `today`.
 */
export function useKpiPeriod(): [KpiPeriod, (next: KpiPeriod) => void] {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [searchParams, setSearchParams] = useSearchParams()

  const period = useMemo(() => {
    return parsePeriod(searchParams.get(URL_KEY)) ?? readStored(userId) ?? 'today'
  }, [searchParams, userId])

  const setPeriod = useCallback(
    (next: KpiPeriod) => {
      writeStored(userId, next)
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev)
          if (next === 'today') p.delete(URL_KEY)
          else p.set(URL_KEY, next)
          return p
        },
        { replace: true },
      )
    },
    [setSearchParams, userId],
  )

  return [period, setPeriod]
}
