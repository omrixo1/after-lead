import { Logger } from '@nestjs/common'
import type { AppConnection } from '@prisma/client'

import { normalizeExternalId } from '../../core/external-id'
import type { ExternalLocation } from '../../core/provider-catalog.types'
import { CredentialsCryptoService } from '../../core/credentials-crypto'
import { shopifyGraphqlRequest } from './shopify-graphql'
import type { ShopifyCredentials } from './shopify-verify'

/** Aligné sur shopify.adapter — éviter import circulaire. */
const DEFAULT_SHOPIFY_API_VERSION = '2026-10'

const logger = new Logger('ShopifyInventory')

function inventoryItemGid(inventoryItemId: string): string {
  return inventoryItemId.startsWith('gid://')
    ? inventoryItemId
    : `gid://shopify/InventoryItem/${inventoryItemId}`
}

export async function shopifyFetchLocations(args: {
  connection: AppConnection
  crypto: CredentialsCryptoService
  apiVersion?: string
}): Promise<ExternalLocation[]> {
  const creds = args.crypto.decryptJson<ShopifyCredentials>(args.connection.credentialsEnc)
  if (!creds.accessToken || !creds.shop) return []
  const version = args.apiVersion?.trim() || DEFAULT_SHOPIFY_API_VERSION
  const result = await shopifyGraphqlRequest({
    shop: creds.shop,
    accessToken: creds.accessToken,
    apiVersion: version,
    operation: 'ShopifyLocations',
    query: `
      query ShopifyLocations {
        locations(first: 50, includeInactive: false) {
          edges {
            node {
              id
              name
              isActive
              address {
                address1
                city
                province
                country
              }
            }
          }
        }
      }
    `,
    logger,
  })
  const edges =
    (
      result.data as {
        locations?: {
          edges?: Array<{
            node?: {
              id?: string
              name?: string
              isActive?: boolean
              address?: {
                address1?: string | null
                city?: string | null
                province?: string | null
                country?: string | null
              } | null
            }
          }>
        }
      }
    )?.locations?.edges ?? []
  return edges
    .map((e) => e.node)
    .filter((n): n is NonNullable<typeof n> => Boolean(n?.id && n.name))
    .filter((n) => n.isActive !== false)
    .map((n) => {
      const addr = n.address
      const parts = [addr?.address1, addr?.city, addr?.province].filter(Boolean)
      const legacyId = normalizeExternalId(n.id!) || null
      return {
        id: n.id!,
        legacyId,
        name: n.name!,
        address: parts.length ? parts.join(', ') : null,
        address1: addr?.address1?.trim() || null,
        city: addr?.city?.trim() || null,
        province: addr?.province?.trim() || null,
        isActive: true,
      }
    })
}

function locationGid(locationId: string): string {
  return locationId.startsWith('gid://')
    ? locationId
    : `gid://shopify/Location/${locationId}`
}

/**
 * Écrit la quantité DISPONIBLE d’un article sur un emplacement
 * (inventorySetQuantities, scope write_inventory). Le client GraphQL
 * gère déjà 429 / throttle avec retries.
 */
export async function shopifySetAvailableQuantity(args: {
  connection: AppConnection
  crypto: CredentialsCryptoService
  inventoryItemId: string
  locationId: string
  quantity: number
  apiVersion?: string
}): Promise<void> {
  const creds = args.crypto.decryptJson<ShopifyCredentials>(args.connection.credentialsEnc)
  if (!creds.accessToken || !creds.shop) {
    throw new Error('Connexion Shopify incomplète (jeton ou domaine manquant)')
  }
  const version = args.apiVersion?.trim() || DEFAULT_SHOPIFY_API_VERSION
  await shopifyGraphqlRequest({
    shop: creds.shop,
    accessToken: creds.accessToken,
    apiVersion: version,
    operation: 'InventorySetQuantities',
    query: `
      mutation InventorySetQuantities($input: InventorySetQuantitiesInput!) {
        inventorySetQuantities(input: $input) {
          inventoryAdjustmentGroup { id }
          userErrors { field message }
        }
      }
    `,
    variables: {
      input: {
        name: 'available',
        reason: 'correction',
        referenceDocumentUri: 'afterlead://stock-push',
        inventories: [
          {
            inventoryItemId: inventoryItemGid(args.inventoryItemId),
            locationId: locationGid(args.locationId),
            quantity: Math.max(0, Math.floor(args.quantity)),
          },
        ],
      },
    },
    logger,
  })
}

