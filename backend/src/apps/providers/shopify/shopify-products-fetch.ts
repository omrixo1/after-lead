import type { CatalogVariantInput } from '../../../inventory/inventory.types'
import type { ShopifyThrottleStatus } from './shopify-orders-fetch'

export const SHOPIFY_PRODUCTS_PAGE_SIZE = 50

export const PRODUCTS_BULK_QUERY = `
query ProductsPage($cursor: String, $first: Int!) {
  products(first: $first, after: $cursor, sortKey: UPDATED_AT) {
    pageInfo { hasNextPage endCursor }
    edges {
      node {
        legacyResourceId
        title
        description
        status
        featuredImage { url }
        variants(first: 100) {
          edges {
            node {
              legacyResourceId
              title
              sku
              barcode
              price
              image { url }
              inventoryItem {
                legacyResourceId
                measurement { weight { value unit } }
              }
              inventoryQuantity
            }
          }
        }
      }
    }
  }
  extensions {
    cost {
      throttleStatus {
        maximumAvailable
        currentlyAvailable
        restoreRate
      }
    }
  }
}
`

export type ShopifyProductsPage = {
  variants: CatalogVariantInput[]
  hasNextPage: boolean
  endCursor: string | null
  throttleStatus: ShopifyThrottleStatus | null
}

function weightGrams(node: {
  inventoryItem?: {
    measurement?: { weight?: { value?: number; unit?: string } | null } | null
  } | null
}): number | null {
  const w = node.inventoryItem?.measurement?.weight
  if (!w?.value || !Number.isFinite(w.value)) return null
  const unit = String(w.unit ?? 'GRAMS').toUpperCase()
  if (unit === 'KILOGRAMS' || unit === 'KG') return Math.round(w.value * 1000)
  if (unit === 'POUNDS' || unit === 'LB') return Math.round(w.value * 453.592)
  return Math.round(w.value)
}

export function mapGraphqlProductsPage(payload: unknown): ShopifyProductsPage {
  const root = (payload ?? {}) as {
    data?: {
      products?: {
        pageInfo?: { hasNextPage?: boolean; endCursor?: string | null }
        edges?: Array<{ node?: Record<string, unknown> }>
      }
    }
    extensions?: {
      cost?: {
        throttleStatus?: ShopifyThrottleStatus
      }
    }
  }
  const products = root.data?.products
  const variants: CatalogVariantInput[] = []
  for (const edge of products?.edges ?? []) {
    const p = edge.node ?? {}
    const productId = String(p.legacyResourceId ?? '')
    const productTitle = String(p.title ?? 'Produit')
    const description = p.description != null ? String(p.description) : null
    const productImageUrl =
      (p.featuredImage as { url?: string } | undefined)?.url != null
        ? String((p.featuredImage as { url?: string }).url)
        : null
    const vEdges =
      ((p.variants as { edges?: Array<{ node?: Record<string, unknown> }> })?.edges ?? [])
    for (const ve of vEdges) {
      const v = ve.node ?? {}
      const variantId = String(v.legacyResourceId ?? '')
      if (!productId || !variantId) continue
      const invItem = v.inventoryItem as { legacyResourceId?: string } | undefined
      variants.push({
        externalProductId: productId,
        externalVariantId: variantId,
        productTitle,
        variantTitle: String(v.title ?? 'Default'),
        description,
        sku: v.sku != null && String(v.sku).trim() ? String(v.sku).trim() : null,
        barcode: v.barcode != null ? String(v.barcode) : null,
        price: Number(v.price ?? 0) || 0,
        imageUrl:
          (v.image as { url?: string } | undefined)?.url != null
            ? String((v.image as { url?: string }).url)
            : productImageUrl,
        productImageUrl,
        weightGrams: weightGrams(v as never),
        inventoryItemId: invItem?.legacyResourceId != null ? String(invItem.legacyResourceId) : null,
        shopifyOnHand:
          v.inventoryQuantity != null && Number.isFinite(Number(v.inventoryQuantity))
            ? Number(v.inventoryQuantity)
            : null,
      })
    }
  }
  return {
    variants,
    hasNextPage: Boolean(products?.pageInfo?.hasNextPage),
    endCursor: products?.pageInfo?.endCursor ?? null,
    throttleStatus: root.extensions?.cost?.throttleStatus ?? null,
  }
}

/** Map webhook REST product payload → catalog variants. */
export function mapShopifyProductWebhook(payload: unknown): CatalogVariantInput[] {
  const product = (payload ?? {}) as Record<string, unknown>
  const productId = String(product.id ?? '')
  const productTitle = String(product.title ?? 'Produit')
  const description = product.body_html != null ? String(product.body_html) : null
  const images = Array.isArray(product.images) ? product.images : []
  const productImageUrl =
    images[0] && typeof images[0] === 'object' && (images[0] as { src?: string }).src
      ? String((images[0] as { src?: string }).src)
      : null
  const variants = Array.isArray(product.variants) ? product.variants : []
  return variants.map((raw) => {
    const v = raw as Record<string, unknown>
    return {
      externalProductId: productId,
      externalVariantId: String(v.id ?? ''),
      productTitle,
      variantTitle: String(v.title ?? 'Default'),
      description,
      sku: v.sku != null && String(v.sku).trim() ? String(v.sku).trim() : null,
      barcode: v.barcode != null ? String(v.barcode) : null,
      price: Number(v.price ?? 0) || 0,
      imageUrl: productImageUrl,
      productImageUrl,
      inventoryItemId: v.inventory_item_id != null ? String(v.inventory_item_id) : null,
      shopifyOnHand:
        v.inventory_quantity != null && Number.isFinite(Number(v.inventory_quantity))
          ? Number(v.inventory_quantity)
          : null,
    }
  }).filter((v) => v.externalVariantId)
}
