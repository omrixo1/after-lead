export type MetaIntegrationStatus =
  | 'PENDING'
  | 'CONNECTED'
  | 'ERROR'
  | 'DISCONNECTED'
  | 'TOKEN_EXPIRED'

export type MetaIntegrationPublicDto = {
  status: MetaIntegrationStatus
  metaUserId: string | null
  metaUserName: string | null
  adAccountId: string | null
  adAccountName: string | null
  adAccountCurrency: string | null
  businessId: string | null
  businessName: string | null
  tokenExpiresAt: string | null
  lastSyncAt: string | null
  errorMessage: string | null
}

export type MetaAdAccountDto = {
  id: string
  name: string
  currency: string
  accountStatus: number
  businessId: string | null
  businessName: string | null
}
