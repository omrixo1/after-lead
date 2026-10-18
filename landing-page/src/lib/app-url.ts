const PROD_APP_ORIGIN = 'https://app.afterlead.io'
const DEV_APP_ORIGIN = 'http://localhost:3003'
const PROD_API_ORIGIN = 'https://api.afterlead.io'
const DEV_API_ORIGIN = 'http://localhost:5001'

function envAppOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (!raw) return null
  return raw.replace(/\/$/, '')
}

function envApiOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim()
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

/** Base URL de l’API Connect (webhooks, connect/v1). */
export function getApiOrigin(): string {
  const fromEnv = envApiOrigin()
  if (fromEnv) return fromEnv

  if (typeof window !== 'undefined') {
    const host = window.location.hostname
    if (host === 'localhost' || host === '127.0.0.1') {
      return DEV_API_ORIGIN
    }
  }

  if (process.env.NODE_ENV === 'development') {
    return DEV_API_ORIGIN
  }

  return PROD_API_ORIGIN
}

/** URL affichée dans la doc API publique (/api-docs) — toujours l’API de production. */
export function getApiDocsOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_API_DOCS_URL?.trim()
  if (raw) return raw.replace(/\/$/, '')
  return PROD_API_ORIGIN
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
