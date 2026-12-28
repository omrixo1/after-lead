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
import { ScanCodeResolver } from '../scan/scan-code-resolver.service'
import { InternalDeliveryAdapter } from './carrier/adapters/internal-delivery.adapter'
import { MockCarrierAdapter } from './carrier/adapters/mock-carrier.adapter'
import { CarrierRegistry } from './carrier/carrier-registry'
import { CarrierAccountsService } from './carrier-accounts.service'
import { CarrierAssignmentService } from './carrier-assignment.service'
import { IntigoAdapter } from './intigo/intigo.adapter'
import { IntigoActionsService } from './intigo/intigo-actions.service'
import { IntigoController } from './intigo/intigo.controller'
import { IntigoPollCron } from './intigo/intigo.poll'
import { IntigoService } from './intigo/intigo.service'
import { IntigoCreateQueueService } from './intigo-create-queue.service'
import { IntigoWebhookController } from './intigo/intigo-webhook.controller'
import { IntigoWebhookService } from './intigo/intigo-webhook.service'
import { ShipperAdapter } from './shipper/shipper.adapter'
import { ActivityModule } from '../activity/activity.module'
import { PdfModule } from './pdf.module'
import { ManifestShippingService } from './manifest-shipping.service'
import { OrderCarrierService } from './order-carrier.service'
import { ExpeditionJobsService } from './expedition-jobs.service'
import { LotHandoverService } from './lot-handover.service'
import { ShipmentLotsService } from './shipment-lots.service'
import { ShipmentService } from './shipment.service'
import { ScanDispatchController } from './scan-dispatch.controller'
import { ScanDispatchService } from './scan-dispatch.service'
import { ShippingController } from './shipping.controller'
import { ShippingCostService } from './shipping-cost.service'
import { ShippingSettingsService } from './shipping-settings.service'
import { ShippingTariffService } from './shipping-tariff.service'
import { ShipmentPrepareQueueService } from './shipment-prepare-queue.service'
import { OrderCarrierBackfillService } from './order-carrier-backfill.service'
import { ScheduledDeliveryService } from './scheduled-delivery.service'
import { WarehouseReleaseService } from './warehouse-release.service'

@Module({
  imports: [
    forwardRef(() => AppsModule),
    forwardRef(() => OrdersModule),
    forwardRef(() => InventoryModule),
    forwardRef(() => FulfillmentModule),
    TenantModule,
    PdfModule,
    ActivityModule,
  ],
  controllers: [
    ShippingController,
    ScanDispatchController,
    ScanController,
    IntigoController,
    IntigoWebhookController,
  ],
  providers: [
    InternalDeliveryAdapter,
    MockCarrierAdapter,
    ShippingTariffService,
    ShippingCostService,
    IntigoService,
    IntigoCreateQueueService,
    IntigoActionsService,
    IntigoWebhookService,
    IntigoAdapter,
    IntigoPollCron,
    ShipperAdapter,
    CarrierRegistry,
    ShippingSettingsService,
    CarrierAssignmentService,
    CarrierAccountsService,
    OrderCarrierService,
    ShipmentService,
    ShipmentPrepareQueueService,
    ScanDispatchService,
    WarehouseReleaseService,
    ScheduledDeliveryService,
    OrderCarrierBackfillService,
    ManifestShippingService,
    ShipmentLotsService,
    LotHandoverService,
    ExpeditionJobsService,
    ScanTokenService,
    ScanCodeResolver,
    ScanResolveService,
    CourierService,
  ],
  exports: [
    ShipmentService,
    ShipmentPrepareQueueService,
    WarehouseReleaseService,
    ScheduledDeliveryService,
    ManifestShippingService,
    ShipmentLotsService,
    LotHandoverService,
    CarrierRegistry,
    ShippingSettingsService,
    CarrierAccountsService,
    OrderCarrierService,
    CarrierAssignmentService,
    ShippingTariffService,
    ShippingCostService,
    IntigoService,
    IntigoCreateQueueService,
    IntigoActionsService,
    IntigoWebhookService,
    ShipperAdapter,
    PdfModule,
    ScanTokenService,
    ScanCodeResolver,
    ScanResolveService,
    CourierService,
  ],
})
export class ShippingModule {}
