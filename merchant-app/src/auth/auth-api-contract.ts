// i18n-ignore-file — substrings of auth API error messages matched in code, never rendered.

/** Bot-check rejection (`UnauthorizedException` from auth / mobile controllers). */
export const TURNSTILE_FAILURE_MARKERS = ['vérification bot', 'vérification de sécurité'] as const

/** Turnstile verification service down (`ServiceUnavailableException`). */
export const TURNSTILE_UNAVAILABLE_MARKER = 'Service de vérification indisponible'
