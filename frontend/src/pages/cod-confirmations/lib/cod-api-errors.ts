import type { AuthUser } from '@/auth/types'
import { isCodRealInsufficientStockFailure, type CodInsufficientStockFailure } from '@/components/cod-confirm-order-dialog'

export function parseInsufficientStockPayload(body: unknown): CodInsufficientStockFailure[] | null {
  if (!body || typeof body !== 'object') return null
  const root = body as Record<string, unknown>
  const candidates: Record<string, unknown>[] = [root]
  if (typeof root.message === 'object' && root.message !== null && !Array.isArray(root.message)) {
    candidates.push(root.message as Record<string, unknown>)
  }
  let o: Record<string, unknown> | null = null
  for (const c of candidates) {
    if (c.error === 'INSUFFICIENT_STOCK' && Array.isArray(c.failures)) {
      o = c
      break
    }
  }
  if (!o) return null
  const failuresRaw = o.failures as unknown[]
  const out: CodInsufficientStockFailure[] = []
  for (const row of failuresRaw) {
    if (!row || typeof row !== 'object') continue
    const r = row as Record<string, unknown>
    if (typeof r.designation !== 'string') continue
    const requested = typeof r.requested === 'number' ? r.requested : Number(r.requested)
    const available = typeof r.available === 'number' ? r.available : Number(r.available)
    if (!Number.isFinite(requested) || !Number.isFinite(available)) continue
    const sku = typeof r.sku === 'string' && r.sku.trim() ? r.sku.trim() : undefined
    const reason =
      r.reason === 'INSUFFICIENT_STOCK' ? ('INSUFFICIENT_STOCK' as const) : undefined
    const availableInBestWarehouseRaw = r.availableInBestWarehouse
    const availableInBestWarehouse =
      typeof availableInBestWarehouseRaw === 'number'
        ? availableInBestWarehouseRaw
        : Number(availableInBestWarehouseRaw)
    const warehousesRaw = r.warehouses
    let warehouses: CodInsufficientStockFailure['warehouses']
    if (Array.isArray(warehousesRaw)) {
      warehouses = []
      for (const w of warehousesRaw) {
        if (!w || typeof w !== 'object') continue
        const wo = w as Record<string, unknown>
        const name = typeof wo.name === 'string' ? wo.name : ''
        const av = typeof wo.available === 'number' ? wo.available : Number(wo.available)
        if (!name.trim() || !Number.isFinite(av)) continue
        warehouses.push({ name: name.trim(), available: av })
      }
      if (warehouses.length === 0) warehouses = undefined
    }
    out.push({
      ...(sku ? { sku } : {}),
      designation: r.designation,
      requested,
      available,
      ...(reason ? { reason } : {}),
      ...(Number.isFinite(availableInBestWarehouse)
        ? { availableInBestWarehouse: availableInBestWarehouse as number }
        : {}),
      ...(warehouses?.length ? { warehouses } : {}),
    })
  }
  const real = out.filter((f) => isCodRealInsufficientStockFailure(f))
  if (real.length === 0) {
    return null
  }
  return real
}

export function parseCustomerBlacklistedPayload(body: unknown): {
  customerName: string | null
  customerPhone: string | null
} | null {
  if (!body || typeof body !== 'object') return null
  let o = body as Record<string, unknown>
  if (
    typeof o.message === 'object' &&
    o.message !== null &&
    !Array.isArray(o.message) &&
    o.error === undefined
  ) {
    o = o.message as Record<string, unknown>
  }
  if (o.error !== 'CUSTOMER_BLACKLISTED') return null
  return {
    customerName: typeof o.customerName === 'string' ? o.customerName : null,
    customerPhone: typeof o.customerPhone === 'string' ? o.customerPhone : null,
  }
}

export function userCanForceBlacklistConfirm(user: AuthUser | null): boolean {
  if (!user) return false
  if (user.isSuperAdmin) return true
  return user.roles.some((r) => /admin/i.test(r.slug))
}
