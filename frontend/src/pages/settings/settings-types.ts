/** Commerce platforms with store-connection UI (extend when adding providers). */
export type CommercePlatformId = 'shopify'

export type SettingsSection =
  | 'profile'
  | 'security'
  | 'developer'
  | 'sessions'
  | 'notifications'
  | 'company'
  | 'fulfillment'
  | 'hr_remuneration'
  | 'integrations'
  | 'appearance'

export const SETTINGS_SECTION_SLUG_BY_ID: Record<SettingsSection, string> = {
  profile: 'profil',
  security: 'mot-de-passe',
  company: 'societe',
  integrations: 'boutique',
  fulfillment: 'fulfillment',
  hr_remuneration: 'hr-remuneration',
  sessions: 'sessions',
  notifications: 'notifications',
  appearance: 'apparence-langue',
  developer: 'developpeurs',
}

export const SETTINGS_SECTION_ID_BY_SLUG: Record<string, SettingsSection> = Object.fromEntries(
  Object.entries(SETTINGS_SECTION_SLUG_BY_ID).map(([id, slug]) => [slug, id as SettingsSection]),
)

export type SettingsPageProps = {
  singleSection?: SettingsSection
}

export type FulfillmentModeId =
  | 'FULFILLMENT_CENTER'
  | 'LIVRAISON_EXTERNE'
  | 'LIVRAISON_INTERNE'
  | 'ERP_FULL_SERVICE'

export const FULFILLMENT_SELECTION_LIMIT = 2

export const SETTINGS_PREFS_CACHE_NS = 'settings-prefs'
export const SETTINGS_SESSIONS_CACHE_NS = 'settings-sessions'
export const SETTINGS_INTERNAL_DELIVERY_TEAM_CACHE_NS = 'settings-internal-delivery-team'
export const SETTINGS_FULFILLMENT_CHANNEL_PREFILL_KEY = 'erp:settings-fulfillment-prefill-channel'

export const API_DOCS_URL = '/api/docs'
export const DEVELOPER_KEYS_LIMIT = 5

export function buildFulfillmentDeactivateBlockMessage(
  label: string,
  orders: number,
  pack: number,
): string {
  const packHint =
    pack > 0 ? ` Dont ${pack} flux pick-pack encore actif(s).` : ''
  return (
    `Impossible de désactiver « ${label} » : ${orders} commande(s) en cours utilisent encore ce mode.${packHint} ` +
    'Finalisez ou annulez ces commandes avant de désactiver la configuration.'
  )
}

export const fulfillmentModeDisplayLabels: Record<FulfillmentModeId, string> = {
  FULFILLMENT_CENTER: 'Fulfillment',
  LIVRAISON_EXTERNE: 'Externe',
  LIVRAISON_INTERNE: 'Interne',
  ERP_FULL_SERVICE: 'Complet',
}

export const fulfillmentCenterOptions = [
  { id: 'fc_tunis', name: 'Shipper' },
  { id: 'dhl_france', name: 'First Delivery' },
  { id: 'aramex_casa', name: 'Aramex' },
] as const

export const fcConfirmationHandlingOptions = [
  { id: 'INTERNAL_TEAM', name: 'Confirmation par equipe interne' },
  { id: 'FULFILLMENT_CENTER', name: 'Confirmation geree par le fulfillment center' },
] as const

export const GENERAL_SETTINGS_SECTIONS = [
  'profile',
  'security',
  'sessions',
  'notifications',
  'appearance',
  'company',
] as const satisfies readonly SettingsSection[]

export type GeneralSettingsSection = (typeof GENERAL_SETTINGS_SECTIONS)[number]
