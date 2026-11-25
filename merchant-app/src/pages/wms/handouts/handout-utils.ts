import type { MessageKey } from '@/lib/i18n'
import type { VariantSearchHit } from '@/lib/inventory-api'
import { displayProductTitle } from '@/lib/variant-display'
import type { HandoutDetail, OrderPrepack, PackTemplate } from '@/lib/wms-handout-api'
import { sx } from '@/pages/settings/settings-ui'

export const control = sx.control

export function errText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback
}

export function hitTitle(h: VariantSearchHit): string {
  return displayProductTitle(h.product.title, h.title) || h.sku || h.id
}

export function templateContents(tpl: Pick<PackTemplate, 'lines'>): string {
  return tpl.lines.map((l) => `${l.qty} × ${l.variant?.title ?? l.variantId}`).join(' + ')
}

/** How many parcels of each template the units still held allow. */
export function makeableTemplates(templates: PackTemplate[], handout: HandoutDetail) {
  const held = new Map(handout.lines.map((l) => [l.variantId, l.held]))
  return templates
    .filter((t) => t.active)
    .map((t) => ({ ...t, maxParcels: Math.min(...t.lines.map((l) => Math.floor((held.get(l.variantId) ?? 0) / l.qty))) }))
    .filter((t) => t.maxParcels > 0)
}

export function prepackLabelKey(p: OrderPrepack) {
  return p.status === 'USED'
    ? ('wmsHandout.prepack.used' as const)
    : p.status === 'RESERVED'
      ? ('wmsHandout.prepack.reserved' as const)
      : ('wmsHandout.prepack.available' as const)
}

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

/** « Unité » (×1) / « Pack ×N » for a single-product bag model; null for mixed bundles. */
export function bagKindLabel(t: Translate, packQty: number | null | undefined): string | null {
  if (packQty == null) return null
  return packQty === 1 ? t('wmsHandout.bag.unit') : t('wmsHandout.bag.pack', { n: packQty })
}
