import { apiFetch } from '@/lib/api'

export type CodPurchaseReasonOption = { id: string; label: string }

export type CodMarkMenuItem = { id: string; value: string; label: string }

export type CodDisqualReasonItem = { id: string; slug: string; label: string }

export type CodAppSettings = {
  codMaxCallAttempts: number
  /** Lignes menu Marquer (code + libellé affiché). */
  codMarkMenuItems?: CodMarkMenuItem[]
  /** Lignes motifs annulation (slug + libellé). */
  codDisqualReasonItems?: CodDisqualReasonItem[]
  /** Slugs du menu « Marquer » (sous-ensemble de `CodConfirmationStatus`). */
  codEnabledMarkStatuses: string[]
  /** Motifs proposés pour le statut « Annulée » (slugs prédéfinis). */
  codDisqualificationReasonSlugs: string[]
  /** Motifs d’achat pour la modale « Confirmer la commande » (liste vide = champ masqué). */
  codPurchaseReasons: CodPurchaseReasonOption[]
  /** Sources proposées pour les commandes manuelles (page Orders). */
  codManualOrderSources?: string[]
  /** Frais de livraison par défaut (TND) pour le formulaire « créer commande manuelle ». */
  codManualOrderDefaultDeliveryFeeTnd?: number
  /** Frais de retour par défaut (TND), additionnés au total suggéré. */
  codManualOrderDefaultReturnFeeTnd?: number
}

function getTokenHint(token: string): string {
  return token.slice(-16)
}

const COD_APP_SETTINGS_CACHE_KEY = 'erp.cod.app-settings.v1'
const COD_APP_SETTINGS_CACHE_TTL_MS = 5 * 60 * 1000

type CodAppSettingsCacheEntry = {
  tokenHint: string
  fetchedAt: number
  value: CodAppSettings
}

let codAppSettingsMemoryCache: CodAppSettingsCacheEntry | null = null

function clearCodAppSettingsCache(token: string): void {
  const hint = getTokenHint(token)
  if (codAppSettingsMemoryCache && codAppSettingsMemoryCache.tokenHint === hint) {
    codAppSettingsMemoryCache = null
  }
  if (typeof window === 'undefined') return
  try {
    const raw = window.localStorage.getItem(COD_APP_SETTINGS_CACHE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as CodAppSettingsCacheEntry
    if (parsed?.tokenHint === hint) {
      window.localStorage.removeItem(COD_APP_SETTINGS_CACHE_KEY)
    }
  } catch {
    // no-op
  }
}

function readCodAppSettingsFromStorage(token: string, ttlMs: number): CodAppSettings | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(COD_APP_SETTINGS_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CodAppSettingsCacheEntry
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.fetchedAt !== 'number' ||
      !parsed.value
    ) {
      window.localStorage.removeItem(COD_APP_SETTINGS_CACHE_KEY)
      return null
    }
    if (parsed.tokenHint !== getTokenHint(token)) return null
    if (ttlMs > 0 && Date.now() - parsed.fetchedAt > ttlMs) return null
    codAppSettingsMemoryCache = parsed
    return parsed.value
  } catch {
    return null
  }
}

function writeCodAppSettingsCache(token: string, value: CodAppSettings): void {
  const entry: CodAppSettingsCacheEntry = {
    tokenHint: getTokenHint(token),
    fetchedAt: Date.now(),
    value,
  }
  codAppSettingsMemoryCache = entry
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(COD_APP_SETTINGS_CACHE_KEY, JSON.stringify(entry))
  } catch {
    // quota / private mode
  }
}

/** Indique si un GET COD peut être servi tout de suite depuis le cache (évite le spinner). */
export function codAppSettingsCacheIsFresh(
  token: string,
  ttlMs: number = COD_APP_SETTINGS_CACHE_TTL_MS,
): boolean {
  const hint = getTokenHint(token)
  if (
    codAppSettingsMemoryCache &&
    codAppSettingsMemoryCache.tokenHint === hint &&
    Date.now() - codAppSettingsMemoryCache.fetchedAt <= ttlMs
  ) {
    return true
  }
  return readCodAppSettingsFromStorage(token, ttlMs) !== null
}

