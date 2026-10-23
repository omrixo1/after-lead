import { apiFetch } from '@/lib/api'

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
}

export function millimesToLabel(m: number): string {
  return new Intl.NumberFormat('fr-TN', {
    style: 'currency',
    currency: 'TND',
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(m / 1000)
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

export async function fetchFinanceReconciliation(token: string) {
  return apiFetch('/finance/reconciliation', { token })
}

export async function fetchFinanceRemittances(token: string) {
  return apiFetch('/finance/remittances', { token })
}

export async function createFinanceRemittance(token: string, body: Record<string, unknown>) {
  return apiFetch('/finance/remittances', { token, method: 'POST', body: JSON.stringify(body) })
}

export async function fetchFinanceCategories(token: string) {
  return apiFetch('/finance/categories', { token })
}

export async function fetchFinanceExpenses(token: string, q?: { from?: string; to?: string }) {
  const params = new URLSearchParams()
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

export async function fetchFinanceSuppliers(token: string) {
  return apiFetch('/finance/suppliers', { token })
}

export async function createFinanceSupplier(token: string, body: Record<string, unknown>) {
  return apiFetch('/finance/suppliers', { token, method: 'POST', body: JSON.stringify(body) })
}

export async function createFinancePurchase(token: string, body: Record<string, unknown>) {
  return apiFetch('/finance/purchases', { token, method: 'POST', body: JSON.stringify(body) })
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
