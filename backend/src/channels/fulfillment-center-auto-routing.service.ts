import { Injectable, Logger } from '@nestjs/common'

import { AppSettingsService } from '../app-settings/app-settings.service'
import { FulfillmentCenterDispatchService } from '../fulfillment-centers/fulfillment-center-dispatch.service'

/**
 * When FULFILLMENT_CENTER est actif et la confirmation COD est désactivée côté marchand
 * (`fulfillmentCenterConfirmationMode === 'FULFILLMENT_CENTER'`),
 * une nouvelle commande Shopify est envoyée au partenaire pour traitement/expédition.
 */
@Injectable()
export class FulfillmentCenterAutoRoutingService {
  private readonly logger = new Logger(FulfillmentCenterAutoRoutingService.name)

  constructor(
    private readonly appSettings: AppSettingsService,
    private readonly fulfillmentCenterDispatch: FulfillmentCenterDispatchService,
  ) {}

  /**
   * Appelée une seule fois à la première création d’un UniversalOrder Shopify (voir ChannelService.ingestOrder).
   * Ne bloque pas le flux ingest en cas d’erreur.
   */
  async safeEnqueueNewShopifyOrderForFulfillmentCenter(
    universalOrderId: string,
    sourceOrderId: string,
    tenantId: string,
    channelIntegrationId: string,
    shopDomain: string,
    sourceOrderNumber: string | null,
  ): Promise<void> {
    try {
      const settings = await this.appSettings.getFulfillmentSettings(
        tenantId,
        channelIntegrationId,
      )
      const modes = settings.fulfillmentActiveModes
      if (!modes.includes('FULFILLMENT_CENTER')) return
      const partnerId = settings.fulfillmentCenterPartner?.trim()
      if (!partnerId) return
      if (settings.fulfillmentCenterConfirmationMode !== 'FULFILLMENT_CENTER') return

      const shopifyOrderId = Number.parseInt(sourceOrderId, 10)
      if (!Number.isFinite(shopifyOrderId)) {
        this.logger.warn(
          `FC auto-dispatch skip: invalid sourceOrderId=${sourceOrderId}`,
        )
        return
      }

      await this.fulfillmentCenterDispatch.tryAutoDispatchNewShopifyOrder({
        universalOrderId,
        tenantId,
        channelIntegrationId,
        partnerId,
        fulfillmentCenterConfirmationMode: settings.fulfillmentCenterConfirmationMode,
        shopDomain,
        sourceOrderId,
        sourceOrderNumber,
      })
    } catch (e) {
      this.logger.warn(
        `FC enqueue skip (Shopify universalOrderId=${universalOrderId}): ${e instanceof Error ? e.message : String(e)}`,
      )
    }
  }
}
