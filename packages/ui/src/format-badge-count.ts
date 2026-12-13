/**
 * Shared count formatter for nav / tab / chip badges.
 * - ≤ 0 or non-finite → hidden (`null`)
 * - > 99 → « 99+ »
 * - else → plain digits (no grouping)
 *
 * KPI cards and table totals keep full locale-formatted numbers; they are not badges.
 * Put the exact count in `title` / `aria-label` when the visible badge is capped.
 */
export function formatBadgeCount(n: number | null | undefined): string | null {
  if (n == null || !Number.isFinite(n) || n <= 0) return null
  const v = Math.floor(n)
  return v > 99 ? '99+' : String(v)
}
