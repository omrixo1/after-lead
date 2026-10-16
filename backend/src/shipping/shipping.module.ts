import { Module, forwardRef } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
import { OrdersModule } from '../orders/orders.module'
import { ScanTokenService } from '../scan/scan-token.service'
import { InternalDeliveryAdapter } from './carrier/adapters/internal-delivery.adapter'
import { CarrierRegistry } from './carrier/carrier-registry'
import { CarrierAccountsService } from './carrier-accounts.service'
import { LabelPdfService } from './label-pdf.service'
import { ManifestShippingService } from './manifest-shipping.service'
import { ShipmentService } from './shipment.service'
import { ShippingController } from './shipping.controller'
import { ShippingSettingsService } from './shipping-settings.service'

@Module({
  imports: [forwardRef(() => AppsModule), forwardRef(() => OrdersModule)],
  controllers: [ShippingController],
  providers: [
    LabelPdfService,
    InternalDeliveryAdapter,
    CarrierRegistry,
    ShippingSettingsService,
    CarrierAccountsService,
    ShipmentService,
    ManifestShippingService,
    ScanTokenService,
  ],
  exports: [
    ShipmentService,
    ManifestShippingService,
    CarrierRegistry,
    ShippingSettingsService,
    CarrierAccountsService,
    LabelPdfService,
  ],
})
export class ShippingModule {}
