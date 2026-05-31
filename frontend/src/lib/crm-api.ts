import { apiFetch } from '@/lib/api'

export type CrmCustomerStatus = 'ACTIVE' | 'BLACKLISTED'

export type CrmCustomerListItem = {
  id: string
  phone: string
  name: string | null
  email: string | null
  status: CrmCustomerStatus
  returnCount: number
  cancelCount: number
  tags: string[]
  notes: string | null
  firstOrderAt: string | null
  lastOrderAt: string | null
  totalOrders: number
  totalSpent: number
  isRisky: boolean
}

export type CrmCustomerDetail = CrmCustomerListItem & {
  orders: Array<{
    id: string
    sourceOrderId: string
    sourceOrderNumber: string | null
    status: string
    totalPrice: number
    currency: string
    firstSeenAt: string
    isCod: boolean
  }>
}

export type CrmCustomerStats = {
  total: number
  active: number
  blacklisted: number
  risky: number
  totalReturns: number
  totalCancellations: number
  clientsWithReturns: number
  activeLast30Days: number
  newThisMonth: number
  totalLinkedOrders: number
  totalRevenueTnd: number
  avgOrdersPerClient: number
  clientReturnRatePct: number
}

export type CrmCustomersListResponse = {
  data: CrmCustomerListItem[]
  total: number
  nextCursor: string | null
  hasMore: boolean
}

export type CrmListFilters = {
  search?: string
  status?: 'all' | CrmCustomerStatus
  risky?: boolean
  notRisky?: boolean
  blacklisted?: boolean
  cursor?: string
  limit?: number
}

export function getCrmCustomerStats(token: string) {
  return apiFetch<CrmCustomerStats>('/crm/customers/stats', { token })
}

export function listCrmCustomers(token: string, filters: CrmListFilters = {}) {
  const params = new URLSearchParams()
  if (filters.search?.trim()) params.set('search', filters.search.trim())
  if (filters.status && filters.status !== 'all') params.set('status', filters.status)
  if (filters.risky) params.set('risky', '1')
  if (filters.notRisky) params.set('notRisky', '1')
  if (filters.blacklisted) params.set('blacklisted', '1')
  if (filters.cursor?.trim()) params.set('cursor', filters.cursor.trim())
  if (filters.limit != null) params.set('limit', String(filters.limit))
  const qs = params.toString()
  return apiFetch<CrmCustomersListResponse>(`/crm/customers${qs ? `?${qs}` : ''}`, { token })
}

export function getCrmCustomer(token: string, id: string) {
  return apiFetch<CrmCustomerDetail>(`/crm/customers/${encodeURIComponent(id)}`, { token })
}

export function patchCrmCustomer(
  token: string,
  id: string,
  body: { name?: string | null; email?: string | null; notes?: string | null },
) {
  return apiFetch<CrmCustomerDetail>(`/crm/customers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

/** Blacklist par numéro (flux commandes / COD existant). */
export function setCustomerBlacklist(
  token: string,
  phone: string,
  blacklisted: boolean,
) {
  return apiFetch<{ ok: true }>('/crm/customers/blacklist', {
    method: 'PATCH',
    token,
    body: JSON.stringify({ phone, blacklisted }),
  })
}

export function patchCrmCustomerBlacklist(token: string, id: string, blacklisted: boolean) {
  return apiFetch<CrmCustomerDetail>(
    `/crm/customers/${encodeURIComponent(id)}/blacklist`,
    {
      method: 'PATCH',
      token,
      body: JSON.stringify({ blacklisted }),
    },
  )
}
