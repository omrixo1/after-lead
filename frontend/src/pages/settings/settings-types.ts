/** Commerce platforms with store-connection UI (extend when adding providers). */
export type CommercePlatformId = 'shopify'

export type SettingsSection =
  | 'profile'
  | 'security'
  | 'developer'
  | 'company'
  | 'fulfillment'
  | 'hr_remuneration'
  | 'integrations'
  | 'appearance'

export const SETTINGS_SECTION_SLUG_BY_ID: Record<SettingsSection, string> = {
  profile: 'profil',
  security: 'securite',
  company: 'societe',
  integrations: 'boutique',
  fulfillment: 'fulfillment',
  hr_remuneration: 'hr-remuneration',
  appearance: 'apparence-langue',
  developer: 'developpeurs',
}

export const SETTINGS_SECTION_ID_BY_SLUG: Record<string, SettingsSection> = {
  ...Object.fromEntries(
    Object.entries(SETTINGS_SECTION_SLUG_BY_ID).map(([id, slug]) => [slug, id as SettingsSection]),
  ),
  /** Anciens slugs — fusionnés dans Profil / Sécurité. */
  notifications: 'profile',
  'mot-de-passe': 'security',
  sessions: 'security',
}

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

import { LANDING_LEGAL_URL, LANDING_ROUTES } from '@/lib/legal-constants'

export const API_DOCS_URL = `${LANDING_LEGAL_URL}${LANDING_ROUTES.apiDocumentation}`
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
  FULFILLMENT_CENTER: 'Fulfillment center',
  LIVRAISON_EXTERNE: 'Externe',
  LIVRAISON_INTERNE: 'Interne',
  ERP_FULL_SERVICE: 'Complet',
}

export type FulfillmentCenterOption = {
  id: string
  name: string
  logoSrc?: string
  /** Logo horizontal (wordmark) — occupe la largeur de la carte sans label dupliqué. */
  logoWide?: boolean
  comingSoon?: boolean
}

export const fulfillmentCenterOptions: FulfillmentCenterOption[] = [
  {
    id: 'fc_tunis',
    name: 'Shipper',
    logoSrc: '/logos/shipper.svg',
  },
  { id: '_other', name: 'Autre', comingSoon: true },
]

export function resolveFulfillmentCenterPartnerId(raw: string | null | undefined): string {
  const selectable = fulfillmentCenterOptions.filter((c) => !c.comingSoon)
  const id = raw?.trim()
  if (id && selectable.some((c) => c.id === id)) return id
  return selectable[0]?.id ?? 'fc_tunis'
}

export function fulfillmentCenterDisplayName(partnerId: string | null | undefined): string {
  const id = partnerId?.trim()
  if (!id) return 'Non sélectionné'
  return fulfillmentCenterOptions.find((c) => c.id === id)?.name ?? id
}

export const fcConfirmationHandlingOptions = [
  {
    id: 'INTERNAL_TEAM',
    name: 'Votre équipe — confirmation téléphonique',
    shortName: 'Votre équipe',
    description: 'Vos agents appellent les clients pour confirmer les commandes avant expédition.',
  },
  {
    id: 'FULFILLMENT_CENTER',
    name: 'Fulfillment center — confirmation téléphonique',
    shortName: 'Fulfillment center',
    description: 'Le centre partenaire appelle les clients pour confirmer les commandes.',
  },
] as const

export const GENERAL_SETTINGS_SECTIONS = [
  'profile',
  'security',
  'appearance',
  'company',
] as const satisfies readonly SettingsSection[]

export type GeneralSettingsSection = (typeof GENERAL_SETTINGS_SECTIONS)[number]
