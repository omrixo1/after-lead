import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'

import { NotificationsService } from '../apps/core/notifications.service'
import { scopeJobTenants } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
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
    await runScheduledJob('wms.layerInvariant', async () => {
      if (process.env.WMS_LAYER_INVARIANT_CRON === '0') return
      // Uniquement tenants avec WMS activé (no-op pour les autres).
      const allEnabled = await this.prisma.tenantInventorySettings.findMany({
        where: { wmsEnabled: true },
        select: { tenantId: true },
        take: 2000,
      })
      // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (skips are logged).
      const enabled = await scopeJobTenants(
        this.prisma,
        'wms.layerInvariant',
        allEnabled,
        (t) => t.tenantId,
      )
      if (!enabled.length) {
        this.logger.log('WMS layer invariant skipped (no wmsEnabled tenant)')
        return
      }
      const enabledSet = new Set(enabled.map((t) => t.tenantId))
      const drifts = (await this.layers.findDrifts(200)).filter((d) => enabledSet.has(d.tenantId))
      if (!drifts.length) {
        this.logger.log('WMS layer invariant OK (0 drift among wmsEnabled)')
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
    })
  }
}
