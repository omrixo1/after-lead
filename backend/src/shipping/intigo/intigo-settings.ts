/**
 * Réglages Intigo stockés dans `CarrierAccount.settingsJson`
 * (jamais de secret — clé API + webhook secret dans credentials / webhookSecretEnc).
 *
 * Labels: always Intigo’s bordereau (never After Lead ALM). Format A4/Zebra is set in their portal.
 * Polling: safety net only (6 h default) when webhooks are silent.
 */
export type IntigoSettings = {
  /** Always `intigo` — kept for backwards-compatible JSON. */
  labelMode: 'intigo'
  /** Taille de colis par défaut (1 = Small, 4 = Large, 5 = XL). */
  packageSize: number
  /** Autoriser les COD > 1000 TND à la création. */
  allowHighCod: boolean
  /** Entrepôt (id) → pickup_index Intigo. */
  pickupByWarehouse: Record<string, number>
  /**
   * Safety-net poll cadence in minutes (default 360 = 6 h).
   * Only runs when the webhook has been silent and parcels have no recent event.
   */
  pollingMinutes: number
  /** Dernier polling réussi (ISO) — état interne du scheduler. */
  lastPolledAt?: string | null
  /** Domaine boutique envoyé dans `source.shop_url` si la commande n’a pas de connexion. */
  shopUrl?: string | null
}

/** Default: poll at most every 6 hours (webhook is primary). */
export const INTIGO_DEFAULT_POLL_MINUTES = 360

export const INTIGO_DEFAULT_SETTINGS: IntigoSettings = {
  labelMode: 'intigo',
  packageSize: 1,
  allowHighCod: false,
  pickupByWarehouse: {},
  pollingMinutes: INTIGO_DEFAULT_POLL_MINUTES,
}

export function parseIntigoSettings(raw: unknown): IntigoSettings {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const pickup: Record<string, number> = {}
  if (obj.pickupByWarehouse && typeof obj.pickupByWarehouse === 'object') {
    for (const [k, v] of Object.entries(obj.pickupByWarehouse as Record<string, unknown>)) {
      const n = Number(v)
      if (Number.isFinite(n)) pickup[k] = n
    }
  }
  const polling = Number(obj.pollingMinutes)
  const size = Number(obj.packageSize)
  // Migrate old 15-min defaults up to the 6 h safety net.
  let pollingMinutes = INTIGO_DEFAULT_POLL_MINUTES
  if (Number.isFinite(polling) && polling >= 60 && polling <= 24 * 60) {
    pollingMinutes = Math.trunc(polling)
  }
  return {
    labelMode: 'intigo',
    packageSize: Number.isFinite(size) && size >= 1 && size <= 7 ? Math.trunc(size) : 1,
    allowHighCod: obj.allowHighCod === true,
    pickupByWarehouse: pickup,
    pollingMinutes,
    lastPolledAt: typeof obj.lastPolledAt === 'string' ? obj.lastPolledAt : null,
    shopUrl: typeof obj.shopUrl === 'string' && obj.shopUrl.trim() ? obj.shopUrl.trim() : null,
  }
}
