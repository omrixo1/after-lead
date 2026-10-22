import { Logger } from '@nestjs/common'
import type { AppConnection } from '@prisma/client'

import type {
  ExternalLocation,
  NormalizedCatalogProduct,
  NormalizedCatalogVariant,
} from '../../core/provider-catalog.types'
import { CredentialsCryptoService } from '../../core/credentials-crypto'
import type { WooCredentials } from './woocommerce-verify'

const logger = new Logger('WooCommerceCatalog')

/** Emplacement unique synthétique — Woo n’a pas de multi-locations natives. */
export const WOO_DEFAULT_LOCATION_ID = 'woo-default'

export function wooDefaultLocation(connection: AppConnection): ExternalLocation {
  return {
    id: WOO_DEFAULT_LOCATION_ID,
    legacyId: WOO_DEFAULT_LOCATION_ID,
    name: connection.name || 'Boutique WooCommerce',
    address: null,
    address1: null,
    city: null,
    province: null,
    isActive: true,
  }
}

function basicAuth(key: string, secret: string) {
  return `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`
}

function mapWooProduct(raw: Record<string, unknown>): NormalizedCatalogProduct | null {
  const id = raw.id != null ? String(raw.id) : ''
  if (!id) return null
  const title = String(raw.name ?? 'Sans titre')
  const status = String(raw.status ?? 'publish')
  const images = Array.isArray(raw.images) ? (raw.images as Array<{ src?: string }>) : []
  const imageUrl = images[0]?.src?.trim() || null
  const manageStock = Boolean(raw.manage_stock)
  const stockQty =
    raw.stock_quantity != null && Number.isFinite(Number(raw.stock_quantity))
      ? Number(raw.stock_quantity)
      : null

  const variations = Array.isArray(raw.variations) ? raw.variations : []
  // Produit simple : une variante = le produit lui-même.
  if (!variations.length || raw.type === 'simple') {
    const variant: NormalizedCatalogVariant = {
      externalProductId: id,
      externalVariantId: id,
      inventoryItemId: id,
      title: 'Default',
      productTitle: title,
      sku: raw.sku != null ? String(raw.sku) : null,
      barcode: null,
      price: raw.price != null ? Number(raw.price) : null,
      costPrice: null,
      imageUrl,
      inventoryTracked: manageStock,
      requiresShipping: raw.virtual !== true && raw.downloadable !== true,
      onHand: manageStock ? stockQty : null,
      onHandByLocation:
        manageStock && stockQty != null ? { [WOO_DEFAULT_LOCATION_ID]: stockQty } : undefined,
      status,
    }
    return { externalProductId: id, title, imageUrl, status, variants: [variant] }
  }
  return { externalProductId: id, title, imageUrl, status, variants: [] }
}

async function fetchVariation(
  siteUrl: string,
  auth: string,
  productId: string,
  variationId: number,
): Promise<NormalizedCatalogVariant | null> {
  try {
    const res = await fetch(
      `${siteUrl}/wp-json/wc/v3/products/${productId}/variations/${variationId}`,
      { headers: { Authorization: auth } },
    )
    if (!res.ok) return null
    const v = (await res.json()) as Record<string, unknown>
    const manageStock = Boolean(v.manage_stock)
    const stockQty =
      v.stock_quantity != null && Number.isFinite(Number(v.stock_quantity))
        ? Number(v.stock_quantity)
        : null
    const attrs = Array.isArray(v.attributes)
      ? (v.attributes as Array<{ option?: string }>).map((a) => a.option).filter(Boolean)
      : []
    return {
      externalProductId: productId,
      externalVariantId: String(v.id ?? variationId),
      inventoryItemId: String(v.id ?? variationId),
      title: attrs.length ? attrs.join(' / ') : 'Default',
      productTitle: '',
      sku: v.sku != null ? String(v.sku) : null,
      barcode: null,
      price: v.price != null ? Number(v.price) : null,
      costPrice: null,
      imageUrl: (v.image as { src?: string } | undefined)?.src ?? null,
      inventoryTracked: manageStock,
      requiresShipping: v.virtual !== true && v.downloadable !== true,
      onHand: manageStock ? stockQty : null,
      onHandByLocation:
        manageStock && stockQty != null ? { [WOO_DEFAULT_LOCATION_ID]: stockQty } : undefined,
    }
  } catch (err) {
    logger.warn(`fetchVariation ${productId}/${variationId}: ${err instanceof Error ? err.message : String(err)}`)
    return null
  }
}

