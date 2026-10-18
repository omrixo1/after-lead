import { Module, forwardRef } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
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
import { LabelPdfService } from './label-pdf.service'
import { ManifestShippingService } from './manifest-shipping.service'
import { ShipmentService } from './shipment.service'
import { ShippingController } from './shipping.controller'
import { ShippingSettingsService } from './shipping-settings.service'

@Module({
  imports: [
    forwardRef(() => AppsModule),
    forwardRef(() => OrdersModule),
    forwardRef(() => InventoryModule),
    TenantModule,
  ],
  controllers: [ShippingController, ScanController],
  providers: [
    LabelPdfService,
    InternalDeliveryAdapter,
    CarrierRegistry,
    ShippingSettingsService,
    CarrierAccountsService,
    ShipmentService,
    ManifestShippingService,
    ScanTokenService,
    ScanResolveService,
    CourierService,
  ],
  exports: [
    ShipmentService,
    ManifestShippingService,
    CarrierRegistry,
    ShippingSettingsService,
    CarrierAccountsService,
    LabelPdfService,
    ScanTokenService,
    ScanResolveService,
    CourierService,
  ],
})
export class ShippingModule {}
