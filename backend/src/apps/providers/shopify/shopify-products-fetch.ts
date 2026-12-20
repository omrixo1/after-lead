import type { CatalogVariantInput } from '../../../inventory/inventory.types'
import { normalizeShopifyGidOrId } from '../../../inventory/shopify-id'
import { isGiftCardProduct } from '../../../inventory/gift-card'
import type { ShopifyThrottleStatus } from './shopify-orders-fetch'

export { isGiftCardProduct }

/** Page petite : inventoryLevels imbriqués font exploser le coût GraphQL (>1000). */
export const SHOPIFY_PRODUCTS_PAGE_SIZE = 10

/** Ne pas sélectionner `extensions` — Shopify le renvoie automatiquement (sinon QueryRoot error). */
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
        isGiftCard
        featuredImage { url }
        variants(first: 40) {
          edges {
            node {
              legacyResourceId
              title
              sku
              barcode
              price
              image { url }
              requiresComponents
              productVariantComponents(first: 25) {
                nodes {
                  quantity
                  productVariant { legacyResourceId }
                }
              }
              inventoryPolicy
              inventoryItem {
                legacyResourceId
                tracked
                requiresShipping
                unitCost { amount }
                measurement { weight { value unit } }
                inventoryLevels(first: 15) {
                  pageInfo { hasNextPage endCursor }
                  edges {
                    node {
                      location { legacyResourceId }
                      quantities(names: ["available"]) {
                        name
                        quantity
                      }
                    }
                  }
                }
              }
              inventoryQuantity
            }
          }
        }
      }
    }
  }
}
`

/** Query légère pour sync catalogue sans import stock (pas de inventoryLevels). */
export const PRODUCTS_BULK_QUERY_LIGHT = `
query ProductsPageLight($cursor: String, $first: Int!) {
  products(first: $first, after: $cursor, sortKey: UPDATED_AT) {
    pageInfo { hasNextPage endCursor }
    edges {
      node {
        legacyResourceId
        title
        description
        status
        isGiftCard
        featuredImage { url }
        variants(first: 50) {
          edges {
            node {
              legacyResourceId
              title
              sku
              barcode
              price
              image { url }
              requiresComponents
              productVariantComponents(first: 25) {
                nodes {
                  quantity
                  productVariant { legacyResourceId }
                }
              }
              inventoryPolicy
              inventoryItem {
                legacyResourceId
                tracked
                requiresShipping
                unitCost { amount }
                measurement { weight { value unit } }
              }
              inventoryQuantity
            }
          }
        }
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

function sumAvailableFromLevels(
  inventoryItem: {
    tracked?: boolean
    inventoryLevels?: {
      edges?: Array<{
        node?: {
          location?: { legacyResourceId?: string; name?: string } | null
          quantities?: Array<{ name?: string; quantity?: number }> | null
        }
      }>
    } | null
  } | null | undefined,
  locationFilterId?: string | null,
): { qty: number | null; tracked: boolean; needsLevelPagination: boolean } {
  if (!inventoryItem) {
    return { qty: null, tracked: true, needsLevelPagination: false }
  }
  const tracked = inventoryItem.tracked !== false
  if (!tracked) {
    return { qty: null, tracked: false, needsLevelPagination: false }
  }
  const edges = inventoryItem.inventoryLevels?.edges ?? []
  const pageInfo = (inventoryItem.inventoryLevels as { pageInfo?: { hasNextPage?: boolean } } | undefined)
    ?.pageInfo
  let sum = 0
  let sawQty = false
  for (const edge of edges) {
    const locId = normalizeShopifyGidOrId(edge.node?.location?.legacyResourceId)
    if (locationFilterId && locId && locId !== normalizeShopifyGidOrId(locationFilterId)) {
      continue
    }
    const available = (edge.node?.quantities ?? []).find((q) => q.name === 'available')
    if (available?.quantity != null && Number.isFinite(Number(available.quantity))) {
      sum += Number(available.quantity)
      sawQty = true
    }
  }
  return {
    qty: sawQty ? sum : null,
    tracked: true,
    needsLevelPagination: Boolean(pageInfo?.hasNextPage),
  }
}

export function mapGraphqlProductsPage(
  payload: unknown,
  opts?: { locationId?: string | null },
): ShopifyProductsPage {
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
    const productId = normalizeShopifyGidOrId(p.legacyResourceId as string)
    const productTitle = String(p.title ?? 'Produit')
    const description = p.description != null ? String(p.description) : null
    const rawStatus = String(p.status ?? 'ACTIVE').toUpperCase()
    const productStatus =
      rawStatus === 'ARCHIVED' || rawStatus === 'DRAFT' || rawStatus === 'ACTIVE'
        ? (rawStatus as 'ACTIVE' | 'DRAFT' | 'ARCHIVED')
        : 'ACTIVE'
    const isGiftCard = Boolean(p.isGiftCard) || isGiftCardProduct('', productTitle)
    const productImageUrl =
      (p.featuredImage as { url?: string } | undefined)?.url != null
        ? String((p.featuredImage as { url?: string }).url)
        : null
    const vEdges =
      ((p.variants as { edges?: Array<{ node?: Record<string, unknown> }> })?.edges ?? [])
    for (const ve of vEdges) {
      const v = ve.node ?? {}
      const variantId = normalizeShopifyGidOrId(v.legacyResourceId as string)
      if (!productId || !variantId) continue
      const invItem = v.inventoryItem as {
        legacyResourceId?: string
        tracked?: boolean
        requiresShipping?: boolean
        unitCost?: { amount?: string | number } | null
        inventoryLevels?: {
          pageInfo?: { hasNextPage?: boolean }
          edges?: Array<{
            node?: {
              location?: { legacyResourceId?: string }
              quantities?: Array<{ name?: string; quantity?: number }>
            }
          }>
        }
        measurement?: { weight?: { value?: number; unit?: string } }
      } | null
      const stock = sumAvailableFromLevels(invItem, opts?.locationId)
      // Fallback inventoryQuantity si levels absents / sans qty
      let channelOnHand = stock.qty
      if (channelOnHand == null && stock.tracked && v.inventoryQuantity != null) {
        const n = Number(v.inventoryQuantity)
        if (Number.isFinite(n)) channelOnHand = n
      }
      const costRaw = invItem?.unitCost?.amount
      const costPrice =
        costRaw != null && Number.isFinite(Number(costRaw)) ? Number(costRaw) : null
      const requiresShipping = !isGiftCard && invItem?.requiresShipping !== false
      const requiresComponents = Boolean(v.requiresComponents)
      const bundleNodes =
        (
          v.productVariantComponents as {
            nodes?: Array<{
              quantity?: number
              productVariant?: { legacyResourceId?: string } | null
            }>
          } | null
        )?.nodes ?? []
      const bundleComponents = bundleNodes
        .map((n) => {
          const ext = normalizeShopifyGidOrId(n.productVariant?.legacyResourceId)
          const qty = Math.floor(Number(n.quantity) || 0)
          return ext && qty > 0 ? { externalVariantId: ext, qty } : null
        })
        .filter((x): x is { externalVariantId: string; qty: number } => Boolean(x))
      variants.push({
        externalProductId: productId,
        externalVariantId: variantId,
        productTitle,
        productStatus,
        variantTitle: String(v.title ?? 'Default'),
        description,
        sku: v.sku != null && String(v.sku).trim() ? String(v.sku).trim() : null,
        barcode: v.barcode != null ? String(v.barcode) : null,
        price: Number(v.price ?? 0) || 0,
        costPrice,
        imageUrl:
          (v.image as { url?: string } | undefined)?.url != null
            ? String((v.image as { url?: string }).url)
            : productImageUrl,
        productImageUrl,
        weightGrams: weightGrams(v as never),
        inventoryItemId: invItem?.legacyResourceId
          ? normalizeShopifyGidOrId(invItem.legacyResourceId)
          : null,
        inventoryTracked: stock.tracked,
        inventoryPolicy: (String(v.inventoryPolicy ?? '').toUpperCase() === 'CONTINUE'
          ? 'CONTINUE'
          : 'DENY') as 'CONTINUE' | 'DENY',
        requiresShipping,
        channelOnHand,
        requiresComponents,
        ...(bundleComponents.length || requiresComponents ? { bundleComponents } : {}),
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
  const productId = normalizeShopifyGidOrId(product.id as string | number)
  const productTitle = String(product.title ?? 'Produit')
  const description = product.body_html != null ? String(product.body_html) : null
  const images = Array.isArray(product.images) ? product.images : []
  const productImageUrl =
    images[0] && typeof images[0] === 'object' && (images[0] as { src?: string }).src
      ? String((images[0] as { src?: string }).src)
      : null
  const variants = Array.isArray(product.variants) ? product.variants : []
  const productType = String(product.product_type ?? '').toLowerCase()
  const isGiftCard = isGiftCardProduct(productType, productTitle)
  const rawStatus = String(product.status ?? 'ACTIVE').toUpperCase()
  const productStatus =
    rawStatus === 'ARCHIVED' || rawStatus === 'DRAFT' || rawStatus === 'ACTIVE'
      ? (rawStatus as 'ACTIVE' | 'DRAFT' | 'ARCHIVED')
      : 'ACTIVE'
  return variants
    .map((raw) => {
      const v = raw as Record<string, unknown>
      const tracked = v.inventory_management != null && String(v.inventory_management).length > 0
      const requiresShipping =
        !isGiftCard &&
        (v.requires_shipping == null ? true : Boolean(v.requires_shipping))
      return {
        externalProductId: productId,
        externalVariantId: normalizeShopifyGidOrId(v.id as string | number),
        productTitle,
        productStatus,
        variantTitle: String(v.title ?? 'Default'),
        description,
        sku: v.sku != null && String(v.sku).trim() ? String(v.sku).trim() : null,
        barcode: v.barcode != null ? String(v.barcode) : null,
        price: Number(v.price ?? 0) || 0,
        imageUrl: productImageUrl,
        productImageUrl,
        inventoryItemId:
          v.inventory_item_id != null ? normalizeShopifyGidOrId(v.inventory_item_id as string | number) : null,
        inventoryTracked: tracked,
        inventoryPolicy: (String(v.inventory_policy ?? '').toLowerCase() === 'continue'
          ? 'CONTINUE'
          : 'DENY') as 'CONTINUE' | 'DENY',
        requiresShipping,
        channelOnHand:
          tracked && v.inventory_quantity != null && Number.isFinite(Number(v.inventory_quantity))
            ? Number(v.inventory_quantity)
            : null,
      }
    })
    .filter((v) => v.externalVariantId)
}
