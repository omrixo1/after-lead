/**
 * @deprecated Prefer `@/apps/core/external-id`. Kept as thin re-export during migration.
 */
export {
  normalizeExternalId as normalizeShopifyGidOrId,
  externalIdsMatch as locationIdsMatch,
  warehouseLocationMatches,
} from '../apps/core/external-id'
