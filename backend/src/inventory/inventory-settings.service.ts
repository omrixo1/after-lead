import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  Optional,
  forwardRef,
} from '@nestjs/common'
import {
  AuditSource,
  MembershipRole,
  Prisma,
  ReservationMode,
  StockSourceMode,
  WarehouseReleaseMode,
  WarehouseSelectionMode,
} from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import type { ChangeEntry } from '../activity/activity-masking'
import { apiMessage } from '../common/api-text'
import { isWarehouseAutoReleaseEnabled } from '../common/feature-flags'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { parseStockRules, validateStockRules, type StockRulePreset } from '../orders/stock-rules'
import {
  readBlockOrdersWithoutStockBeforeConfirm,
  writeBlockOrdersWithoutStockBeforeConfirm,
} from './ingress-stock-block'
import {
  mergeStockRulesPreset,
  readSellWithoutStockMode,
  writeSellWithoutStockMode,
  type SellWithoutStockMode,
} from './sell-without-stock'
import { PrismaService } from '../prisma/prisma.service'
import { StockService } from './stock.service'
import { WarehouseService } from './warehouse.service'
import { bundleComponentHasFreeColumn } from './kit-component-free'
import { wmsDisablePreview } from './wms-disable-preview'

/** Settings whose changes are written to the activity log (who / when / before → after). */
const LOGGED_SETTING_KEYS = [
  'wmsEnabled',
  'wmsPackVerify',
  'wmsWavePicking',
  'wmsIssueRule',
  'allowConfirmUnmapped',
  'lowStockNotify',
  'defaultReorderPoint',
  'qcAlertHours',
  'warehouseSelectionMode',
  'warehouseReleaseMode',
  'warehouseReleaseTimes',
  'manualOrderStageId',
  'manualOrderShippingFee',
  'addShippingToFreeChannelOrders',
  'allowConfirmWithoutParcel',
  'blockOrdersWithoutStockBeforeConfirm',
  'sellWithoutStockMode',
  'channelInventoryLocationId',
  'stockRules',
] as const

export type InventorySettingsView = {
  stockSourceMode: StockSourceMode
  masterConnectionId: string | null
  masterConnection: { id: string; name: string; provider: string } | null
  channelInventoryLocationId: string | null
  allowConfirmUnmapped: boolean
  pushStockToChannel: boolean
  defaultReorderPoint: number
  lowStockNotify: boolean
  /** Seuil d’alerte QC (heures en contrôle qualité). */
  qcAlertHours: number
  stockRules: StockRulePreset
  stockRuleVersion: number
  /** Création de commande : étape initiale des manuelles (null = défaut du statut). */
  manualOrderStageId: string | null
  /** Création de commande : frais de livraison par défaut des manuelles. */
  manualOrderShippingFee: number
  /** Commandes canal en livraison gratuite : ajouter les frais par défaut à l’import (défaut OFF). */
  addShippingToFreeChannelOrders: boolean
  /** Mode colis prêts : « Confirmer » autorisé sans colis prêt (défaut OFF = strict). */
  allowConfirmWithoutParcel: boolean
  /** Bloquer les commandes sans stock avant confirmation (défaut OFF : elles entrent en En attente). */
  blockOrdersWithoutStockBeforeConfirm: boolean
  /** Vente sans stock : Jamais (défaut) / Toujours / Suivre Shopify. */
  sellWithoutStockMode: SellWithoutStockMode
  warehouseSelectionMode: WarehouseSelectionMode
  /** Expédition fractionnée — bientôt (toujours false). */
  allowSplitShipment: boolean
  /** WMS emplacements activés (After Lead only). */
  wmsEnabled: boolean
  wmsPackVerify: boolean
  wmsWavePicking: boolean
  wmsIssueRule: 'FIFO' | 'FEFO'
  wmsFefo: boolean
  /** SHELF = classic InventoryLevel reserve; PARCEL_ONLY = ready parcels only. */
  reservationMode: ReservationMode
  /** Async switch progress (null when idle / never switched this way). */
  reservationModeJob: {
    id: string
    to: 'SHELF' | 'PARCEL_ONLY'
    status: 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED'
    done: number
    total: number
    error: string | null
    startedAt: string
    finishedAt: string | null
  } | null
  /** Call-centre → warehouse handoff timing. */
  warehouseReleaseMode: WarehouseReleaseMode
  /** Africa/Tunis HH:mm slots when mode is BATCH_SCHEDULE. */
  warehouseReleaseTimes: string[]
  defaultWarehouse: { id: string; name: string } | null
  lastSourceSwitchAt: string | null
  lastSourceSwitchByUserId: string | null
  lastSourceSwitchFrom: string | null
  lastSourceSwitchTo: string | null
  /** Canal gère le stock → mutations réception/ajustement interdites. */
  stockMutationsLocked: boolean
  stockMutationsLockReason: string | null
  /** `BundleComponent.free` is applied. Hide « Gratuit » until this is true. */
  bundleComponentHasFreeColumn: boolean
}

