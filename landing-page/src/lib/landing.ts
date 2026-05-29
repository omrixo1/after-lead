export const BRAND = {
  primary: '#fc5a31',
  primaryRgb: '252, 90, 49',
  bg: '#050505',
  bgMuted: '#0a0a0a',
  dark: '#050505',
  text: '#f5f5f5',
  textMuted: '#9ca3af',
} as const

const appOrigin =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ?? 'https://app.afterlead.io'

export const APP_LOGIN_URL = `${appOrigin}/login`

export function demoRequestUrl(subject: string) {
  return `mailto:contact@afterlead.io?subject=${encodeURIComponent(subject)}`
}

export const NAV_HREFS = {
  features: '#fonctionnalites',
  integrations: '#integrations',
  pricing: '#tarifs',
  about: '#apropos',
} as const
