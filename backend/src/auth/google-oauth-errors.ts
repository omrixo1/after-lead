import {
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common'

/** Codes query `?error=` renvoyés au front (jamais de détail technique). */
export type GoogleClientErrorCode =
  | 'google_cancelled'
  | 'google_token'
  | 'google_state'
  | 'google_no_account'
  | 'no_account'
  | 'signup_disabled'
  | 'google_platform'
  | 'google_platform_user'
  | 'google_disabled'
  | 'google_no_tenant'
  | 'google_signup_expired'
  | 'google_failed'

export type GoogleFailureMapped = {
  clientCode: GoogleClientErrorCode
  /** Raison détaillée — logs serveur uniquement. */
  logReason: string
}

function asRecord(err: unknown): Record<string, unknown> {
  if (err && typeof err === 'object') return err as Record<string, unknown>
  return {}
}

function errMessage(err: unknown): string {
  if (err instanceof HttpException) {
    const res = err.getResponse()
    if (typeof res === 'string' && res.trim()) return res.trim()
    if (res && typeof res === 'object') {
      const m = (res as { message?: unknown }).message
      if (typeof m === 'string' && m.trim()) return m.trim()
      if (Array.isArray(m) && m.length) return m.map(String).join(', ')
    }
    if (err.message?.trim()) return err.message.trim()
  }
  if (err instanceof Error && err.message?.trim()) return err.message.trim()
  if (typeof err === 'string' && err.trim()) return err.trim()
  try {
    const s = JSON.stringify(err)
    return s === '{}' || s === 'null' ? 'unknown_error' : s
  } catch {
    return String(err)
  }
}

/** Erreur renvoyée par Google dans ?error= sur le callback. */
export function mapGoogleQueryError(
  error: string,
  description?: string | null,
): GoogleFailureMapped {
  const desc = (description || '').trim()
  const logReason = desc
    ? `google_query_error=${error} description=${desc}`
    : `google_query_error=${error}`
  if (
    error === 'access_denied' ||
    error === 'user_cancelled' ||
    /cancel/i.test(error)
  ) {
    return { clientCode: 'google_cancelled', logReason }
  }
  return { clientCode: 'google_failed', logReason }
}

/**
 * Erreurs passport / token exchange (invalid_client, redirect_uri_mismatch,
 * invalid_grant, state cookie, etc.).
 */
export function mapPassportGoogleError(err: unknown): GoogleFailureMapped {
  const o = asRecord(err)
  const msg = errMessage(err)
  const oauthError = String(o.oauthError ?? o.code ?? o.name ?? '')
  const blob = `${oauthError} ${msg}`.toLowerCase()

  if (
    /unable to verify authorization request state|invalid.*state|state mismatch|csrf/i.test(
      blob,
    )
  ) {
    return {
      clientCode: 'google_state',
      logReason: `passport_state: ${msg || oauthError || 'state/cookie mismatch'}`,
    }
  }

  if (
    /invalid_client|redirect_uri_mismatch|invalid_grant|unauthorized_client|invalid_request|access_denied/.test(
      blob,
    )
  ) {
    return {
      clientCode: 'google_token',
      logReason: `passport_token: oauthError=${oauthError || 'n/a'} message=${msg}`,
    }
  }

  if (/no email|email/i.test(msg) && /google/i.test(msg)) {
    return {
      clientCode: 'google_no_account',
      logReason: `passport_profile: ${msg}`,
    }
  }

  return {
    clientCode: 'google_failed',
    logReason: `passport_error: oauthError=${oauthError || 'n/a'} message=${msg}`,
  }
}

/** Erreurs métier après profil Google valide (lookup / membership / statut). */
export function mapLoginWithGoogleError(err: unknown): GoogleFailureMapped {
  const msg = errMessage(err)
  const status =
    err instanceof HttpException ? err.getStatus() : undefined

  if (
    /introuvable|not found|no account|aucun compte|NO_ACCOUNT/i.test(msg) ||
    (err instanceof HttpException &&
      typeof err.getResponse() === 'object' &&
      (err.getResponse() as { code?: string }).code === 'NO_ACCOUNT')
  ) {
    return {
      clientCode: 'no_account',
      logReason: `login_no_account: ${msg}`,
    }
  }

  if (/signup.*expir|jeton.*expir|token.*expir|inscription.*expir|déjà utilisé/i.test(msg)) {
    return {
      clientCode: 'google_signup_expired',
      logReason: `login_signup_token: ${msg}`,
    }
  }

  if (/désactivé|disabled/i.test(msg)) {
    return {
      clientCode: 'google_disabled',
      logReason: `login_disabled: ${msg}`,
    }
  }

  if (
    /after lead|admin\.afterlead|plateforme|platform/i.test(msg)
  ) {
    return {
      clientCode: 'google_platform_user',
      logReason: `login_platform_user: ${msg}`,
    }
  }

  if (
    err instanceof ForbiddenException ||
    status === 403 ||
    /organisation|membership|workspace|espace/i.test(msg)
  ) {
    return {
      clientCode: 'google_no_tenant',
      logReason: `login_membership: ${msg}`,
    }
  }

  if (err instanceof UnauthorizedException || status === 401) {
    return {
      clientCode: 'google_disabled',
      logReason: `login_disabled: ${msg}`,
    }
  }

  return {
    clientCode: 'google_failed',
    logReason: `login_error: ${msg}`,
  }
}
