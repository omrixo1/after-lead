import type { StockRulePreset } from '../orders/stock-rules'

/** Tenant card « Vente sans stock ». Default NEVER (same as OFF). */
export const SELL_WITHOUT_STOCK_MODE = 'sellWithoutStockMode'
/** Per-product override map: productId → YES | NO. Missing = inherit. */
export const SELL_WITHOUT_STOCK_OVERRIDES = 'sellWithoutStockOverrides'
/** Shopify inventoryPolicy CONTINUE, keyed by ERP variant id. */
export const SHOPIFY_CONTINUE_BY_VARIANT = 'shopifyContinueByVariant'

export type SellWithoutStockMode = 'NEVER' | 'ALWAYS' | 'FOLLOW_SHOPIFY'
export type SellWithoutStockOverride = 'INHERIT' | 'YES' | 'NO'

const PRESET_KEYS = new Set(['reserveAt', 'deductAt', 'failedDeliveryRestock'])

function asRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return { ...(raw as Record<string, unknown>) }
}

export function readSellWithoutStockMode(stockRules: unknown): SellWithoutStockMode {
  const value = asRecord(stockRules)[SELL_WITHOUT_STOCK_MODE]
  if (value === 'ALWAYS' || value === 'FOLLOW_SHOPIFY' || value === 'NEVER') return value
  return 'NEVER'
}

export function writeSellWithoutStockMode(stockRules: unknown, mode: SellWithoutStockMode): Record<string, unknown> {
  const next = asRecord(stockRules)
  next[SELL_WITHOUT_STOCK_MODE] = mode
  return next
}

export function readSellWithoutStockOverrides(stockRules: unknown): Record<string, 'YES' | 'NO'> {
  const raw = asRecord(stockRules)[SELL_WITHOUT_STOCK_OVERRIDES]
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, 'YES' | 'NO'> = {}
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value === 'YES' || value === 'NO') out[id] = value
  }
  return out
}

export function readProductSellWithoutStockOverride(
  stockRules: unknown,
  productId: string,
  legacySellWithoutStock?: boolean,
): SellWithoutStockOverride {
  const stored = readSellWithoutStockOverrides(stockRules)[productId]
  if (stored) return stored
  if (legacySellWithoutStock) return 'YES'
  return 'INHERIT'
}

export function writeProductSellWithoutStockOverride(
  stockRules: unknown,
  productId: string,
  override: SellWithoutStockOverride,
): Record<string, unknown> {
  const next = asRecord(stockRules)
  const map = { ...readSellWithoutStockOverrides(stockRules) }
  if (override === 'INHERIT') delete map[productId]
  else map[productId] = override
  next[SELL_WITHOUT_STOCK_OVERRIDES] = map
  return next
}

export function readShopifyContinueByVariant(stockRules: unknown): Record<string, true> {
  const raw = asRecord(stockRules)[SHOPIFY_CONTINUE_BY_VARIANT]
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, true> = {}
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value === true) out[id] = true
  }
  return out
}

export function writeShopifyContinueForVariant(
  stockRules: unknown,
  variantId: string,
  continues: boolean,
): Record<string, unknown> {
  const next = asRecord(stockRules)
  const map = { ...readShopifyContinueByVariant(stockRules) }
  if (continues) map[variantId] = true
  else delete map[variantId]
  next[SHOPIFY_CONTINUE_BY_VARIANT] = map
  return next
}

/** Keep extra stockRules keys (settings, overrides) when the preset is rewritten. */
export function mergeStockRulesPreset(current: unknown, preset: StockRulePreset): Record<string, unknown> {
  const extras = asRecord(current)
  for (const key of PRESET_KEYS) delete extras[key]
  return { ...extras, ...preset }
}

export function resolveSellWithoutStock(args: {
  mode: SellWithoutStockMode
  override: SellWithoutStockOverride
  inventoryTracked?: boolean | null
  inventoryPolicyContinue?: boolean
}): boolean {
  if (args.override === 'YES') return true
  if (args.override === 'NO') return false
  if (args.mode === 'ALWAYS') return true
  if (args.mode === 'NEVER') return false
  return args.inventoryTracked === false || args.inventoryPolicyContinue === true
}