/** Rename the SKU of a Shopify variant (its inventory item carries the SKU). Needs write_inventory. */
export async function shopifyUpdateInventoryItemSku(args: {
  connection: AppConnection
  crypto: CredentialsCryptoService
  inventoryItemId: string
  sku: string
  apiVersion?: string
}): Promise<void> {
  const creds = args.crypto.decryptJson<ShopifyCredentials>(args.connection.credentialsEnc)
  if (!creds.accessToken || !creds.shop) {
    throw new Error('Connexion Shopify incomplète (jeton ou domaine manquant)')
  }
  const version = args.apiVersion?.trim() || DEFAULT_SHOPIFY_API_VERSION
  const result = await shopifyGraphqlRequest({
    shop: creds.shop,
    accessToken: creds.accessToken,
    apiVersion: version,
    operation: 'InventoryItemUpdateSku',
    query: `
      mutation InventoryItemUpdateSku($id: ID!, $input: InventoryItemInput!) {
        inventoryItemUpdate(id: $id, input: $input) {
          inventoryItem { id sku }
          userErrors { field message }
        }
      }
    `,
    variables: { id: inventoryItemGid(args.inventoryItemId), input: { sku: args.sku } },
    logger,
  })
  const errors =
    (result.data as { inventoryItemUpdate?: { userErrors?: Array<{ message?: string }> } })
      ?.inventoryItemUpdate?.userErrors ?? []
  if (errors.length) throw new Error(errors.map((e) => e.message ?? '').filter(Boolean).join('; ') || 'inventoryItemUpdate')
}

export async function shopifyFetchAvailableByLocation(args: {
  connection: AppConnection
  crypto: CredentialsCryptoService
  inventoryItemId: string
  apiVersion?: string
}): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const creds = args.crypto.decryptJson<ShopifyCredentials>(args.connection.credentialsEnc)
  if (!creds.accessToken || !creds.shop) return out
  const version = args.apiVersion?.trim() || DEFAULT_SHOPIFY_API_VERSION
  try {
    const result = await shopifyGraphqlRequest({
      shop: creds.shop,
      accessToken: creds.accessToken,
      apiVersion: version,
      operation: 'InventoryItemLevelsByLoc',
      query: `
        query InventoryItemLevelsByLoc($id: ID!) {
          inventoryItem(id: $id) {
            tracked
            inventoryLevels(first: 20) {
              edges {
                node {
                  location { id legacyResourceId }
                  quantities(names: ["available"]) { name quantity }
                }
              }
            }
          }
        }
      `,
      variables: { id: inventoryItemGid(args.inventoryItemId) },
      logger,
    })
    const item = (result.data as {
      inventoryItem?: {
        tracked?: boolean
        inventoryLevels?: {
          edges?: Array<{
            node?: {
              location?: { id?: string; legacyResourceId?: string }
              quantities?: Array<{ name?: string; quantity?: number }>
            }
          }>
        }
      }
    })?.inventoryItem
    if (!item || item.tracked === false) return out
    for (const edge of item.inventoryLevels?.edges ?? []) {
      const locId = edge.node?.location?.id
      const legacy = edge.node?.location?.legacyResourceId
      const key = normalizeExternalId(locId) || normalizeExternalId(legacy) || ''
      if (!key) continue
      const q = (edge.node?.quantities ?? []).find((x) => x.name === 'available')
      if (q?.quantity != null && Number.isFinite(Number(q.quantity))) {
        out.set(key, Number(q.quantity))
      }
    }
  } catch (err) {
    logger.warn(
      `shopifyFetchAvailableByLocation ${args.inventoryItemId}: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  return out
}

export async function shopifyFetchAvailableSum(args: {
  connection: AppConnection
  crypto: CredentialsCryptoService
  inventoryItemId: string
  locationFilterId?: string | null
  apiVersion?: string
}): Promise<number | null> {
  const creds = args.crypto.decryptJson<ShopifyCredentials>(args.connection.credentialsEnc)
  if (!creds.accessToken || !creds.shop) return null
  const version = args.apiVersion?.trim() || DEFAULT_SHOPIFY_API_VERSION
  try {
    const result = await shopifyGraphqlRequest({
      shop: creds.shop,
      accessToken: creds.accessToken,
      apiVersion: version,
      operation: 'InventoryItemLevels',
      query: `
        query InventoryItemLevels($id: ID!) {
          inventoryItem(id: $id) {
            tracked
            inventoryLevels(first: 20) {
              edges {
                node {
                  location { legacyResourceId }
                  quantities(names: ["available"]) { name quantity }
                }
              }
            }
          }
        }
      `,
      variables: { id: inventoryItemGid(args.inventoryItemId) },
      logger,
    })
    const item = (result.data as {
      inventoryItem?: {
        tracked?: boolean
        inventoryLevels?: {
          edges?: Array<{
            node?: {
              location?: { legacyResourceId?: string }
              quantities?: Array<{ name?: string; quantity?: number }>
            }
          }>
        }
      }
    })?.inventoryItem
    if (!item || item.tracked === false) return null
    let sum = 0
    let saw = false
    const filter = args.locationFilterId ? normalizeExternalId(args.locationFilterId) : null
    for (const edge of item.inventoryLevels?.edges ?? []) {
      const loc = normalizeExternalId(edge.node?.location?.legacyResourceId)
      if (filter && loc && loc !== filter) continue
      const q = (edge.node?.quantities ?? []).find((x) => x.name === 'available')
      if (q?.quantity != null && Number.isFinite(Number(q.quantity))) {
        sum += Number(q.quantity)
        saw = true
      }
    }
    return saw ? sum : null
  } catch (err) {
    logger.warn(
      `shopifyFetchAvailableSum ${args.inventoryItemId}: ${err instanceof Error ? err.message : String(err)}`,
    )
    return null
  }
}
