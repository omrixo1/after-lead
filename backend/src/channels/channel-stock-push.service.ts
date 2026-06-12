import { Injectable, Logger } from '@nestjs/common'

export type ChannelStockPushResult = {
  pushed: boolean
  skippedReason?: string
}

/**
 * Push des quantités pool ERP vers un canal externe (Shopify, Woo, Presta…).
 *
 * **Non implémenté** — les ventes vitrine natives mettent à jour le pool sans répercuter
 * automatiquement l’affichage stock des canaux externes (risque de survente côté canal).
 * Ce service fournit le point d’extension pour un futur chantier write-back.
 */
@Injectable()
export class ChannelStockPushService {
  private readonly logger = new Logger(ChannelStockPushService.name)

  async pushStockToChannel(
    _channelIntegrationId: string,
    _inventoryItemId: string,
    _options?: { reason?: string },
  ): Promise<ChannelStockPushResult> {
    this.logger.debug(
      'pushStockToChannel: stub — sync bidirectionnelle canal non implémentée',
    )
    return {
      pushed: false,
      skippedReason: 'CHANNEL_STOCK_PUSH_NOT_IMPLEMENTED',
    }
  }
}
