const PROD_APP_ORIGIN = 'https://app.afterlead.io'
const DEV_APP_ORIGIN = 'http://localhost:3003'

function envAppOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (!raw) return null
  return raw.replace(/\/$/, '')
}

/** Origine de l’app ERP (login, signup). */
export function getAppOrigin(): string {
  const fromEnv = envAppOrigin()
  if (fromEnv) return fromEnv

  if (typeof window !== 'undefined') {
    const host = window.location.hostname
    if (host === 'localhost' || host === '127.0.0.1') {
      return DEV_APP_ORIGIN
    }
  }

  if (process.env.NODE_ENV === 'development') {
    return DEV_APP_ORIGIN
  }

  return PROD_APP_ORIGIN
}

export function getAppLoginUrl(): string {
  return `${getAppOrigin()}/login`
}

/** Pré-calcul build / imports statiques (dev → localhost). */
export const APP_LOGIN_URL =
  envAppOrigin() != null
    ? `${envAppOrigin()}/login`
    : process.env.NODE_ENV === 'development'
      ? `${DEV_APP_ORIGIN}/login`
      : `${PROD_APP_ORIGIN}/login`

export const APP_ORIGIN_FOR_PRECONNECT =
  envAppOrigin() ?? (process.env.NODE_ENV === 'development' ? DEV_APP_ORIGIN : PROD_APP_ORIGIN)
