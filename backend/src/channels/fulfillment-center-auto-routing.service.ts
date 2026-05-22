import { Injectable, Logger } from '@nestjs/common'

import { AppSettingsService } from '../app-settings/app-settings.service'

/**
 * When FULFILLMENT_CENTER est actif et la confirmation COD est désactivée côté marchand
 * (`fulfillmentCenterConfirmationMode === 'FULFILLMENT_CENTER'`),
 * une nouvelle commande Shopify doit être envoyée au partenaire pour traitement/expédition.
 *
 * Ce service matérialise le point d’entrée après ingestion channel ; les appels HTTP
 * spécifiques au partenaire (Shipper/DHL/etc.) peuvent être branchés à la même condition.
 */
@Injectable()
export class FulfillmentCenterAutoRoutingService {
  private readonly logger = new Logger(FulfillmentCenterAutoRoutingService.name)

  constructor(private readonly appSettings: AppSettingsService) {}

  /**
   * Appelée une seule fois à la première création d’un UniversalOrder Shopify (voir ChannelService.ingestOrder).
   * Ne bloque pas le flux ingest en cas d’erreur.
   */
  async safeEnqueueNewShopifyOrderForFulfillmentCenter(
    universalOrderId: string,
    sourceOrderId: string,
    tenantId: string,
    channelIntegrationId: string,
  ): Promise<void> {
    try {
      const settings = await this.appSettings.getFulfillmentSettings(
        tenantId,
        channelIntegrationId,
      )
      const modes = settings.fulfillmentActiveModes
      if (!modes.includes('FULFILLMENT_CENTER')) return
      if (!settings.fulfillmentCenterPartner?.trim()) return
      if (settings.fulfillmentCenterConfirmationMode !== 'FULFILLMENT_CENTER') return

      this.logger.log(
        `FC enqueue (Shopify universalOrderId=${universalOrderId}, sourceOrderId=${sourceOrderId}, partner=${settings.fulfillmentCenterPartner.trim()}) — partner dispatch HTTP not wired; hook is active.`,
      )

      // TODO: POST order payload to partner API when contract is fixed (partner id maps to outbound URL/signing).
    } catch (e) {
      this.logger.warn(
        `FC enqueue skip (Shopify universalOrderId=${universalOrderId}): ${e instanceof Error ? e.message : String(e)}`,
      )
    }
  }
}
