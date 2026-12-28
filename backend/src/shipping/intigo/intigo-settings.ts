/**
 * Réglages Intigo stockés dans `CarrierAccount.settingsJson`
 * (jamais de secret — clé API + webhook secret dans credentials / webhookSecretEnc).
 *
 * Labels: always Intigo’s bordereau (never After Lead ALM). Partner V3.4 `format` follows
 * Réglages › Livraison (zebra / zebra_100x100 / a4 / zpl).
 * Polling: every 60 min for parcels in active statuses (webhooks remain primary).
 * Environment: production vs staging (partner-staging) — base URL is per account.
 */
export type IntigoEnvironment = 'production' | 'staging'

export type IntigoSettings = {
  /** Always `intigo` — kept for backwards-compatible JSON. */
  labelMode: 'intigo'
  /** Production (`api.intigo.net`) or staging (`dev-api.intigo.net`, partner-staging). */
  environment: IntigoEnvironment
  /** Taille de colis par défaut (1 = Small, 4 = Large, 5 = XL). */
  packageSize: number
  /** Autoriser les COD > 1000 TND à la création. */
  allowHighCod: boolean
  /** Entrepôt (id) → pickup_index Intigo (parcel create). Source of truth for Ramassage and print. */
  pickupByWarehouse: Record<string, number>
  /** Entrepôt (id) → Intigo pickup address id (API row id). Display / rematch only. */
  pickupIdByWarehouse: Record<string, number>
  /** Entrepôt (id) → Intigo pickup address label shown next to the warehouse. */
  pickupLabelByWarehouse: Record<string, string>
  /** Manual Intigo city_id when auto gouvernorat→city map fails. */
  pickupCityOverrideByWarehouse: Record<string, number>
  /**
   * Poll cadence in minutes for parcels in active statuses (default 60).
   */
  pollingMinutes: number
  /** Dernier polling réussi (ISO) — état interne du scheduler. */
  lastPolledAt?: string | null
  /** Domaine boutique envoyé dans `source.shop_url` si la commande n’a pas de connexion. */
  shopUrl?: string | null
  /** Last 4 chars of the API key (non-secret hint for the settings UI). */
  apiKeyLast4?: string | null
  /** Last successful regions sync (ISO). */
  regionsSyncedAt?: string | null
}

/** Default: poll active parcels every 60 minutes (webhook remains primary). */
export const INTIGO_DEFAULT_POLL_MINUTES = 60
/** Previous default (6 h) — treated as unset so existing accounts pick up 60 min. */
const INTIGO_LEGACY_POLL_MINUTES = 360

/** Production partner API. */
export const INTIGO_PRODUCTION_BASE = 'https://api.intigo.net'
/**
 * Staging / partner-staging API host (answers `/api/v3/*` with X-Api-Key).
 * Portal is partner-staging; the v3 API host that responds is `dev-api.intigo.net`.
 */
export const INTIGO_STAGING_BASE = 'https://dev-api.intigo.net'

export function intigoBaseUrl(environment: IntigoEnvironment): string {
  return environment === 'staging' ? INTIGO_STAGING_BASE : INTIGO_PRODUCTION_BASE
}

/** When set, every Intigo HTTP call uses this host and ignores per-account Production/Staging. */
export function intigoForcedApiBase(): string | null {
  const raw = process.env.INTIGO_API_BASE?.trim()
  if (!raw) return null
  return raw.replace(/\/$/, '') || null
}

export const INTIGO_DEFAULT_SETTINGS: IntigoSettings = {
  labelMode: 'intigo',
  environment: 'production',
  packageSize: 1,
  allowHighCod: false,
  pickupByWarehouse: {},
  pickupIdByWarehouse: {},
  pickupLabelByWarehouse: {},
  pickupCityOverrideByWarehouse: {},
  pollingMinutes: INTIGO_DEFAULT_POLL_MINUTES,
}

function parseNumberMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v)
    if (Number.isFinite(n)) out[k] = Math.trunc(n)
  }
  return out
}

function parseStringMap(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim()) out[k] = v.trim()
  }
  return out
}

/** Saved Intigo pickup_index for a warehouse, or null when Ramassage has not stored one. */
export function pickupIndexForWarehouse(
  settings: Pick<IntigoSettings, 'pickupByWarehouse'>,
  warehouseId: string | null | undefined,
): number | null {
  if (!warehouseId) return null
  const n = settings.pickupByWarehouse[warehouseId]
  return n != null && Number.isFinite(n) ? n : null
}

/** Keep credentials / balance flags that `parseIntigoSettings` does not round-trip. */
export function mergeIntigoSettingsJson(raw: unknown, parsed: IntigoSettings): Record<string, unknown> {
  const base = raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>) } : {}
  return { ...base, ...parsed }
}

export function parseIntigoSettings(raw: unknown): IntigoSettings {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const polling = Number(obj.pollingMinutes)
  const size = Number(obj.packageSize)
  let pollingMinutes = INTIGO_DEFAULT_POLL_MINUTES
  if (Number.isFinite(polling) && polling >= 60 && polling <= 24 * 60) {
    const stored = Math.trunc(polling)
    pollingMinutes = stored === INTIGO_LEGACY_POLL_MINUTES ? INTIGO_DEFAULT_POLL_MINUTES : stored
  }
  const envRaw = typeof obj.environment === 'string' ? obj.environment.trim().toLowerCase() : ''
  const environment: IntigoEnvironment = envRaw === 'staging' || envRaw === 'sandbox' ? 'staging' : 'production'
  return {
    labelMode: 'intigo',
    environment,
    packageSize: Number.isFinite(size) && size >= 1 && size <= 7 ? Math.trunc(size) : 1,
    allowHighCod: obj.allowHighCod === true,
    pickupByWarehouse: parseNumberMap(obj.pickupByWarehouse),
    pickupIdByWarehouse: parseNumberMap(obj.pickupIdByWarehouse),
    pickupLabelByWarehouse: parseStringMap(obj.pickupLabelByWarehouse),
    pickupCityOverrideByWarehouse: parseNumberMap(obj.pickupCityOverrideByWarehouse),
    pollingMinutes,
    lastPolledAt: typeof obj.lastPolledAt === 'string' ? obj.lastPolledAt : null,
    shopUrl: typeof obj.shopUrl === 'string' && obj.shopUrl.trim() ? obj.shopUrl.trim() : null,
    apiKeyLast4:
      typeof obj.apiKeyLast4 === 'string' && /^[a-zA-Z0-9]{2,8}$/.test(obj.apiKeyLast4.trim())
        ? obj.apiKeyLast4.trim()
        : null,
    regionsSyncedAt: typeof obj.regionsSyncedAt === 'string' ? obj.regionsSyncedAt : null,
  }
}
