export const LEGAL = {
  appName: 'After Lead',
  companyName: 'Flow creative',
  companyAddress: "L'Aouina, Cité Aziza, La Marsa, Tunis 2046",
  companyContactLine: 'Flow creative · contact@afterlead.io · afterlead.io',
  contactEmail: 'contact@afterlead.io',
  privacyEmail: 'privacy@afterlead.io',
  legalEmail: 'legal@afterlead.io',
  effectiveDate: 'May 30, 2026',
  siteUrl: 'https://afterlead.io',
} as const

export const LANDING_LEGAL_URL = 'https://afterlead.io'

/** Chemins canoniques de la landing (SEO) — alignés sur landing-page/src/lib/site-routes.ts */
export const LANDING_ROUTES = {
  pricing: '/tarifs',
  apiDocumentation: '/documentation-api',
  privacy: '/confidentialite',
  terms: '/conditions-generales',
  dataDeletion: '/suppression-donnees',
} as const
