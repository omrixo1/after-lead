import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'

import { obsText } from '../../common/api-text'
import { runScheduledJob } from '../../common/run-job'
import { InventoryConsistencyService } from '../../inventory/inventory-consistency.service'
import { AppsObservabilityService } from './apps-observability.service'

/** Nightly stock consistency check → persisted reports (Monitoring) + alerts. */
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
      await this.consistency.persist(reports)
      const bad = reports.filter((r) => r.mismatches > 0)
      if (!bad.length) {
        this.logger.log(`inventory consistency OK (${reports.length} tenants)`)
        return
      }
      for (const r of bad) {
        const kinds = Object.entries(r.byKind)
          .map(([k, n]) => `${k}=${n}`)
          .join(', ')
        const detail = `${r.tenantName}: ${r.mismatches} (${kinds})`
        this.logger.warn(detail)
        this.observability.reportRuntimeAlert({
          severity: 'P1',
          code: 'inventory_consistency_mismatch',
          ...obsText('title', 'apps.obs.stockLedgerMismatch'),
          detail,
          href: '/monitoring',
          meta: { tenantId: r.tenantId, mismatches: r.mismatches, byKind: r.byKind, samples: r.samples.slice(0, 5) },
        })
      }
    })
  }
}
