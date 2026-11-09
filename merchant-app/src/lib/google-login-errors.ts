/** Vue structurée pour ?error= renvoyé par /auth/google/callback. */
export type GoogleLoginErrorView = {
  message: string
  /** Lien externe (ex. admin After Lead). */
  href?: string
  hrefLabel?: string
  /** CTA « Créer un compte avec Google ». */
  showSignupCta?: boolean
}

const GOOGLE_LOGIN_ERRORS: Record<string, GoogleLoginErrorView> = {
  google_cancelled: { message: 'Connexion Google annulée.' },
  google_token: {
    message:
      'Configuration Google OAuth invalide (client, redirect URI ou jeton). Contactez le support After Lead.',
  },
  google_state: {
    message:
      'La session de connexion a expiré ou le cookie de sécurité est invalide. Réessayez depuis le début (HTTPS / même domaine).',
  },
  google_no_account: {
    message: 'Aucun compte After Lead n’est associé à cet e-mail Google.',
    showSignupCta: true,
  },
  google_platform: {
    message:
      'Ce compte est un compte équipe After Lead — connectez-vous sur admin.afterlead.io',
    href: 'https://admin.afterlead.io',
    hrefLabel: 'admin.afterlead.io',
  },
  google_platform_user: {
    message:
      'Ce compte est un compte équipe After Lead — connectez-vous sur admin.afterlead.io',
    href: 'https://admin.afterlead.io',
    hrefLabel: 'admin.afterlead.io',
  },
  google_disabled: {
    message: 'Ce compte est désactivé. Contactez votre administrateur.',
  },
  google_no_tenant: {
    message:
      'Votre compte Google n’a pas encore accès à un espace de travail. Contactez votre administrateur.',
  },
  google_signup_expired: {
    message:
      'La session d’inscription Google a expiré. Recommencez avec « Sign up with Google ».',
    showSignupCta: true,
  },
  google_failed: {
    message: 'Connexion Google échouée. Veuillez réessayer.',
  },
}

export function googleLoginErrorView(
  code: string | null | undefined,
): GoogleLoginErrorView | null {
  if (!code || !code.startsWith('google_')) return null
  return GOOGLE_LOGIN_ERRORS[code] ?? GOOGLE_LOGIN_ERRORS.google_failed!
}

/** @deprecated Préférer googleLoginErrorView — conservé pour compat. */
export function googleLoginErrorMessage(code: string | null | undefined): string | null {
  return googleLoginErrorView(code)?.message ?? null
}
