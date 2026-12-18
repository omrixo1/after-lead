export const BRAND = {
  primary: '#fc5a31',
  primaryRgb: '252, 90, 49',
  bg: '#050505',
  bgMuted: '#0a0a0a',
  dark: '#050505',
  text: '#f5f5f5',
  textMuted: '#9ca3af',
} as const

export { APP_LOGIN_URL, APP_ORIGIN_FOR_PRECONNECT, getAppLoginUrl, getAppOrigin } from '@/lib/app-url'

export function demoRequestUrl(subject: string) {
  return `mailto:contact@afterlead.io?subject=${encodeURIComponent(subject)}`
}

/** Primary « Demander un accès » CTA — contact, not public signup. */
export function accessRequestUrl() {
  return demoRequestUrl('After Lead — Demande d’accès')
}

export function accessRequestWhatsAppUrl() {
  const text =
    'Bonjour After Lead, je souhaite demander un accès marchand à la plateforme.'
  return `https://wa.me/21600000000?text=${encodeURIComponent(text)}`
}

import { homeAnchor, SITE_ROUTES } from '@/lib/site-routes'

export { SITE_ROUTES }

export const NAV_HREFS = {
  features: homeAnchor('features'),
  integrations: homeAnchor('integrations'),
  pricing: SITE_ROUTES.pricing,
  apiDocs: SITE_ROUTES.apiDocumentation,
  about: homeAnchor('about'),
} as const
