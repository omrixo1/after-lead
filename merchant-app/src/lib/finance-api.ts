import { apiFetch } from '@/lib/api'
import { formatMoney } from '@/lib/money'

export type MoneyTnd = { amountMillimes: number; currency: 'TND' }

export type FinanceOverview = {
  currency: 'TND'
  period: { from: string; to: string }
  kpis: {
    revenueDelivered: MoneyTnd
    collected: MoneyTnd
    toCollect: MoneyTnd
    cogs: MoneyTnd
    shippingCosts: MoneyTnd
    expenses: MoneyTnd
    payroll: MoneyTnd
    net: MoneyTnd
    marginPct: number | null
  }
  monthly: Array<{ month: string; revenue: MoneyTnd; costs: MoneyTnd; net: MoneyTnd }>
  byBoutique: Array<{ boutiqueId: string } & MoneyTnd>
  byChannel: Array<{ channel: string } & MoneyTnd>
  marketingFree?: Array<{
    reason: string
    month: string
    count: number
    cogs: MoneyTnd
    delivery: MoneyTnd
  }>
  internalReleases?: Array<{
    beneficiary: string
    organisation: string
    campaign: string
    month: string
    count: number
    cogs: MoneyTnd
    delivery: MoneyTnd
  }>
}

export function millimesToLabel(m: number): string {
  return formatMoney(m / 1000)
}

export async function fetchFinanceOverview(
  token: string,
  q: { from?: string; to?: string; boutiqueId?: string },
): Promise<FinanceOverview> {
  const params = new URLSearchParams()
  if (q.from) params.set('from', q.from)
  if (q.to) params.set('to', q.to)
  if (q.boutiqueId) params.set('boutiqueId', q.boutiqueId)
  const qs = params.toString()
  return apiFetch(`/finance/overview${qs ? `?${qs}` : ''}`, { token })
}

const storeQs = (boutiqueId?: string | null) => (boutiqueId ? `?boutiqueId=${encodeURIComponent(boutiqueId)}` : '')

export async function fetchFinanceReconciliation(token: string, boutiqueId?: string | null) {
  return apiFetch(`/finance/reconciliation${storeQs(boutiqueId)}`, { token })
}

export async function fetchFinanceRemittances(token: string, boutiqueId?: string | null) {
  return apiFetch(`/finance/remittances${storeQs(boutiqueId)}`, { token })
}

export async function createFinanceRemittance(token: string, body: Record<string, unknown>) {
  return apiFetch('/finance/remittances', { token, method: 'POST', body: JSON.stringify(body) })
}

export async function fetchFinanceCategories(token: string) {
  return apiFetch('/finance/categories', { token })
}

export async function fetchFinanceExpenses(
  token: string,
  q?: { from?: string; to?: string; boutiqueId?: string | null },
) {
  const params = new URLSearchParams()
  if (q?.boutiqueId) params.set('boutiqueId', q.boutiqueId)
  if (q?.from) params.set('from', q.from)
  if (q?.to) params.set('to', q.to)
  const qs = params.toString()
  return apiFetch(`/finance/expenses${qs ? `?${qs}` : ''}`, { token })
}

export async function createFinanceExpense(token: string, body: Record<string, unknown>) {
  return apiFetch('/finance/expenses', { token, method: 'POST', body: JSON.stringify(body) })
}

export async function fetchFinanceEmployees(token: string) {
  return apiFetch('/finance/employees', { token })
}

export async function upsertFinanceEmployee(token: string, body: Record<string, unknown>) {
  return apiFetch('/finance/employees', { token, method: 'POST', body: JSON.stringify(body) })
}

export async function buildFinancePayroll(token: string, periodMonth: string) {
  return apiFetch('/finance/payroll/build', {
    token,
    method: 'POST',
    body: JSON.stringify({ periodMonth }),
  })
}

