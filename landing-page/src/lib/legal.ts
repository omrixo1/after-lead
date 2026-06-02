import { SITE_ROUTES } from '@/lib/site-routes'

/** Liens internes landing (pages légales + doc API). */
export const LEGAL_LINKS = {
  privacy: SITE_ROUTES.privacy,
  privacySection10: `${SITE_ROUTES.privacy}#section-10`,
  terms: SITE_ROUTES.terms,
  dataDeletion: SITE_ROUTES.dataDeletion,
  apiDocumentation: SITE_ROUTES.apiDocumentation,
} as const

export const LEGAL = {
  appName: 'After Lead',
  companyName: 'Flow creative',
  companyAddress: "L'Aouina, Cité Aziza, La Marsa, Tunis 2046",
  companyContactLine: 'Flow creative · contact@afterlead.io · afterlead.io',
  contactEmail: 'contact@afterlead.io',
  privacyEmail: 'privacy@afterlead.io',
  legalEmail: 'legal@afterlead.io',
  effectiveDate: '30 mai 2026',
  lastUpdated: '30 mai 2026',
  lastUpdatedIso: '2026-05-30',
  governingLaw: 'Tunisie',
  siteUrl: 'https://afterlead.io',
} as const
