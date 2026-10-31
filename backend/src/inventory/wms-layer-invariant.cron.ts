import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'

import { NotificationsService } from '../apps/core/notifications.service'
import { PrismaService } from '../prisma/prisma.service'
import { StockLayerService } from './stock-layer.service'

/** Vérifie nightly sum(layer.qtyRemaining) == onHand par emplacement. */
@Injectable()
export class WmsLayerInvariantCron {
  private readonly logger = new Logger(WmsLayerInvariantCron.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly layers: StockLayerService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async run() {
    if (process.env.WMS_LAYER_INVARIANT_CRON === '0') return
    const drifts = await this.layers.findDrifts(100)
    if (!drifts.length) {
      this.logger.log('WMS layer invariant OK (0 drift)')
      return
    }
    this.logger.error(`WMS_LAYER_DRIFT count=${drifts.length} sample=${JSON.stringify(drifts.slice(0, 5))}`)
    const byTenant = new Map<string, number>()
    for (const d of drifts) {
      byTenant.set(d.tenantId, (byTenant.get(d.tenantId) ?? 0) + 1)
    }
    for (const [tenantId, n] of byTenant) {
      try {
        await this.notifications.notifyTenantManagers(tenantId, {
          type: 'WMS_LAYER_DRIFT',
          title: 'Écart couches FIFO / stock',
          body: `${n} emplacement(s) où sum(couches) ≠ onHand. Vérifiez le journal WMS.`,
        })
      } catch (e) {
        this.logger.warn(`notify drift failed tenant=${tenantId}: ${String(e)}`)
      }
    }
  }
}
