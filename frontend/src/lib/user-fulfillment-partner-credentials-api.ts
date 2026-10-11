import { apiFetch } from './api'

export type UserFulfillmentPartnerCredentialMeta = {
  partnerId: string
  configured: boolean
  apiKeyMasked: string | null
  apiBaseUrl: string | null
}

const SHIPPER_PARTNER_ID = 'fc_tunis'

export function userFulfillmentPartnerCredentialQueryKey(
  userId: string | undefined,
  partnerId: string = SHIPPER_PARTNER_ID,
) {
  return ['user-fulfillment-partner-credential', userId, partnerId] as const
}

export async function getMyFulfillmentPartnerCredential(
  token: string,
  partnerId: string = SHIPPER_PARTNER_ID,
): Promise<UserFulfillmentPartnerCredentialMeta> {
  return apiFetch<UserFulfillmentPartnerCredentialMeta>(
    `/users/me/fulfillment-partner-credentials/${encodeURIComponent(partnerId)}`,
    { token },
  )
}

export async function patchMyFulfillmentPartnerCredential(
  token: string,
  body: { apiKey: string; apiBaseUrl?: string },
  partnerId: string = SHIPPER_PARTNER_ID,
): Promise<UserFulfillmentPartnerCredentialMeta> {
  return apiFetch<UserFulfillmentPartnerCredentialMeta>(
    `/users/me/fulfillment-partner-credentials/${encodeURIComponent(partnerId)}`,
    { method: 'PATCH', token, body: JSON.stringify(body) },
  )
}

export async function clearMyFulfillmentPartnerCredential(
  token: string,
  partnerId: string = SHIPPER_PARTNER_ID,
): Promise<UserFulfillmentPartnerCredentialMeta> {
  return apiFetch<UserFulfillmentPartnerCredentialMeta>(
    `/users/me/fulfillment-partner-credentials/${encodeURIComponent(partnerId)}`,
    { method: 'DELETE', token },
  )
}
