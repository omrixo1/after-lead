import { apiFetch } from '@/lib/api'

export type WalletTenantRef = {
  id: string
  name: string
  slug: string
}

export type WalletOverviewResponse = {
  balanceTnd: number
  totalBalanceTnd: number
  currency: string
  tenants: WalletTenantRef[]
  recentTransactions: WalletTransaction[]
}

export type WalletTransactionDirection = 'CREDIT' | 'DEBIT'
export type WalletTransactionType =
  | 'TOP_UP'
  | 'ADJUSTMENT'
  | 'SUBSCRIPTION_CHARGE'
  | 'REFUND'
  | 'OTHER'

export type WalletTransaction = {
  id: string
  tenantId: string | null
  walletId: string
  type: WalletTransactionType
  typeLabel: string
  direction: WalletTransactionDirection
  amountTnd: number
  balanceAfterTnd: number
  note: string | null
  createdAt: string
  tenant: { id: string; name: string; slug: string } | null
  createdBy: { id: string; email: string; fullName: string | null } | null
}

export type CreateWalletTransactionInput = {
  tenantId?: string
  direction: WalletTransactionDirection
  type: WalletTransactionType
  amountTnd: number
  note?: string
}

export function getWalletOverview(token: string) {
  return apiFetch<WalletOverviewResponse>('/wallet/overview', { token })
}

export function listWalletTransactions(
  token: string,
  params?: { tenantId?: string; limit?: number },
) {
  const q = new URLSearchParams()
  if (params?.tenantId) q.set('tenantId', params.tenantId)
  if (params?.limit != null) q.set('limit', String(params.limit))
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<WalletTransaction[]>(`/wallet/transactions${suffix}`, { token })
}

export function createWalletTransaction(token: string, body: CreateWalletTransactionInput) {
  return apiFetch<WalletTransaction>('/wallet/transactions', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export const WALLET_TX_TYPE_OPTIONS: { value: WalletTransactionType; label: string }[] = [
  { value: 'TOP_UP', label: 'Recharge' },
  { value: 'ADJUSTMENT', label: 'Ajustement' },
  { value: 'SUBSCRIPTION_CHARGE', label: 'Abonnement' },
  { value: 'REFUND', label: 'Remboursement' },
  { value: 'OTHER', label: 'Autre' },
]
