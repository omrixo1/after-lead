/** Messages FR pour ?error= renvoyé par /auth/google/callback (codes stables). */
const GOOGLE_LOGIN_ERRORS: Record<string, string> = {
  google_cancelled: 'Connexion Google annulée.',
  google_token:
    'Configuration Google OAuth invalide (client, redirect URI ou jeton). Contactez le support After Lead.',
  google_state:
    'La session de connexion a expiré ou le cookie de sécurité est invalide. Réessayez depuis le début (HTTPS / même domaine).',
  google_no_account:
    'Aucun compte After Lead n’est associé à cet e-mail Google.',
  google_platform:
    'Ce compte appartient à l’équipe After Lead. Connectez-vous sur admin.afterlead.io.',
  google_disabled: 'Ce compte est désactivé. Contactez votre administrateur.',
  google_no_tenant:
    'Votre compte Google n’a pas encore accès à un espace de travail. Contactez votre administrateur.',
  google_signup_expired:
    'La session d’inscription Google a expiré. Recommencez avec « Sign up with Google ».',
  google_failed: 'Connexion Google échouée. Veuillez réessayer.',
}

export function googleLoginErrorMessage(code: string | null | undefined): string | null {
  if (!code || !code.startsWith('google_')) return null
  return GOOGLE_LOGIN_ERRORS[code] ?? GOOGLE_LOGIN_ERRORS.google_failed
}
