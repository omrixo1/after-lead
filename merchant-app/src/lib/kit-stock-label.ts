import type { MessageKey } from '@/lib/i18n'
import type { ProductListItem, ProductVariantRow } from '@/lib/inventory-api'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

/** Catalogue kit stock: one variant → « N kits possibles »; several → max, never a sum. */
export function kitStockLabel(
  avail: number | null | undefined,
  limiting: ProductListItem['kitLimiting'] | ProductVariantRow['kitLimiting'],
  t: T,
  variants?: ProductListItem['kitVariantPossibles'],
) {
  const count = avail ?? 0
  const multi = (variants?.length ?? 0) > 1
  const label = multi ? t('packs.kitsUpTo', { count }) : t('packs.kitsPossible', { count })
  if (multi && variants) {
    return {
      label,
      tip: variants
        .map((v) => t('packs.kitsVariantPossible', { name: v.title, count: v.kitsPossible }))
        .join('\n'),
    }
  }
  if (!limiting) return { label, tip: null as string | null }
  return {
    label,
    tip: t('packs.kitsPossibleTip', {
      name: limiting.title,
      available: limiting.available,
      qty: limiting.qty,
    }),
  }
}

export function maxKitPossible(counts: number[]): number {
  if (!counts.length) return 0
  return Math.max(0, ...counts)
}
