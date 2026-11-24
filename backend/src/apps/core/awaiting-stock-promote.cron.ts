import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'

import { runScheduledJob } from '../../common/run-job'
import { StockService } from '../../inventory/stock.service'

/**
 * Filet de sécurité : promo FIFO Attente stock même si un événement
 * (réception / sync canal en tx / etc.) a omis d’appeler promote.
 * Toutes les 5 minutes.
 */
@Injectable()
export class AwaitingStockPromoteCron {
  private readonly logger = new Logger(AwaitingStockPromoteCron.name)

  constructor(private readonly stock: StockService) {}

  @Cron('*/5 * * * *')
  async tick() {
    await runScheduledJob('stock.promoteAwaiting', async () => {
      try {
        const res = await this.stock.promoteAwaitingStockFifoAllTenants({ jobScope: true })
        if (res.promoted > 0) {
          this.logger.log(
            `Promo FIFO attente stock : ${res.promoted} commande(s) sur ${res.tenants} tenant(s)`,
          )
        }
      } catch (err) {
        this.logger.warn(
          `Promo FIFO attente stock en échec : ${err instanceof Error ? err.message : err}`,
        )
      }
    })
  }
}
