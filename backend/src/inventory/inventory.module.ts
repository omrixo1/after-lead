import { Module, forwardRef } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
import { OrdersModule } from '../orders/orders.module'
import { CatalogCompareService } from './catalog-compare.service'
import { CatalogSyncOverviewService } from './catalog-sync-overview.service'
import { CatalogSyncService } from './catalog-sync.service'
import { CategoriesService } from './categories.service'
import { ChannelInventoryService } from './channel-inventory.service'
import { InventoryConsistencyService } from './inventory-consistency.service'
import { InventoryController } from './inventory.controller'
import { InternalReleaseController } from './internal-release.controller'
import { InternalReleaseService } from './internal-release.service'
import { InternalReleaseStorageService } from './internal-release-storage.service'
import { InventorySettingsService } from './inventory-settings.service'
import { ReservationModeService } from './reservation-mode.service'
import { ProductCatalogWriteService } from './product-catalog-write.service'
import { WmsDisableService } from './wms-disable.service'
import { WmsLocationsGuard } from './wms-locations.guard'
import { ProductsService } from './products.service'
import { ChannelUnitsService } from './channel-units.service'
import { QuantityOfferCandidatesService } from './quantity-offer-candidates.service'
import { QuantityOffersService } from './quantity-offers.service'
import { SkuConflictsService } from './sku-conflicts.service'
import { QcStockService } from './qc-stock.service'
import { ShopifyCatalogSyncService } from './shopify-catalog-sync.service'
import { StockRuleService } from './stock-rule.service'
import { StockService } from './stock.service'
import { StockPushService } from './stock-push.service'
import { StockCountService } from './stock-count.service'
import { StockSyncService } from './stock-sync.service'
import { WarehouseSelectionService } from './warehouse-selection.service'
import { WarehouseService } from './warehouse.service'
import { StockLayerService } from './stock-layer.service'
import { WmsLocationService } from './wms-location.service'
import { WmsPackService } from './wms-pack.service'
import { WmsPickService } from './wms-pick.service'
import { WmsWavePlanningService } from './wms-wave-planning.service'
import { PacksService } from './packs.service'
import { KitCandidatesService } from './kit-candidates.service'
import { KitSnapshotService } from './kit-snapshot.service'
import { WmsPutawayService } from './wms-putaway.service'
import { WmsStructureController } from './wms-structure.controller'
import { WmsStructureService } from './wms-structure.service'
import { WmsHandoutController } from './wms-handout.controller'
import { OffersController } from './offers.controller'
import { OffersService } from './offers.service'
import { WmsHandoutService } from './wms-handout.service'
import { WmsEtiquetageController } from './wms-etiquetage.controller'
import { WmsEtiquetageService } from './wms-etiquetage.service'
import { LabelVerificationService } from './label-verification.service'
import { WmsPhotoStorageService } from './wms-photo-storage.service'
import { WmsPrepackService } from './wms-prepack.service'
import { WmsTeamController } from './wms-team.controller'
import { WmsTeamService } from './wms-team.service'
import { WmsService } from './wms.service'
import { WmsLabelService } from './wms-label.service'
import { WarehouseAccessService } from './warehouse-access.service'
import { WarehouseStaffService } from './warehouse-staff.service'
import { WarehouseLayoutService } from './warehouse-layout.service'
import { StockEventsService } from './stock-events.service'
import { WmsLayerInvariantCron } from './wms-layer-invariant.cron'
import { ActivityModule } from '../activity/activity.module'
import { PdfModule } from '../shipping/pdf.module'

/** ConnectionsService via AppsModule ; NotificationsService est @Global. */
@Module({
  imports: [
    forwardRef(() => AppsModule),
    forwardRef(() => OrdersModule),
    ActivityModule,
    PdfModule,
  ],
  controllers: [
    InventoryController,
    InternalReleaseController,
    WmsStructureController,
    WmsTeamController,
    WmsHandoutController,
    OffersController,
    WmsEtiquetageController,
  ],
  providers: [
    WarehouseService,
    WarehouseSelectionService,
    WarehouseStaffService,
    WarehouseAccessService,
    WmsLocationService,
    WarehouseLayoutService,
    StockEventsService,
    StockLayerService,
    WmsService,
    WmsLabelService,
    WmsPutawayService,
    WmsStructureService,
    WmsPickService,
    WmsWavePlanningService,
    WmsDisableService,
    WmsLocationsGuard,
    PacksService,
    KitCandidatesService,
    KitSnapshotService,
    QuantityOffersService,
    OffersService,
    QuantityOfferCandidatesService,
    SkuConflictsService,
    ChannelUnitsService,
    WmsPackService,
    WmsTeamService,
    WmsPrepackService,
    WmsHandoutService,
    WmsEtiquetageService,
    LabelVerificationService,
    WmsPhotoStorageService,
    WmsLayerInvariantCron,
    CatalogSyncService,
    CatalogCompareService,
    InventorySettingsService,
    ReservationModeService,
    ChannelInventoryService,
    StockService,
    InternalReleaseService,
    InternalReleaseStorageService,
    StockRuleService,
    QcStockService,
    ProductsService,
    CategoriesService,
    ProductCatalogWriteService,
    StockSyncService,
    StockPushService,
    StockCountService,
    CatalogSyncOverviewService,
    ShopifyCatalogSyncService,
    InventoryConsistencyService,
  ],
  exports: [
    OffersService,
    CatalogSyncService,
    CatalogCompareService,
    InventorySettingsService,
    ReservationModeService,
    ChannelInventoryService,
    StockService,
    StockRuleService,
    QcStockService,
    WarehouseService,
    WarehouseSelectionService,
    WarehouseStaffService,
    WarehouseAccessService,
    WmsLocationService,
    WarehouseLayoutService,
    StockEventsService,
    StockLayerService,
    WmsService,
    WmsLabelService,
    WmsPutawayService,
    WmsStructureService,
    WmsPickService,
    WmsWavePlanningService,
    PacksService,
    KitCandidatesService,
    KitSnapshotService,
    QuantityOffersService,
    QuantityOfferCandidatesService,
    SkuConflictsService,
    WmsPackService,
    WmsPrepackService,
    WmsEtiquetageService,
    LabelVerificationService,
    ShopifyCatalogSyncService,
    ProductsService,
    InventoryConsistencyService,
  ],
})
export class InventoryModule {}
