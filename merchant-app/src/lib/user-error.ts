import { ApiError, NETWORK_ERROR_STATUS } from '@/lib/api'

export type UserFacingError = {
  message: string
  code?: string
  requestId?: string
  retryable: boolean
}

const SAFE_FALLBACK =
  'Une erreur est survenue. Réessayez dans un instant.'

/** Map any thrown value to a safe user-facing error (no paths/stacks). */
export function toUserFacingError(err: unknown): UserFacingError {
  const asApi =
    err instanceof ApiError
      ? err
      : err &&
          typeof err === 'object' &&
          (err as { name?: string }).name === 'ApiError'
        ? (err as ApiError)
        : null

  if (asApi) {
    let message = asApi.message || SAFE_FALLBACK
    if (/\/Users\/|node_modules|ENOENT|at\s+\S+\s+\(/.test(message)) {
      message = SAFE_FALLBACK
    }
    const body =
      asApi.body && typeof asApi.body === 'object'
        ? (asApi.body as Record<string, unknown>)
        : null
    const requestId =
      asApi.requestId ||
      (typeof body?.requestId === 'string' ? body.requestId : undefined)
    const code =
      asApi.code || (typeof body?.code === 'string' ? body.code : undefined)
    if (asApi.status === NETWORK_ERROR_STATUS) {
      return {
        message: 'Impossible de joindre le serveur — réessayez',
        code: 'NETWORK_ERROR',
        requestId,
        retryable: true,
      }
    }
    return {
      message,
      code,
      requestId,
      retryable: asApi.status >= 500 || asApi.status === 429 || asApi.status === 0,
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator &&
    'onLine' in navigator &&
    navigator.onLine === false
  ) {
    return {
      message: 'Connexion indisponible. Vérifiez votre réseau.',
      code: 'NETWORK_ERROR',
      retryable: true,
    }
  }

  if (err instanceof Error) {
    const message = /\/Users\/|node_modules|ENOENT/.test(err.message)
      ? SAFE_FALLBACK
      : err.message || SAFE_FALLBACK
    return { message, retryable: true }
  }

  return { message: SAFE_FALLBACK, retryable: true }
}

export function formatRequestRef(requestId?: string | null): string | null {
  if (!requestId?.trim()) return null
  return requestId.trim().slice(0, 12)
}