export function getCodAppSettings(
  token: string,
  options?: { force?: boolean; cacheTtlMs?: number },
) {
  const ttlMs = options?.cacheTtlMs ?? COD_APP_SETTINGS_CACHE_TTL_MS
  if (options?.force) {
    clearCodAppSettingsCache(token)
  }
  if (!options?.force) {
    const hint = getTokenHint(token)
    if (
      codAppSettingsMemoryCache &&
      codAppSettingsMemoryCache.tokenHint === hint &&
      Date.now() - codAppSettingsMemoryCache.fetchedAt <= ttlMs
    ) {
      return Promise.resolve(codAppSettingsMemoryCache.value)
    }
    const fromLs = readCodAppSettingsFromStorage(token, ttlMs)
    if (fromLs) {
      return Promise.resolve(fromLs)
    }
  }
  return apiFetch<CodAppSettings>('/app-settings/cod', { token }).then((value) => {
    writeCodAppSettingsCache(token, value)
    return value
  })
}

export function patchCodAppSettings(
  token: string,
  body: Partial<{
    codMaxCallAttempts: number
    codMarkMenuItems: CodMarkMenuItem[]
    codDisqualReasonItems: CodDisqualReasonItem[]
    codEnabledMarkStatuses: string[]
    codDisqualificationReasonSlugs: string[]
    codPurchaseReasons: CodPurchaseReasonOption[]
    codManualOrderSources: string[]
    codManualOrderDefaultDeliveryFeeTnd?: number
    codManualOrderDefaultReturnFeeTnd?: number
  }>,
) {
  return apiFetch<CodAppSettings>('/app-settings/cod', {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  }).then((value) => {
    writeCodAppSettingsCache(token, value)
    return value
  })
}

export type ShopifyOAuthAppSettings = {
  shopifyClientId: string | null
  shopifyClientSecretSet: boolean
  /** Aperçu masqué du secret en base (début + fin), pour placeholder — jamais le secret complet. */
  shopifyClientSecretMasked: string | null
}

export function getShopifyOAuthAppSettings(token: string) {
  return apiFetch<ShopifyOAuthAppSettings>('/app-settings/shopify-oauth', { token })
}

export function patchShopifyOAuthAppSettings(
  token: string,
  body: Partial<{ shopifyClientId: string; shopifyClientSecret: string }>,
) {
  return apiFetch<ShopifyOAuthAppSettings>('/app-settings/shopify-oauth', {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export type FulfillmentMode =
  | 'FULFILLMENT_CENTER'
  | 'LIVRAISON_EXTERNE'
  | 'LIVRAISON_INTERNE'
  | 'ERP_FULL_SERVICE'

export type FulfillmentAppSettings = {
  fulfillmentActiveModes: FulfillmentMode[]
  fulfillmentCenterPartner: string | null
  fulfillmentCenterConfirmationMode: 'INTERNAL_TEAM' | 'FULFILLMENT_CENTER' | null
  deliveryCompanyPartner: string | null
  internalDeliveryCostTnd?: number | null
  internalReturnCostTnd?: number | null
  externalDeliveryCostTnd?: number | null
  externalReturnCostTnd?: number | null
  externalPackagingFeeTnd?: number | null
  deliveryPricingModel?: string
  deliveryFeeChargedTnd?: number | null
  fcHandlingFeeTnd?: number | null
  fcPackagingFeeTnd?: number | null
  fcConfirmationFeeTnd?: number | null
  fcDeliveryFeeTnd?: number | null
  fcReturnFeeTnd?: number | null
  fcStorageFeeTnd?: number | null
}
export type FulfillmentAppSettingsPerStore = FulfillmentAppSettings & {
  channelIntegrationId: string | null
  isDefault: boolean
}

export type DeveloperApiCredential = {
  id: string
  apiKey: string
  secretKey: string
  createdAt: number
}

const FULFILLMENT_SETTINGS_CACHE_KEY = 'erp.fulfillment.settings.v1'
const FULFILLMENT_SETTINGS_CACHE_TTL_MS = 2 * 60 * 1000

type FulfillmentSettingsCacheEntry = {
  tokenHint: string
  channelIntegrationId: string | null
  fetchedAt: number
  value: FulfillmentAppSettings
}

let fulfillmentSettingsMemoryCache: FulfillmentSettingsCacheEntry | null = null

function readFulfillmentSettingsFromStorage(
  token: string,
  channelIntegrationId: string | null,
  ttlMs: number,
): FulfillmentAppSettings | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(FULFILLMENT_SETTINGS_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as FulfillmentSettingsCacheEntry
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.fetchedAt !== 'number' ||
      !parsed.value
    ) {
      window.localStorage.removeItem(FULFILLMENT_SETTINGS_CACHE_KEY)
      return null
    }
    if (parsed.tokenHint !== getTokenHint(token)) return null
    if ((parsed.channelIntegrationId ?? null) !== channelIntegrationId) return null
    if (ttlMs > 0 && Date.now() - parsed.fetchedAt > ttlMs) return null
    fulfillmentSettingsMemoryCache = parsed
    return parsed.value
  } catch {
    return null
  }
}

function writeFulfillmentSettingsToCache(
  token: string,
  value: FulfillmentAppSettings,
  channelIntegrationId: string | null,
): void {
  const entry: FulfillmentSettingsCacheEntry = {
    tokenHint: getTokenHint(token),
    channelIntegrationId,
    fetchedAt: Date.now(),
    value,
  }
  fulfillmentSettingsMemoryCache = entry
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(FULFILLMENT_SETTINGS_CACHE_KEY, JSON.stringify(entry))
  } catch {
    // no-op: storage can be unavailable in private mode/quota limit
  }
}

