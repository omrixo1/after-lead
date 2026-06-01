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

export const NAV_HREFS = {
  features: '#fonctionnalites',
  integrations: '#integrations',
  pricing: '/pricing',
  about: '#apropos',
} as const
