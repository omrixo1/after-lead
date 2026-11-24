import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'

import { obsText } from '../../common/api-text'
import { runScheduledJob } from '../../common/run-job'
import { InventoryConsistencyService } from '../../inventory/inventory-consistency.service'
import { AppsObservabilityService } from './apps-observability.service'

/** Nightly : reserved / onHand vs ledger → alertes Monitoring. */
@Injectable()
export class InventoryConsistencyCron {
  private readonly logger = new Logger(InventoryConsistencyCron.name)

  constructor(
    private readonly consistency: InventoryConsistencyService,
    private readonly observability: AppsObservabilityService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async nightly() {
    await runScheduledJob('inventory.consistency', async () => {
      const reports = await this.consistency.checkAllTenants({ jobScope: true })
      const bad = reports.filter((r) => r.reservedMismatch > 0 || r.onHandMismatch > 0)
      if (!bad.length) {
        this.logger.log(`inventory consistency OK (${reports.length} tenants)`)
        return
      }
      for (const r of bad) {
        const detail = `${r.tenantName}: reserved≠${r.reservedMismatch}, onHand≠${r.onHandMismatch}`
        this.logger.warn(detail)
        this.observability.reportRuntimeAlert({
          severity: 'P1',
          code: 'inventory_consistency_mismatch',
          ...obsText('title', 'apps.obs.stockLedgerMismatch'),
          detail,
          href: '/monitoring',
          meta: {
            tenantId: r.tenantId,
            reservedMismatch: r.reservedMismatch,
            onHandMismatch: r.onHandMismatch,
            samples: r.samples.slice(0, 5),
          },
        })
      }
    })
  }
}
