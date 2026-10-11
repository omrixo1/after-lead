/**
 * Chemins publics de la landing (SEO) — une seule source de vérité.
 * Anciennes URLs redirigées en 301 via next.config.ts.
 */
export const SITE_ROUTES = {
  home: '/',
  pricing: '/tarifs',
  apiDocumentation: '/documentation-api',
  privacy: '/confidentialite',
  terms: '/conditions-generales',
  dataDeletion: '/suppression-donnees',
  anchors: {
    features: 'fonctionnalites',
    integrations: 'integrations',
    about: 'a-propos',
    faq: 'faq',
    demo: 'demo',
  },
} as const

export type SiteRoutePath =
  | typeof SITE_ROUTES.home
  | typeof SITE_ROUTES.pricing
  | typeof SITE_ROUTES.apiDocumentation
  | typeof SITE_ROUTES.privacy
  | typeof SITE_ROUTES.terms
  | typeof SITE_ROUTES.dataDeletion

export function homeAnchor(anchor: keyof typeof SITE_ROUTES.anchors): string {
  return `${SITE_ROUTES.home}#${SITE_ROUTES.anchors[anchor]}`
}

/** Redirections permanentes ancien → canonique */
export const LEGACY_ROUTE_REDIRECTS: { source: string; destination: string }[] = [
  { source: '/pricing', destination: SITE_ROUTES.pricing },
  { source: '/api-docs', destination: SITE_ROUTES.apiDocumentation },
  { source: '/privacy', destination: SITE_ROUTES.privacy },
  { source: '/terms', destination: SITE_ROUTES.terms },
  { source: '/data-deletion', destination: SITE_ROUTES.dataDeletion },
]
