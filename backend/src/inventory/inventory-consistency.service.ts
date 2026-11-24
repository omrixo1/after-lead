import { Injectable, Logger } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'

import { scopeJobTenants } from '../common/jobs-scope'
import { PrismaService } from '../prisma/prisma.service'
import { StockService } from './stock.service'
import { WarehouseService } from './warehouse.service'

export type TenantConsistencyReport = {
  tenantId: string
  tenantName: string
  reservedMismatch: number
  onHandMismatch: number
  samples: Array<{
    variantId: string
    kind: 'reserved' | 'onHand'
    level: number
    expected: number
  }>
}

/**
 * Cohérence stock : reserved == Σ réservations ouvertes, onHand == Σ mouvements.
 * Le cron nightly (AppsModule) pousse les alertes Monitoring.
 */
@Injectable()
export class InventoryConsistencyService {
  private readonly logger = new Logger(InventoryConsistencyService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly warehouses: WarehouseService,
    private readonly stock: StockService,
  ) {}

  async checkAllTenants(opts?: { jobScope?: boolean }): Promise<TenantConsistencyReport[]> {
    const all = await this.prisma.tenant.findMany({
      select: { id: true, name: true },
      take: 500,
    })
    // Nightly cron only: dev machines restrict to JOBS_TENANT_ALLOWLIST (skips logged).
    const tenants = opts?.jobScope
      ? await scopeJobTenants(this.prisma, 'inventory.consistency', all, (t) => t.id)
      : all
    const out: TenantConsistencyReport[] = []
    for (const t of tenants) {
      out.push(await this.checkTenant(t.id, t.name))
    }
    return out
  }

  async checkTenant(tenantId: string, tenantName?: string): Promise<TenantConsistencyReport> {
    const name =
      tenantName ??
      (await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }))
        ?.name ??
      tenantId
    const wh = await this.warehouses.ensureDefaultWarehouse(tenantId)
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { warehouseId: wh.id, variant: { tenantId } },
      select: { variantId: true, onHand: true, reserved: true },
    })
    const open = await this.prisma.order.findMany({
      where: {
        tenantId,
        status: { in: [OrderStatus.CONFIRMED, OrderStatus.READY_TO_SHIP] },
      },
      select: { lines: true },
    })
    const demand = new Map<string, number>()
    for (const o of open) {
      for (const l of Array.isArray(o.lines) ? o.lines : []) {
        const line = l as {
          variantId?: string
          quantity?: number
          mappingStatus?: string
          lineType?: string
        }
        if (!line.variantId || line.mappingStatus === 'CUSTOM' || line.lineType === 'CUSTOM') {
          continue
        }
        if (line.mappingStatus === 'UNMAPPED') continue
        demand.set(line.variantId, (demand.get(line.variantId) ?? 0) + (Number(line.quantity) || 0))
      }
    }

    let reservedMismatch = 0
    let onHandMismatch = 0
    const samples: TenantConsistencyReport['samples'] = []

    for (const l of levels) {
      const expectReserved = demand.get(l.variantId) ?? 0
      if (l.reserved !== expectReserved) {
        reservedMismatch++
        if (samples.length < 10) {
          samples.push({
            variantId: l.variantId,
            kind: 'reserved',
            level: l.reserved,
            expected: expectReserved,
          })
        }
      }
      const expectOnHand = await this.stock.onHandFromMovements(l.variantId)
      if (l.onHand !== expectOnHand) {
        onHandMismatch++
        if (samples.length < 10) {
          samples.push({
            variantId: l.variantId,
            kind: 'onHand',
            level: l.onHand,
            expected: expectOnHand,
          })
        }
      }
    }

    return { tenantId, tenantName: name, reservedMismatch, onHandMismatch, samples }
  }
}
