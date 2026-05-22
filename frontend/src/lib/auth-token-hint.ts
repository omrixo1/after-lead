/** Identifiant court de session pour clés de cache (ne pas stocker le JWT complet). */
export function getAuthTokenHint(token: string): string {
  return token.slice(-16)
}
