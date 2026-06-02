export const MAX_DEVELOPER_API_CREDENTIALS = 5

export const CONNECT_API_SIGNATURE_MAX_SKEW_SEC = 300

export type DeveloperApiCredentialPublic = {
  id: string
  name: string | null
  apiKey: string
  secretKeyPreview: string
  createdAt: number
  lastUsedAt: number | null
}

export type DeveloperApiCredentialCreated = DeveloperApiCredentialPublic & {
  /** Secret de signature — affiche une seule fois a la creation. */
  secretKey: string
}

export type VerifiedDeveloperApiCredential = {
  id: string
  tenantId: string
  name: string
  apiKey: string
  signingSecret: string
}