function clearFulfillmentSettingsCache(token: string, channelIntegrationId: string | null): void {
  const tokenHint = getTokenHint(token)
  if (
    fulfillmentSettingsMemoryCache &&
    fulfillmentSettingsMemoryCache.tokenHint === tokenHint &&
    (fulfillmentSettingsMemoryCache.channelIntegrationId ?? null) === channelIntegrationId
  ) {
    fulfillmentSettingsMemoryCache = null
  }
  if (typeof window === 'undefined') return
  try {
    const raw = window.localStorage.getItem(FULFILLMENT_SETTINGS_CACHE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as FulfillmentSettingsCacheEntry
    if (
      parsed?.tokenHint === tokenHint &&
      (parsed.channelIntegrationId ?? null) === channelIntegrationId
    ) {
      window.localStorage.removeItem(FULFILLMENT_SETTINGS_CACHE_KEY)
    }
  } catch {
    // no-op
  }
}

export function getFulfillmentAppSettings(
  token: string,
  options?: {
    force?: boolean
    cacheTtlMs?: number
    channelIntegrationId?: string
    signal?: AbortSignal
  },
) {
  const signal = options?.signal
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'))
  }
  const channelIntegrationId = options?.channelIntegrationId?.trim() || null
  const ttlMs = options?.cacheTtlMs ?? FULFILLMENT_SETTINGS_CACHE_TTL_MS
  if (options?.force) {
    clearFulfillmentSettingsCache(token, channelIntegrationId)
  }
  if (!options?.force) {
    const hint = getTokenHint(token)
    if (
      fulfillmentSettingsMemoryCache &&
      fulfillmentSettingsMemoryCache.tokenHint === hint &&
      (fulfillmentSettingsMemoryCache.channelIntegrationId ?? null) === channelIntegrationId &&
      Date.now() - fulfillmentSettingsMemoryCache.fetchedAt <= ttlMs
    ) {
      if (signal?.aborted) {
        return Promise.reject(new DOMException('Aborted', 'AbortError'))
      }
      return Promise.resolve(fulfillmentSettingsMemoryCache.value)
    }
    const cached = readFulfillmentSettingsFromStorage(token, channelIntegrationId, ttlMs)
    if (cached) {
      if (signal?.aborted) {
        return Promise.reject(new DOMException('Aborted', 'AbortError'))
      }
      return Promise.resolve(cached)
    }
  }
  const q = new URLSearchParams()
  if (channelIntegrationId) {
    q.set('channelIntegrationId', channelIntegrationId)
  }
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return apiFetch<FulfillmentAppSettings>(`/app-settings/fulfillment${suffix}`, {
    token,
    signal,
  }).then((value) => {
    writeFulfillmentSettingsToCache(token, value, channelIntegrationId)
    return value
  })
}

