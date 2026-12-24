import { displayProductTitle } from '@/lib/variant-display'
import { kitCompositionLabel } from '@/lib/kit-line'

export type KitComponentView = {
  qty: number
  componentVariantId: string
  free?: boolean
  componentVariant?: {
    id: string
    title: string
    sku: string | null
    product?: { title: string } | null
  }
}

export function kitComponentName(c: KitComponentView): string {
  const product = c.componentVariant?.product?.title
  const variant = c.componentVariant?.title
  return displayProductTitle(product, variant, variant || c.componentVariant?.sku || c.componentVariantId)
}

export function kitVariantComposition(components: KitComponentView[] | undefined): string {
  return kitCompositionLabel(
    (components ?? []).map((c) => ({
      qty: c.qty,
      title: kitComponentName(c),
    })),
  )
}