export async function wooFetchCatalog(args: {
  connection: AppConnection
  crypto: CredentialsCryptoService
}): Promise<NormalizedCatalogProduct[]> {
  const creds = args.crypto.decryptJson<WooCredentials>(args.connection.credentialsEnc)
  const auth = basicAuth(creds.consumerKey, creds.consumerSecret)
  const out: NormalizedCatalogProduct[] = []
  let page = 1
  for (;;) {
    const res = await fetch(
      `${creds.siteUrl}/wp-json/wc/v3/products?per_page=50&page=${page}&status=publish`,
      { headers: { Authorization: auth } },
    )
    if (!res.ok) break
    const batch = (await res.json()) as unknown[]
    if (!Array.isArray(batch) || !batch.length) break
    for (const raw of batch) {
      if (!raw || typeof raw !== 'object') continue
      const product = mapWooProduct(raw as Record<string, unknown>)
      if (!product) continue
      const variations = Array.isArray((raw as { variations?: number[] }).variations)
        ? ((raw as { variations: number[] }).variations)
        : []
      if (variations.length && (raw as { type?: string }).type === 'variable') {
        const variants: NormalizedCatalogVariant[] = []
        for (const vid of variations) {
          const v = await fetchVariation(creds.siteUrl, auth, product.externalProductId, vid)
          if (v) {
            v.productTitle = product.title
            variants.push(v)
          }
        }
        product.variants = variants.length ? variants : product.variants
      }
      out.push(product)
    }
    if (batch.length < 50) break
    page += 1
    if (page > 40) break
  }
  return out
}

/**
 * Écrit le stock WooCommerce (stock_quantity via REST, manage_stock activé).
 * Produit simple : PUT /products/{id} ; variation : PUT
 * /products/{parent}/variations/{id}. Un retry sur 429 (rate-limit).
 */
export async function wooSetStockQuantity(args: {
  connection: AppConnection
  crypto: CredentialsCryptoService
  inventoryItemId: string
  externalProductId?: string | null
  quantity: number
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}): Promise<void> {
  const creds = args.crypto.decryptJson<WooCredentials>(args.connection.credentialsEnc)
  const auth = basicAuth(creds.consumerKey, creds.consumerSecret)
  const fetchImpl = args.fetchImpl ?? fetch
  const sleep = args.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const isVariation =
    args.externalProductId != null && String(args.externalProductId) !== String(args.inventoryItemId)
  const url = isVariation
    ? `${creds.siteUrl}/wp-json/wc/v3/products/${args.externalProductId}/variations/${args.inventoryItemId}`
    : `${creds.siteUrl}/wp-json/wc/v3/products/${args.inventoryItemId}`
  const body = JSON.stringify({
    manage_stock: true,
    stock_quantity: Math.max(0, Math.floor(args.quantity)),
  })
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await fetchImpl(url, {
      method: 'PUT',
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body,
    })
    if (res.ok) return
    if (res.status === 429 && attempt === 0) {
      const retryAfter = Number(res.headers?.get?.('retry-after') ?? '1')
      await sleep((Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 1) * 1000)
      continue
    }
    let detail = ''
    try {
      const json = (await res.json()) as { message?: string }
      detail = json?.message ? ` — ${json.message}` : ''
    } catch {
      /* corps non JSON */
    }
    throw new Error(`WooCommerce stock_quantity: HTTP ${res.status}${detail}`)
  }
}

export async function wooFetchInventoryAvailable(args: {
  connection: AppConnection
  crypto: CredentialsCryptoService
  inventoryItemId: string
}): Promise<number | null> {
  const creds = args.crypto.decryptJson<WooCredentials>(args.connection.credentialsEnc)
  const auth = basicAuth(creds.consumerKey, creds.consumerSecret)
  // inventoryItemId = product id (simple) ou variation id
  const tryUrls = [
    `${creds.siteUrl}/wp-json/wc/v3/products/${args.inventoryItemId}`,
    `${creds.siteUrl}/wp-json/wc/v3/products/${args.inventoryItemId}?context=edit`,
  ]
  for (const url of tryUrls) {
    try {
      const res = await fetch(url, { headers: { Authorization: auth } })
      if (!res.ok) continue
      const raw = (await res.json()) as Record<string, unknown>
      if (raw.manage_stock !== true) return null
      if (raw.stock_quantity == null) return null
      return Number(raw.stock_quantity)
    } catch {
      /* next */
    }
  }
  // Variation nested: search parent via ?include — fallback null
  return null
}