export function patchFulfillmentAppSettings(
  token: string,
  body: Partial<{
    fulfillmentActiveModes: FulfillmentMode[]
    fulfillmentCenterPartner: string
    fulfillmentCenterConfirmationMode: 'INTERNAL_TEAM' | 'FULFILLMENT_CENTER'
    deliveryCompanyPartner: string
    internalDeliveryCostTnd: number
    internalReturnCostTnd: number
    externalDeliveryCostTnd: number
    externalReturnCostTnd: number
    externalPackagingFeeTnd: number
    deliveryPricingModel: 'INCLUDED' | 'SEPARATE'
    deliveryFeeChargedTnd: number
    fcHandlingFeeTnd: number
    fcPackagingFeeTnd: number
    fcConfirmationFeeTnd: number
    fcDeliveryFeeTnd: number
    fcReturnFeeTnd: number
    fcStorageFeeTnd: number
  }>,
  options?: { channelIntegrationId?: string },
) {
  const channelIntegrationId = options?.channelIntegrationId?.trim() || null
  const q = new URLSearchParams()
  if (channelIntegrationId) {
    q.set('channelIntegrationId', channelIntegrationId)
  }
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return apiFetch<FulfillmentAppSettings>(`/app-settings/fulfillment${suffix}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  }).then((value) => {
    writeFulfillmentSettingsToCache(token, value, channelIntegrationId)
    return value
  })
}

export function listFulfillmentAppSettingsAll(token: string) {
  return apiFetch<FulfillmentAppSettingsPerStore[]>('/app-settings/fulfillment/all', { token })
}

export type FulfillmentPartnerRateCard = {
  partnerId: string
  partnerKind: 'INTERNAL' | 'FULFILLMENT_CENTER' | 'DELIVERY_COMPANY' | string
  displayName: string
  internalDeliveryCostTnd: number | null
  internalReturnCostTnd: number | null
  externalDeliveryCostTnd: number | null
  externalReturnCostTnd: number | null
  externalPackagingFeeTnd: number | null
  deliveryPricingModel: string | null
  deliveryFeeChargedTnd: number | null
  fcHandlingFeeTnd: number | null
  fcPackagingFeeTnd: number | null
  fcConfirmationFeeTnd: number | null
  fcDeliveryFeeTnd: number | null
  fcReturnFeeTnd: number | null
  fcStorageFeeTnd: number | null
}

export function listFulfillmentPartnerRateCards(token: string) {
  return apiFetch<FulfillmentPartnerRateCard[]>('/app-settings/fulfillment/rate-cards', { token })
}

export type FulfillmentChangeImpact = {
  inProgressOrders: number
  pendingPackOrders: number
  fulfillmentCenterInProgress: number
  hasImpact: boolean
}

export function getFulfillmentChangeImpact(
  token: string,
  options?: { channelIntegrationId?: string; mode?: FulfillmentMode },
) {
  const q = new URLSearchParams()
  if (options?.channelIntegrationId?.trim()) {
    q.set('channelIntegrationId', options.channelIntegrationId.trim())
  }
  if (options?.mode) {
    q.set('mode', options.mode)
  }
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<FulfillmentChangeImpact>(`/app-settings/fulfillment/impact${suffix}`, { token })
}

export function getDeveloperApiCredentials(token: string) {
  return apiFetch<DeveloperApiCredential[]>('/app-settings/developer-api-credentials', { token })
}

export function createDeveloperApiCredential(token: string) {
  return apiFetch<DeveloperApiCredential[]>('/app-settings/developer-api-credentials', {
    method: 'POST',
    token,
  })
}

export function deleteDeveloperApiCredential(token: string, id: string) {
  return apiFetch<DeveloperApiCredential[]>(`/app-settings/developer-api-credentials/${id}`, {
    method: 'DELETE',
    token,
  })
}