export async function markFinancePayrollPaid(token: string, id: string) {
  return apiFetch(`/finance/payroll/${id}/paid`, {
    token,
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export type FinanceSuppliersSummary = {
  activeCount: number
  archivedCount: number
  owedCount: number
  purchasedThisMonthMillimes: number
  totalOwedMillimes: number
  pendingReceiptCount: number
}

export type FinanceSupplierMfCheck = {
  conflict: boolean
  archived: boolean
  name?: string
}

export async function fetchFinanceSuppliersSummary(token: string) {
  return apiFetch<FinanceSuppliersSummary>('/finance/suppliers/summary', { token })
}

export async function checkFinanceSupplierMf(token: string, mf: string) {
  const qs = new URLSearchParams({ mf })
  return apiFetch<FinanceSupplierMfCheck>(`/finance/suppliers/mf-check?${qs}`, { token })
}

export async function fetchFinanceSuppliers(
  token: string,
  q?: {
    q?: string
    activite?: string
    governorate?: string
    owedOnly?: boolean
    status?: string
  },
) {
  const params = new URLSearchParams()
  if (q?.q) params.set('q', q.q)
  if (q?.activite) params.set('activite', q.activite)
  if (q?.governorate) params.set('governorate', q.governorate)
  if (q?.owedOnly) params.set('owedOnly', '1')
  if (q?.status) params.set('status', q.status)
  const qs = params.toString()
  return apiFetch(`/finance/suppliers${qs ? `?${qs}` : ''}`, { token })
}

export async function fetchFinanceSupplier(token: string, id: string) {
  return apiFetch(`/finance/suppliers/${id}`, { token })
}

export async function createFinanceSupplier(token: string, body: Record<string, unknown>) {
  return apiFetch('/finance/suppliers', { token, method: 'POST', body: JSON.stringify(body) })
}

export async function updateFinanceSupplier(
  token: string,
  id: string,
  body: Record<string, unknown>,
) {
  return apiFetch(`/finance/suppliers/${id}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export async function archiveFinanceSupplier(token: string, id: string) {
  return apiFetch(`/finance/suppliers/${id}`, { token, method: 'DELETE' })
}

export async function revealFinanceSupplierRib(token: string, id: string) {
  return apiFetch<{ rib: string | null }>(`/finance/suppliers/${id}/reveal-rib`, {
    token,
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function fetchSupplierTab(
  token: string,
  id: string,
  tab: 'purchases' | 'receipts' | 'payments' | 'products' | 'expenses' | 'documents' | 'history',
  page = 1,
  pageSize = 20,
) {
  return apiFetch(
    `/finance/suppliers/${id}/${tab}?page=${page}&pageSize=${pageSize}`,
    { token },
  )
}

export async function addFinanceSupplierDocument(
  token: string,
  id: string,
  body: { kind: string; attachmentId: string; note?: string },
) {
  return apiFetch(`/finance/suppliers/${id}/documents`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function uploadFinanceAttachment(
  token: string,
  body: { fileName: string; mimeType: string; contentBase64: string },
) {
  return apiFetch<{ id: string }>('/finance/attachments', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function createFinancePurchase(token: string, body: Record<string, unknown>) {
  return apiFetch('/finance/purchases', { token, method: 'POST', body: JSON.stringify(body) })
}

export async function fetchFinancePurchases(
  token: string,
  q?: { status?: string; supplierId?: string },
) {
  const params = new URLSearchParams()
  if (q?.status) params.set('status', q.status)
  if (q?.supplierId) params.set('supplierId', q.supplierId)
  const qs = params.toString()
  return apiFetch(`/finance/purchases${qs ? `?${qs}` : ''}`, { token })
}

export async function fetchFinancePurchase(token: string, id: string) {
  return apiFetch(`/finance/purchases/${id}`, { token })
}

export async function updateFinancePurchase(
  token: string,
  id: string,
  body: Record<string, unknown>,
) {
  return apiFetch(`/finance/purchases/${id}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export async function sendFinancePurchase(token: string, id: string) {
  return apiFetch(`/finance/purchases/${id}/send`, { token, method: 'POST', body: '{}' })
}

export async function receiveFinancePurchase(
  token: string,
  id: string,
  body?: Record<string, unknown>,
) {
  return apiFetch(`/finance/purchases/${id}/receive`, {
    token,
    method: 'POST',
    body: JSON.stringify(body ?? {}),
  })
}

export async function cancelFinancePurchase(token: string, id: string) {
  return apiFetch(`/finance/purchases/${id}/cancel`, { token, method: 'POST', body: '{}' })
}

export async function closeFinancePurchase(token: string, id: string) {
  return apiFetch(`/finance/purchases/${id}/close`, { token, method: 'POST', body: '{}' })
}

export async function fetchPurchaseSuggestions(token: string) {
  return apiFetch('/finance/purchases/suggestions', { token })
}

export async function fetchFinanceReceipts(token: string) {
  return apiFetch('/finance/receipts', { token })
}

export async function fetchFinancePayables(token: string) {
  return apiFetch<{
    suppliers: Array<Record<string, unknown>>
    aging: Record<string, { amountMillimes: number }>
    purchases: Array<Record<string, unknown>>
  }>('/finance/payables', { token })
}

export async function createFinanceSupplierPayment(token: string, body: Record<string, unknown>) {
  return apiFetch('/finance/supplier-payments', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function financePurchasePdfUrl(id: string) {
  return `/finance/purchases/${id}/pdf`
}

export async function fetchFinanceReports(token: string, q?: { from?: string; to?: string }) {
  const params = new URLSearchParams()
  if (q?.from) params.set('from', q.from)
  if (q?.to) params.set('to', q.to)
  const qs = params.toString()
  return apiFetch(`/finance/reports${qs ? `?${qs}` : ''}`, { token })
}

export async function fetchFinanceSettings(token: string) {
  return apiFetch<{ payrollVisibleToAdmins: boolean }>('/finance/settings', { token })
}

export async function patchFinanceSettings(
  token: string,
  body: { payrollVisibleToAdmins?: boolean },
) {
  return apiFetch('/finance/settings', { token, method: 'PATCH', body: JSON.stringify(body) })
}