@Injectable()
export class InventorySettingsService {
  private readonly logger = new Logger(InventorySettingsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly warehouses: WarehouseService,
    @Inject(forwardRef(() => StockService))
    private readonly stock: StockService,
    private readonly metaCache: TenantMetaCacheService,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  /**
   * Lecture pure : aucun upsert ni semis d’entrepôt sur un GET. Quand le
   * tenant n’a pas encore de ligne de réglages, les défauts du schéma sont
   * renvoyés en mémoire (la première écriture les persistera).
   * Cached 60s per tenant — invalidate on patch/source switch.
   */
  async getSettings(tenantId: string): Promise<InventorySettingsView> {
    const view = await this.metaCache.getOrSet(TenantMetaCacheService.settingsKey(tenantId), () =>
      this.loadSettingsUncached(tenantId),
    )
    return {
      ...view,
      bundleComponentHasFreeColumn: await bundleComponentHasFreeColumn(this.prisma),
    }
  }

  private async loadSettingsUncached(tenantId: string): Promise<InventorySettingsView> {
    const row = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
    })
    const s = row ?? {
      stockSourceMode: StockSourceMode.AFTER_LEAD,
      masterConnectionId: null,
      channelInventoryLocationId: null,
      allowConfirmUnmapped: false,
      defaultReorderPoint: 0,
      lowStockNotify: true,
      qcAlertHours: 48,
      stockRules: {} as Prisma.JsonValue,
      stockRuleVersion: 1,
      manualOrderStageId: null,
      manualOrderShippingFee: 0,
      addShippingToFreeChannelOrders: false,
      allowConfirmWithoutParcel: false,
      warehouseSelectionMode: WarehouseSelectionMode.DEFAULT,
      lastSourceSwitchAt: null,
      lastSourceSwitchByUserId: null,
      lastSourceSwitchFrom: null,
      lastSourceSwitchTo: null,
    }
    const wh = await this.warehouses.getDefaultWarehouse(tenantId)
    let masterConnection: InventorySettingsView['masterConnection'] = null
    if (s.masterConnectionId) {
      const c = await this.prisma.appConnection.findFirst({
        where: { id: s.masterConnectionId, tenantId },
        select: { id: true, name: true, provider: true },
      })
      masterConnection = c
    }
    const channelLocked = s.stockSourceMode === StockSourceMode.CHANNEL
    return {
      stockSourceMode: s.stockSourceMode,
      masterConnectionId: s.masterConnectionId,
      masterConnection,
      channelInventoryLocationId: s.channelInventoryLocationId,
      allowConfirmUnmapped: s.allowConfirmUnmapped,
      pushStockToChannel: false, // bientôt
      defaultReorderPoint: s.defaultReorderPoint,
      lowStockNotify: s.lowStockNotify,
      qcAlertHours: s.qcAlertHours ?? 48,
      stockRules: parseStockRules(s.stockRules),
      stockRuleVersion: s.stockRuleVersion,
      manualOrderStageId: s.manualOrderStageId ?? null,
      manualOrderShippingFee: Number(s.manualOrderShippingFee ?? 0),
      addShippingToFreeChannelOrders: Boolean((s as { addShippingToFreeChannelOrders?: boolean }).addShippingToFreeChannelOrders),
      allowConfirmWithoutParcel: Boolean(s.allowConfirmWithoutParcel),
      blockOrdersWithoutStockBeforeConfirm: readBlockOrdersWithoutStockBeforeConfirm(s.stockRules),
      sellWithoutStockMode: readSellWithoutStockMode(s.stockRules),
      warehouseSelectionMode: s.warehouseSelectionMode ?? WarehouseSelectionMode.DEFAULT,
      allowSplitShipment: false, // bientôt
      wmsEnabled: 'wmsEnabled' in s ? Boolean((s as { wmsEnabled?: boolean }).wmsEnabled) : false,
      wmsPackVerify: 'wmsPackVerify' in s ? Boolean((s as { wmsPackVerify?: boolean }).wmsPackVerify) : false,
      wmsWavePicking: 'wmsWavePicking' in s ? Boolean((s as { wmsWavePicking?: boolean }).wmsWavePicking) : false,
      // Effective rule: FEFO only applies with Emplacements (WMS) ON; otherwise always FIFO,
      // whatever value was saved earlier.
      wmsIssueRule:
        'wmsEnabled' in s &&
        Boolean((s as { wmsEnabled?: boolean }).wmsEnabled) &&
        'wmsIssueRule' in s &&
        (s as { wmsIssueRule?: string }).wmsIssueRule === 'FEFO'
          ? 'FEFO'
          : 'FIFO',
      wmsFefo: 'wmsFefo' in s ? Boolean((s as { wmsFefo?: boolean }).wmsFefo) : false,
      reservationMode:
        'reservationMode' in s && (s as { reservationMode?: string }).reservationMode === 'PARCEL_ONLY'
          ? ReservationMode.PARCEL_ONLY
          : ReservationMode.SHELF,
      reservationModeJob: parseReservationModeJob(
        'reservationModeJob' in s ? (s as { reservationModeJob?: unknown }).reservationModeJob : null,
      ),
      // Automatic release is disabled: the stored mode is ignored (always MANUAL).
      warehouseReleaseMode: isWarehouseAutoReleaseEnabled()
        ? parseWarehouseReleaseMode(
            'warehouseReleaseMode' in s
              ? (s as { warehouseReleaseMode?: string }).warehouseReleaseMode
              : undefined,
          )
        : WarehouseReleaseMode.MANUAL,
      warehouseReleaseTimes: parseWarehouseReleaseTimes(
        'warehouseReleaseTimes' in s
          ? (s as { warehouseReleaseTimes?: string[] }).warehouseReleaseTimes
          : undefined,
      ),
      defaultWarehouse: wh ? { id: wh.id, name: wh.name } : null,
      lastSourceSwitchAt: s.lastSourceSwitchAt?.toISOString() ?? null,
      lastSourceSwitchByUserId: s.lastSourceSwitchByUserId,
      lastSourceSwitchFrom: s.lastSourceSwitchFrom,
      lastSourceSwitchTo: s.lastSourceSwitchTo,
      stockMutationsLocked: channelLocked,
      stockMutationsLockReason: channelLocked
        ? `Stock géré par ${masterConnection?.name ?? 'la boutique'} — modifiez-le dans la boutique`
        : null,
      bundleComponentHasFreeColumn: false,
    }
  }

  async patchSettings(
    tenantId: string,
    patch: Partial<{
      allowConfirmUnmapped: boolean
      defaultReorderPoint: number
      lowStockNotify: boolean
      channelInventoryLocationId: string | null
      warehouseSelectionMode: WarehouseSelectionMode | 'DEFAULT' | 'PRIORITY' | 'PROXIMITY'
      stockRules: StockRulePreset
      manualOrderStageId: string | null
      manualOrderShippingFee: number
      addShippingToFreeChannelOrders: boolean
      allowConfirmWithoutParcel: boolean
      blockOrdersWithoutStockBeforeConfirm: boolean
      sellWithoutStockMode: SellWithoutStockMode
      qcAlertHours: number
      wmsEnabled?: boolean
      wmsPackVerify?: boolean
      wmsWavePicking?: boolean
      wmsIssueRule?: 'FIFO' | 'FEFO'
      warehouseReleaseMode?: WarehouseReleaseMode | 'AUTO_ON_CONFIRM' | 'BATCH_SCHEDULE' | 'MANUAL'
      warehouseReleaseTimes?: string[]
    }>,
    role?: MembershipRole | null,
    actor?: { userId?: string | null; role?: MembershipRole | null } | null,
  ) {
    this.assertManage(role)
    const before = await this.prisma.tenantInventorySettings.findUnique({ where: { tenantId } })
    const data: Prisma.TenantInventorySettingsUpdateInput = {}
    if (patch.allowConfirmUnmapped != null) data.allowConfirmUnmapped = patch.allowConfirmUnmapped
    if (patch.lowStockNotify != null) data.lowStockNotify = patch.lowStockNotify
    if (patch.wmsEnabled != null) {
      if (patch.wmsEnabled) {
        const mode = before?.stockSourceMode ?? StockSourceMode.AFTER_LEAD
        if (mode === StockSourceMode.CHANNEL) {
          throw new BadRequestException(
            apiMessage('inventory.wmsAfterLeadModeOnly'),
          )
        }
      } else if (before?.wmsEnabled) {
        // ON → OFF moves bin stock to STOCK-GENERAL and closes the open tasks: that is the explicit
        // « disable » endpoint (preview first). A plain patch only passes when there is nothing to move.
        const preview = await wmsDisablePreview(this.prisma, tenantId)
        if (!preview.nothingToDo) {
          throw new BadRequestException(apiMessage('inventory.wmsOffNeedsConsolidation'))
        }
      }
      data.wmsEnabled = patch.wmsEnabled
    }
    if (patch.wmsPackVerify != null) data.wmsPackVerify = patch.wmsPackVerify
    if (patch.wmsWavePicking != null) data.wmsWavePicking = patch.wmsWavePicking
    if (patch.wmsIssueRule != null) {
      if (patch.wmsIssueRule === 'FEFO') {
        throw new BadRequestException(apiMessage('inventory.fefoPhase5'))
      }
      data.wmsIssueRule = patch.wmsIssueRule
    }
    if (patch.qcAlertHours != null) {
      const hours = Math.floor(patch.qcAlertHours)
      if (!Number.isFinite(hours) || hours < 1 || hours > 720) {
        throw new BadRequestException(apiMessage('inventory.qcAlertHoursInvalid'))
      }
      data.qcAlertHours = hours
    }
    if (patch.defaultReorderPoint != null) {
      if (patch.defaultReorderPoint < 0) throw new BadRequestException(apiMessage('common.invalid', { field: 'defaultReorderPoint' }))
      data.defaultReorderPoint = Math.floor(patch.defaultReorderPoint)
    }
    if (patch.channelInventoryLocationId !== undefined) {
      data.channelInventoryLocationId = patch.channelInventoryLocationId
    }
    if (patch.stockRules != null) {
      const nextRules = parseStockRules(patch.stockRules)
      const problem = validateStockRules(nextRules)
      if (problem) throw new BadRequestException(problem)
      const current = await this.prisma.tenantInventorySettings.findUnique({ where: { tenantId } })
      const previous = parseStockRules(current?.stockRules)
      const changed =
        previous.deductAt !== nextRules.deductAt ||
        previous.failedDeliveryRestock !== nextRules.failedDeliveryRestock
      const keepBlock = readBlockOrdersWithoutStockBeforeConfirm(current?.stockRules)
      const storedRules = writeBlockOrdersWithoutStockBeforeConfirm(
        mergeStockRulesPreset(current?.stockRules, nextRules),
        keepBlock,
      )
      if (changed && current) {
        const history = Array.isArray(current.stockRuleHistory) ? [...current.stockRuleHistory] : []
        history[Math.max(0, current.stockRuleVersion - 1)] = previous
        data.stockRules = storedRules as unknown as Prisma.InputJsonValue
        data.stockRuleVersion = current.stockRuleVersion + 1
        data.stockRuleHistory = history as unknown as Prisma.InputJsonValue
      } else {
        data.stockRules = storedRules as unknown as Prisma.InputJsonValue
      }
    }
    if (patch.blockOrdersWithoutStockBeforeConfirm != null) {
      const current = await this.prisma.tenantInventorySettings.findUnique({ where: { tenantId } })
      const stored = writeBlockOrdersWithoutStockBeforeConfirm(
        data.stockRules ?? current?.stockRules,
        Boolean(patch.blockOrdersWithoutStockBeforeConfirm),
      )
      data.stockRules = stored as unknown as Prisma.InputJsonValue
    }
    if (patch.sellWithoutStockMode != null) {
      const mode = patch.sellWithoutStockMode
      if (mode !== 'NEVER' && mode !== 'ALWAYS' && mode !== 'FOLLOW_SHOPIFY') {
        throw new BadRequestException(apiMessage('common.invalid', { field: 'sellWithoutStockMode' }))
      }
      const current = await this.prisma.tenantInventorySettings.findUnique({ where: { tenantId } })
      data.stockRules = writeSellWithoutStockMode(
        data.stockRules ?? current?.stockRules,
        mode,
      ) as unknown as Prisma.InputJsonValue
    }
    if (patch.manualOrderStageId !== undefined) {
      if (patch.manualOrderStageId) {
        const stage = await this.prisma.orderStage.findFirst({
          where: { id: patch.manualOrderStageId, tenantId, enabled: true },
          select: { id: true },
        })
        if (!stage) throw new BadRequestException(apiMessage('inventory.initialStageNotFound'))
      }
      data.manualOrderStageId = patch.manualOrderStageId
    }
    if (patch.manualOrderShippingFee != null) {
      if (!Number.isFinite(patch.manualOrderShippingFee) || patch.manualOrderShippingFee < 0) {
        throw new BadRequestException(apiMessage('inventory.invalidDefaultDeliveryFee'))
      }
      data.manualOrderShippingFee = new Prisma.Decimal(patch.manualOrderShippingFee)
    }
    if (patch.addShippingToFreeChannelOrders != null) {
      data.addShippingToFreeChannelOrders = Boolean(patch.addShippingToFreeChannelOrders)
    }
    if (patch.allowConfirmWithoutParcel != null) {
      data.allowConfirmWithoutParcel = Boolean(patch.allowConfirmWithoutParcel)
    }
    if (patch.warehouseSelectionMode != null) {
      const mode = patch.warehouseSelectionMode
      if (mode !== 'DEFAULT' && mode !== 'PRIORITY' && mode !== 'PROXIMITY') {
        throw new BadRequestException(apiMessage('common.invalid', { field: 'warehouseSelectionMode' }))
      }
      data.warehouseSelectionMode = mode
    }
    if (patch.warehouseReleaseMode != null && isWarehouseAutoReleaseEnabled()) {
      const mode = parseWarehouseReleaseMode(patch.warehouseReleaseMode)
      data.warehouseReleaseMode = mode
    }
    if (patch.warehouseReleaseTimes != null && isWarehouseAutoReleaseEnabled()) {
      const times = parseWarehouseReleaseTimes(patch.warehouseReleaseTimes, { strict: true })
      data.warehouseReleaseTimes = times
    }
    // pushStockToChannel / allowSplitShipment volontairement non exposés (bientôt)
    await this.prisma.tenantInventorySettings.upsert({
      where: { tenantId },
      create: {
        tenantId,
        allowConfirmUnmapped: patch.allowConfirmUnmapped ?? false,
        allowConfirmWithoutParcel: patch.allowConfirmWithoutParcel ?? false,
        lowStockNotify: patch.lowStockNotify ?? true,
        defaultReorderPoint:
          patch.defaultReorderPoint != null ? Math.floor(patch.defaultReorderPoint) : 0,
        channelInventoryLocationId: patch.channelInventoryLocationId ?? null,
        warehouseSelectionMode:
          (patch.warehouseSelectionMode as WarehouseSelectionMode | undefined) ??
          WarehouseSelectionMode.DEFAULT,
        ...(data.stockRules != null ? { stockRules: data.stockRules } : {}),
      },
      update: data,
    })
    this.metaCache.invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
    await this.logSettingsChange(tenantId, before, Object.keys(data), actor)
    return this.getSettings(tenantId)
  }

  /** Who changed which workspace setting, and when (Réglages › Journal d’activité). */
  private async logSettingsChange(
    tenantId: string,
    before: Record<string, unknown> | null,
    patchedKeys: string[],
    actor?: { userId?: string | null; role?: MembershipRole | null } | null,
  ) {
    if (!this.activity) return
    try {
      const after = (await this.prisma.tenantInventorySettings.findUnique({ where: { tenantId } })) as Record<
        string,
        unknown
      > | null
      if (!after) return
      const plain = (v: unknown) => (v != null && typeof v === 'object' && 'toNumber' in v ? Number(v) : v ?? null)
      const changes: Record<string, ChangeEntry> = {}
      for (const key of LOGGED_SETTING_KEYS) {
        if (
          !patchedKeys.includes(key) &&
          !(
            (key === 'blockOrdersWithoutStockBeforeConfirm' || key === 'sellWithoutStockMode') &&
            patchedKeys.includes('stockRules')
          )
        ) {
          continue
        }
        const b =
          key === 'blockOrdersWithoutStockBeforeConfirm'
            ? readBlockOrdersWithoutStockBeforeConfirm(before?.stockRules)
            : key === 'sellWithoutStockMode'
              ? readSellWithoutStockMode(before?.stockRules)
              : plain(before?.[key])
        const a =
          key === 'blockOrdersWithoutStockBeforeConfirm'
            ? readBlockOrdersWithoutStockBeforeConfirm(after.stockRules)
            : key === 'sellWithoutStockMode'
              ? readSellWithoutStockMode(after.stockRules)
              : plain(after[key])
        if (JSON.stringify(b) !== JSON.stringify(a)) changes[key] = { before: b, after: a }
      }
      const fields = Object.keys(changes)
      if (!fields.length) return
      await this.activity.append(this.prisma, {
        tenantId,
        actorUserId: actor?.userId ?? null,
        actorRole: actor?.role ?? null,
        action: 'settings.inventory.updated',
        entityType: 'TenantInventorySettings',
        entityId: tenantId,
        summaryParams: { fields: fields.join(', ') },
        description: `Inventory settings updated: ${fields.join(', ')}`,
        changes,
        source: AuditSource.WEB,
        metadata: { module: 'inventory' },
      })
    } catch (err) {
      this.logger.error(`settings audit failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  /**
   * Bascule After Lead ↔ Boutique.
   * - → CHANNEL : snapshot **tous** les WH ; mode CHANNEL. L’import onHand par location
   *   est fait ensuite par le controller (sync locations puis apply par WH).
   * - → AFTER_LEAD : copie actuelle ou reset 0 (tous les WH).
   */
  async switchSource(args: {
    tenantId: string
    role?: MembershipRole | null
    actorUserId: string
    actorEmail?: string | null
    toMode: StockSourceMode
    masterConnectionId?: string | null
    /** AFTER_LEAD only: keep channel qty or zero. */
    afterLeadSeed?: 'copy' | 'zero'
    /**
     * @deprecated CHANNEL : préférer applyChannelQtysByWarehouse après sync locations.
     * Conservé pour tests legacy (écrit sur WH défaut).
     */
    channelQtys?: Map<string, number>
    /** Si true, n’applique pas channelQtys (controller gère le multi-WH). */
    deferChannelStockImport?: boolean
  }) {
    this.assertManage(args.role)
    const current = await this.prisma.tenantInventorySettings.upsert({
      where: { tenantId: args.tenantId },
      create: { tenantId: args.tenantId },
      update: {},
    })
    const fromMode = current.stockSourceMode
    const toMode = args.toMode
    if (fromMode === toMode && toMode === StockSourceMode.AFTER_LEAD) {
      return { settings: await this.getSettings(args.tenantId), reservedWarnings: [] }
    }
    if (toMode === StockSourceMode.CHANNEL) {
      if (!args.masterConnectionId) {
        throw new BadRequestException(apiMessage('inventory.masterConnectionRequired'))
      }
      const conn = await this.prisma.appConnection.findFirst({
        where: { id: args.masterConnectionId, tenantId: args.tenantId },
      })
      if (!conn) throw new BadRequestException(apiMessage('inventory.connectionNotFound'))
    }

    await this.warehouses.ensureDefaultWarehouse(args.tenantId)
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { warehouse: { tenantId: args.tenantId } },
      select: { variantId: true, warehouseId: true, onHand: true, reserved: true },
    })

    let storeLabel = 'boutique'
    if (toMode === StockSourceMode.CHANNEL && args.masterConnectionId) {
      const c = await this.prisma.appConnection.findFirst({
        where: { id: args.masterConnectionId, tenantId: args.tenantId },
        select: { name: true },
      })
      if (c?.name) storeLabel = c.name
    } else if (current.masterConnectionId) {
      const c = await this.prisma.appConnection.findFirst({
        where: { id: current.masterConnectionId, tenantId: args.tenantId },
        select: { name: true },
      })
      if (c?.name) storeLabel = c.name
    }

    await this.prisma.inventorySnapshot.create({
      data: {
        tenantId: args.tenantId,
        actorUserId: args.actorUserId,
        reason:
          toMode === StockSourceMode.CHANNEL
            ? `Bascule source: ${storeLabel}`
            : `Bascule source: After Lead`,
        fromMode,
        toMode,
        connectionId:
          toMode === StockSourceMode.CHANNEL
            ? args.masterConnectionId ?? null
            : current.masterConnectionId,
        levels: levels as unknown as Prisma.InputJsonValue,
      },
    })

    const reservedWarnings: Array<{ variantId: string; reserved: number; onHand: number }> = []

    if (toMode === StockSourceMode.CHANNEL) {
      await this.prisma.tenantInventorySettings.update({
        where: { tenantId: args.tenantId },
        data: {
          stockSourceMode: StockSourceMode.CHANNEL,
          masterConnectionId: args.masterConnectionId!,
          lastSourceSwitchAt: new Date(),
          lastSourceSwitchByUserId: args.actorUserId,
          lastSourceSwitchFrom: fromMode,
          lastSourceSwitchTo: toMode,
        },
      })

      if (!args.deferChannelStockImport && args.channelQtys?.size) {
        for (const [variantId, target] of args.channelQtys) {
          await this.stock.applyChannelOnHandTarget({
            tenantId: args.tenantId,
            variantId,
            targetOnHand: target,
            reason: `Bascule source: ${storeLabel}`,
            actorUserId: args.actorUserId,
          })
        }
      }
      for (const lvl of levels) {
        const rows = await this.prisma.inventoryLevel.findMany({
          where: { variantId: lvl.variantId, warehouseId: lvl.warehouseId },
        })
        const onHand = rows.reduce((s, r) => s + r.onHand, 0)
        const reserved = rows.reduce((s, r) => s + r.reserved, 0)
        if (reserved > onHand) {
          reservedWarnings.push({
            variantId: lvl.variantId,
            reserved,
            onHand,
          })
        }
      }
    } else {
      // → AFTER_LEAD
      if (args.afterLeadSeed === 'zero') {
        for (const lvl of levels) {
          if (lvl.onHand === 0) continue
          await this.stock.applyOnHandDelta({
            tenantId: args.tenantId,
            variantId: lvl.variantId,
            delta: -lvl.onHand,
            reason: 'Bascule source: After Lead (reset)',
            actorUserId: args.actorUserId,
            type: 'ADJUST',
            warehouseId: lvl.warehouseId,
            allowWhenChannelManaged: true,
            skipPromote: true,
          })
        }
      }

      await this.prisma.tenantInventorySettings.update({
        where: { tenantId: args.tenantId },
        data: {
          stockSourceMode: StockSourceMode.AFTER_LEAD,
          masterConnectionId: null,
          lastSourceSwitchAt: new Date(),
          lastSourceSwitchByUserId: args.actorUserId,
          lastSourceSwitchFrom: fromMode,
          lastSourceSwitchTo: toMode,
        },
      })
    }

    await this.prisma.auditLog.create({
      data: {
        tenantId: args.tenantId,
        userId: args.actorUserId,
        userEmail: args.actorEmail ?? undefined,
        action: 'inventory.source_switch',
        description: `Stock source ${fromMode} → ${toMode}`,
        entityType: 'TenantInventorySettings',
        entityId: args.tenantId,
        metadata: {
          fromMode,
          toMode,
          masterConnectionId: args.masterConnectionId ?? null,
          afterLeadSeed: args.afterLeadSeed ?? null,
          reservedWarnings: reservedWarnings.length,
        },
      },
    })

    this.metaCache.invalidatePrefix(TenantMetaCacheService.settingsKey(args.tenantId))
    const settings = await this.getSettings(args.tenantId)
    return { settings, reservedWarnings }
  }

  /** Bloque réception / ajustement / CSV si mode Boutique. */
  async assertStockMutationsAllowed(tenantId: string) {
    const s = await this.getSettings(tenantId)
    if (s.stockMutationsLocked) {
      throw new ForbiddenException(
        s.stockMutationsLockReason ?? 'Stock géré par la boutique — modifications désactivées',
      )
    }
  }

  /** Mode canal maître ? */
  async isChannelMaster(tenantId: string, connectionId: string): Promise<boolean> {
    const s = await this.prisma.tenantInventorySettings.findUnique({ where: { tenantId } })
    return (
      s?.stockSourceMode === StockSourceMode.CHANNEL && s.masterConnectionId === connectionId
    )
  }

  /**
   * Mode Boutique : onHand est le miroir de la boutique (jamais muté
   * localement), mais les réservations des commandes confirmées non
   * expédiées restent suivies dans `reserved` — le disponible vaut
   * stock boutique − réservations (voir availableOf).
   */
  async shouldSkipLocalReserveShip(tenantId: string): Promise<boolean> {
    const s = await this.prisma.tenantInventorySettings.findUnique({ where: { tenantId } })
    return s?.stockSourceMode === StockSourceMode.CHANNEL
  }

  assertManage(role?: MembershipRole | null) {
    if (role === MembershipRole.AGENT) {
      throw new ForbiddenException(apiMessage('inventory.ownerAdminOnly'))
    }
  }
}

const HH_MM = /^([01]\d|2[0-3]):([0-5]\d)$/

function parseReservationModeJob(
  raw: unknown,
): InventorySettingsView['reservationModeJob'] {
  if (!raw || typeof raw !== 'object') return null
  const j = raw as Record<string, unknown>
  const to = j.to === 'PARCEL_ONLY' || j.to === 'SHELF' ? j.to : null
  const status =
    j.status === 'PENDING' || j.status === 'RUNNING' || j.status === 'DONE' || j.status === 'FAILED'
      ? j.status
      : null
  if (!to || !status || typeof j.id !== 'string' || typeof j.startedAt !== 'string') return null
  return {
    id: j.id,
    to,
    status,
    done: typeof j.done === 'number' ? j.done : 0,
    total: typeof j.total === 'number' ? j.total : 0,
    error: typeof j.error === 'string' ? j.error : null,
    startedAt: j.startedAt,
    finishedAt: typeof j.finishedAt === 'string' ? j.finishedAt : null,
  }
}

function parseWarehouseReleaseMode(raw: string | undefined | null): WarehouseReleaseMode {
  if (raw === 'AUTO_ON_CONFIRM') return WarehouseReleaseMode.AUTO_ON_CONFIRM
  if (raw === 'BATCH_SCHEDULE') return WarehouseReleaseMode.BATCH_SCHEDULE
  return WarehouseReleaseMode.MANUAL
}

function parseWarehouseReleaseTimes(
  raw: string[] | undefined | null,
  opts?: { strict?: boolean },
): string[] {
  if (!raw?.length) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const t of raw) {
    const v = String(t ?? '').trim()
    if (!HH_MM.test(v)) {
      if (opts?.strict) {
        throw new BadRequestException(apiMessage('common.invalid', { field: 'warehouseReleaseTimes' }))
      }
      continue
    }
    if (seen.has(v)) continue
    seen.add(v)
    out.push(v)
  }
  return out.sort()
}
