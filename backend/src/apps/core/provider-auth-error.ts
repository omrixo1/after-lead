/** Erreur d’auth fournisseur (401) — le worker marque la connexion en ERROR après répétitions. */
export class ProviderAuthError extends Error {
  readonly statusCode: number

  constructor(message: string, statusCode = 401) {
    super(message)
    this.name = 'ProviderAuthError'
    this.statusCode = statusCode
  }
}

export function isProviderAuthError(err: unknown): err is ProviderAuthError {
  return err instanceof ProviderAuthError || (err as { name?: string })?.name === 'ProviderAuthError'
}
