/**
 * Réglages Intigo stockés dans `CarrierAccount.settingsJson`
 * (jamais de secret — la clé API vit dans `credentialsEnc`).
 */
export type IntigoSettings = {
  /** Étiquette imprimée : celle d’Intigo (signée) ou celle d’After Lead. */
  labelMode: 'intigo' | 'afterlead'
  /** Taille de colis par défaut (1 = Small, 4 = Large, 5 = XL). */
  packageSize: number
  /** Autoriser les COD > 1000 TND à la création. */
  allowHighCod: boolean
  /** Entrepôt (id) → pickup_index Intigo. */
  pickupByWarehouse: Record<string, number>
  /** Cadence du polling des statuts (minutes). */
  pollingMinutes: number
  /** Dernier polling réussi (ISO) — état interne du scheduler. */
  lastPolledAt?: string | null
  /** Domaine boutique envoyé dans `source.shop_url` si la commande n’a pas de connexion. */
  shopUrl?: string | null
}

export const INTIGO_DEFAULT_SETTINGS: IntigoSettings = {
  labelMode: 'intigo',
  packageSize: 1,
  allowHighCod: false,
  pickupByWarehouse: {},
  pollingMinutes: 15,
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
  return {
    labelMode: obj.labelMode === 'afterlead' ? 'afterlead' : 'intigo',
    packageSize: Number.isFinite(size) && size >= 1 && size <= 7 ? Math.trunc(size) : 1,
    allowHighCod: obj.allowHighCod === true,
    pickupByWarehouse: pickup,
    pollingMinutes: Number.isFinite(polling) && polling >= 5 && polling <= 240 ? Math.trunc(polling) : 15,
    lastPolledAt: typeof obj.lastPolledAt === 'string' ? obj.lastPolledAt : null,
    shopUrl: typeof obj.shopUrl === 'string' && obj.shopUrl.trim() ? obj.shopUrl.trim() : null,
  }
}
