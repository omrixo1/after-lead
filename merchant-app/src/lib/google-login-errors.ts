import type { MessageKey } from '@/lib/i18n'

/** Vue structurée pour ?error= renvoyé par /auth/google/callback. */
export type GoogleLoginErrorView = {
  messageKey: MessageKey
  /** Lien externe (ex. admin After Lead), dont le libellé apparaît dans le message. */
  href?: string
  hrefLabel?: string
}

const ADMIN_LINK = { href: 'https://admin.afterlead.io', hrefLabel: 'admin.afterlead.io' }

const GOOGLE_LOGIN_ERRORS: Record<string, GoogleLoginErrorView> = {
  google_cancelled: { messageKey: 'auth.googleError.cancelled' },
  google_token: { messageKey: 'auth.googleError.token' },
  google_state: { messageKey: 'auth.googleError.state' },
  google_no_account: { messageKey: 'auth.googleError.noAccount' },
  no_account: { messageKey: 'auth.error.noAccount' },
  signup_disabled: { messageKey: 'auth.error.noAccount' },
  google_platform: { messageKey: 'auth.googleError.platform', ...ADMIN_LINK },
  google_platform_user: { messageKey: 'auth.googleError.platform', ...ADMIN_LINK },
  google_disabled: { messageKey: 'auth.googleError.disabled' },
  google_no_tenant: { messageKey: 'auth.googleError.noTenant' },
  google_signup_expired: { messageKey: 'auth.googleError.signupExpired' },
  google_failed: { messageKey: 'auth.googleError.failed' },
}

export function googleLoginErrorView(
  code: string | null | undefined,
): GoogleLoginErrorView | null {
  if (!code) return null
  return GOOGLE_LOGIN_ERRORS[code] ?? (code.startsWith('google_') ? GOOGLE_LOGIN_ERRORS.google_failed! : null)
}
