import { Module, forwardRef } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
import { FulfillmentModule } from '../fulfillment/fulfillment.module'
import { InventoryModule } from '../inventory/inventory.module'
import { OrdersModule } from '../orders/orders.module'
import { TenantModule } from '../tenant/tenant.module'
import { CourierService } from '../scan/courier.service'
import { ScanController } from '../scan/scan.controller'
import { ScanResolveService } from '../scan/scan-resolve.service'
import { ScanTokenService } from '../scan/scan-token.service'
import { InternalDeliveryAdapter } from './carrier/adapters/internal-delivery.adapter'
import { CarrierRegistry } from './carrier/carrier-registry'
import { CarrierAccountsService } from './carrier-accounts.service'
import { IntigoAdapter } from './intigo/intigo.adapter'
import { IntigoActionsService } from './intigo/intigo-actions.service'
import { IntigoController } from './intigo/intigo.controller'
import { IntigoPollCron } from './intigo/intigo.poll'
import { IntigoService } from './intigo/intigo.service'
import { HtmlPdfService } from './html-pdf.service'
import { LabelPdfService } from './label-pdf.service'
import { ManifestShippingService } from './manifest-shipping.service'
import { ShipmentLotsService } from './shipment-lots.service'
import { ShipmentService } from './shipment.service'
import { ShippingController } from './shipping.controller'
import { ShippingCostService } from './shipping-cost.service'
import { ShippingSettingsService } from './shipping-settings.service'
import { ShippingTariffService } from './shipping-tariff.service'

@Module({
  imports: [
    forwardRef(() => AppsModule),
    forwardRef(() => OrdersModule),
    forwardRef(() => InventoryModule),
    forwardRef(() => FulfillmentModule),
    TenantModule,
  ],
  controllers: [ShippingController, ScanController, IntigoController],
  providers: [
    LabelPdfService,
    HtmlPdfService,
    InternalDeliveryAdapter,
    ShippingTariffService,
    ShippingCostService,
    IntigoService,
    IntigoActionsService,
    IntigoAdapter,
    IntigoPollCron,
    CarrierRegistry,
    ShippingSettingsService,
    CarrierAccountsService,
    ShipmentService,
    ManifestShippingService,
    ShipmentLotsService,
    ScanTokenService,
    ScanResolveService,
    CourierService,
  ],
  exports: [
    ShipmentService,
    ManifestShippingService,
    ShipmentLotsService,
    CarrierRegistry,
    ShippingSettingsService,
    CarrierAccountsService,
    ShippingTariffService,
    ShippingCostService,
    IntigoService,
    IntigoActionsService,
    LabelPdfService,
    HtmlPdfService,
    ScanTokenService,
    ScanResolveService,
    CourierService,
  ],
})
export class ShippingModule {}
