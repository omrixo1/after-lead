// i18n-ignore-file — pure delta math / display kinds, no UI copy.

export type AnalyticsDeltaKind = 'new' | 'none' | 'zero' | 'up' | 'down'

export type AnalyticsDeltaDisplay =
  | { kind: 'new' }
  | { kind: 'none' }
  | { kind: 'zero' }
  | { kind: 'up' | 'down'; pct: number }

/**
 * Relative delta: (current − previous) ÷ previous × 100.
 * `null` when previous is 0 / empty so the UI can show « Nouveau » / « — ».
 */
export function computeDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null
  return Math.round(((current - previous) / previous) * 1000) / 10
}

/**
 * Chip kind from a pre-computed relative delta % (backend `deltaPct`).
 * - previous empty + current > 0 → Nouveau
 * - previous empty → —
 * - ±0 → zero
 * - else ↑ / ↓ with %
 */
export function resolveAnalyticsDelta(
  delta: number | null | undefined,
  currentValue: number,
): AnalyticsDeltaDisplay {
  if (delta == null || !Number.isFinite(delta)) {
    return currentValue > 0 ? { kind: 'new' } : { kind: 'none' }
  }
  if (delta === 0) return { kind: 'zero' }
  return { kind: delta > 0 ? 'up' : 'down', pct: delta }
}

/** Chip label without i18n (« Nouveau » is passed in by the caller). */
export function formatAnalyticsDeltaChip(
  resolved: AnalyticsDeltaDisplay,
  newLabel: string,
): { text: string; tone: 'up' | 'down' | 'neutral' } {
  if (resolved.kind === 'new') return { text: newLabel, tone: 'neutral' }
  if (resolved.kind === 'none') return { text: '—', tone: 'neutral' }
  if (resolved.kind === 'zero') return { text: '0 %', tone: 'neutral' }
  return {
    text: `${resolved.kind === 'up' ? '↑' : '↓'} ${Math.abs(resolved.pct)} %`,
    tone: resolved.kind,
  }
}
