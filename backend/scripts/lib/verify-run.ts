import type { Prisma, PrismaClient } from '@prisma/client'

/** Préfixe obligatoire sur tout enregistrement créé par un script verify-*. */
export const VERIFY_TAG = '__verify__'

/** Erreur volontaire pour simuler un crash (VERIFY_ABORT_EARLY=1). */
export const VERIFY_ABORT_SENTINEL = '__verify_abort_early__'

export function verifyStamp(): number {
  return Date.now()
}

export function vTag(value: string): string {
  return value.startsWith(VERIFY_TAG) ? value : `${VERIFY_TAG}${value}`
}

export function vSubdomain(prefix: string, stamp: number): string {
  return vTag(`${prefix}-${stamp}`).slice(0, 40)
}

export function vSku(prefix: string, stamp: number): string {
  return vTag(`${prefix}${stamp}`)
}

export function vEmail(stamp: number, label = 'agent'): string {
  return vTag(`${label}-${stamp}@verify.local`)
}

export function vRoleSlug(stamp: number, label = 'agent'): string {
  return vTag(`${label}-${stamp}`)
}

export function isVerifyAbort(err: unknown): boolean {
  return err instanceof Error && err.message === VERIFY_ABORT_SENTINEL
}

export type VerifyCleanupReport = {
  hrTaskEarnings: number
  inventoryMovements: number
  packPickOrders: number
  universalOrders: number
  storefrontCheckoutIdempotency: number
  codOrderConfirmations: number
  manualCodOrders: number
  storefrontProducts: number
  channelProductMappings: number
  inventoryLevels: number
  hrTaskRules: number
  hrTasks: number
  fulfillmentConfigs: number
  websites: number
  channelIntegrations: number
  userRoles: number
  users: number
  roles: number
  inventoryItems: number
  warehouses: number
}

export class VerifyRunTracker {
  readonly stamp = verifyStamp()

  readonly websiteIds = new Set<string>()
  readonly channelIntegrationIds = new Set<string>()
  readonly shopDomains = new Set<string>()
  readonly warehouseIds = new Set<string>()
  readonly inventoryItemIds = new Set<string>()
  readonly storefrontProductIds = new Set<string>()
  readonly userIds = new Set<string>()
  readonly roleIds = new Set<string>()
  readonly hrTaskIds = new Set<string>()
  readonly universalOrderIds = new Set<string>()

  private appSettingsSnapshot:
    | { tenantId: string; existed: boolean; fulfillmentActiveModes: string[] | null }
    | null = null

  trackWebsite(id: string): void {
    this.websiteIds.add(id)
  }

  trackChannel(id: string): void {
    this.channelIntegrationIds.add(id)
  }

  trackShopDomain(domain: string): void {
    const d = domain.trim()
    if (d) this.shopDomains.add(d)
  }

  trackWarehouse(id: string): void {
    this.warehouseIds.add(id)
  }

  trackInventoryItem(id: string): void {
    this.inventoryItemIds.add(id)
  }

  trackStorefrontProduct(id: string): void {
    this.storefrontProductIds.add(id)
  }

  trackUser(id: string): void {
    this.userIds.add(id)
  }

  trackRole(id: string): void {
    this.roleIds.add(id)
  }

  trackHrTask(id: string): void {
    this.hrTaskIds.add(id)
  }

  trackUniversalOrder(id: string): void {
    this.universalOrderIds.add(id)
  }

  async snapshotAppSettings(prisma: PrismaClient, tenantId: string): Promise<void> {
    const row = await prisma.appSettings.findUnique({
      where: { tenantId },
      select: { fulfillmentActiveModes: true },
    })
    this.appSettingsSnapshot = {
      tenantId,
      existed: row != null,
      fulfillmentActiveModes: Array.isArray(row?.fulfillmentActiveModes)
        ? (row.fulfillmentActiveModes as string[])
        : null,
    }
  }

  async cleanup(prisma: PrismaClient): Promise<VerifyCleanupReport> {
    const report: VerifyCleanupReport = {
      hrTaskEarnings: 0,
      inventoryMovements: 0,
      packPickOrders: 0,
      universalOrders: 0,
      storefrontCheckoutIdempotency: 0,
      codOrderConfirmations: 0,
      manualCodOrders: 0,
      storefrontProducts: 0,
      channelProductMappings: 0,
      inventoryLevels: 0,
      hrTaskRules: 0,
      hrTasks: 0,
      fulfillmentConfigs: 0,
      websites: 0,
      channelIntegrations: 0,
      userRoles: 0,
      users: 0,
      roles: 0,
      inventoryItems: 0,
      warehouses: 0,
    }

    const uoIdList = [...this.universalOrderIds]
    if (this.channelIntegrationIds.size > 0) {
      const extra = await prisma.universalOrder.findMany({
        where: { channelIntegrationId: { in: [...this.channelIntegrationIds] } },
        select: { id: true },
      })
      for (const row of extra) uoIdList.push(row.id)
    }
    const uniqueUoIds = [...new Set(uoIdList)]

    if (uniqueUoIds.length > 0) {
      report.hrTaskEarnings += (
        await prisma.hrTaskEarning.deleteMany({
          where: { universalOrderId: { in: uniqueUoIds } },
        })
      ).count
      report.inventoryMovements += (
        await prisma.inventoryMovement.deleteMany({
          where: { universalOrderId: { in: uniqueUoIds } },
        })
      ).count
      report.packPickOrders += (
        await prisma.packPickOrder.deleteMany({
          where: { universalOrderId: { in: uniqueUoIds } },
        })
      ).count
      report.universalOrders += (
        await prisma.universalOrder.deleteMany({ where: { id: { in: uniqueUoIds } } })
      ).count
    }

    if (this.shopDomains.size > 0) {
      report.codOrderConfirmations += (
        await prisma.codOrderConfirmation.deleteMany({
          where: { shopDomain: { in: [...this.shopDomains] } },
        })
      ).count
      report.manualCodOrders += (
        await prisma.manualCodOrder.deleteMany({
          where: { shopDomain: { in: [...this.shopDomains] } },
        })
      ).count
    }

    if (this.websiteIds.size > 0) {
      report.storefrontCheckoutIdempotency += (
        await prisma.storefrontCheckoutIdempotency.deleteMany({
          where: { websiteId: { in: [...this.websiteIds] } },
        })
      ).count
    }

    if (this.storefrontProductIds.size > 0) {
      report.storefrontProducts += (
        await prisma.storefrontProduct.deleteMany({
          where: { id: { in: [...this.storefrontProductIds] } },
        })
      ).count
    }

    if (this.inventoryItemIds.size > 0) {
      report.channelProductMappings += (
        await prisma.channelProductMapping.deleteMany({
          where: { inventoryItemId: { in: [...this.inventoryItemIds] } },
        })
      ).count
      report.inventoryMovements += (
        await prisma.inventoryMovement.deleteMany({
          where: { inventoryItemId: { in: [...this.inventoryItemIds] } },
        })
      ).count
      report.inventoryLevels += (
        await prisma.inventoryLevel.deleteMany({
          where: { inventoryItemId: { in: [...this.inventoryItemIds] } },
        })
      ).count
    }

    if (this.userIds.size > 0) {
      report.hrTaskEarnings += (
        await prisma.hrTaskEarning.deleteMany({
          where: { userId: { in: [...this.userIds] } },
        })
      ).count
    }

    const hrRuleWhere =
      this.roleIds.size > 0 || this.hrTaskIds.size > 0
        ? {
            OR: [
              ...(this.roleIds.size > 0
                ? [{ roleId: { in: [...this.roleIds] } }]
                : []),
              ...(this.hrTaskIds.size > 0
                ? [{ hrTaskId: { in: [...this.hrTaskIds] } }]
                : []),
            ],
          }
        : null
    if (hrRuleWhere) {
      report.hrTaskRules += (
        await prisma.hrTaskRule.deleteMany({ where: hrRuleWhere })
      ).count
    }

    if (this.channelIntegrationIds.size > 0) {
      report.fulfillmentConfigs += (
        await prisma.fulfillmentConfig.deleteMany({
          where: { channelIntegrationId: { in: [...this.channelIntegrationIds] } },
        })
      ).count
    }

    if (this.websiteIds.size > 0) {
      report.websites += (
        await prisma.website.deleteMany({ where: { id: { in: [...this.websiteIds] } } })
      ).count
    }

    if (this.channelIntegrationIds.size > 0) {
      report.channelIntegrations += (
        await prisma.channelIntegration.deleteMany({
          where: { id: { in: [...this.channelIntegrationIds] } },
        })
      ).count
    }

    if (this.userIds.size > 0) {
      report.userRoles += (
        await prisma.userRole.deleteMany({ where: { userId: { in: [...this.userIds] } } })
      ).count
      report.users += (
        await prisma.user.deleteMany({ where: { id: { in: [...this.userIds] } } })
      ).count
    }

    if (this.roleIds.size > 0) {
      report.roles += (
        await prisma.role.deleteMany({ where: { id: { in: [...this.roleIds] } } })
      ).count
    }

    if (this.hrTaskIds.size > 0) {
      report.hrTasks += (
        await prisma.hrTask.deleteMany({ where: { id: { in: [...this.hrTaskIds] } } })
      ).count
    }

    if (this.inventoryItemIds.size > 0) {
      report.inventoryItems += (
        await prisma.inventoryItem.deleteMany({
          where: { id: { in: [...this.inventoryItemIds] } },
        })
      ).count
    }

    if (this.warehouseIds.size > 0) {
      report.warehouses += (
        await prisma.warehouse.deleteMany({ where: { id: { in: [...this.warehouseIds] } } })
      ).count
    }

    if (this.appSettingsSnapshot) {
      const snap = this.appSettingsSnapshot
      if (!snap.existed) {
        await prisma.appSettings.deleteMany({ where: { tenantId: snap.tenantId } })
      } else if (snap.fulfillmentActiveModes != null) {
        await prisma.appSettings.update({
          where: { tenantId: snap.tenantId },
          data: { fulfillmentActiveModes: snap.fulfillmentActiveModes },
        })
      }
    }

    return report
  }
}

/** Critères sûrs pour repérer les orphelins verify (legacy pipe-* + nouveau __verify__). */
export function verifyArtifactWhere() {
  const inventoryItems: Prisma.InventoryItemWhereInput = {
    OR: [
      { designation: 'Pipeline item' },
      { designation: { startsWith: VERIFY_TAG } },
      { sku: { in: ['PIPE1781040118360', 'PIPE1781040365942'] } },
      { sku: { startsWith: VERIFY_TAG } },
      { sku: { startsWith: 'PIPE' }, designation: 'Pipeline item' },
    ],
  }
  const websites: Prisma.WebsiteWhereInput = {
    OR: [
      { name: 'Pipeline Vitrine' },
      { name: { startsWith: VERIFY_TAG } },
      { subdomain: { startsWith: 'pipe-' } },
      { subdomain: { startsWith: VERIFY_TAG } },
    ],
  }
  const users: Prisma.UserWhereInput = {
    OR: [
      { email: { endsWith: '@verify.local' } },
      { email: { contains: VERIFY_TAG } },
    ],
  }
  const roles: Prisma.RoleWhereInput = {
    OR: [
      { slug: { startsWith: 'pipe-agent-' } },
      { slug: { startsWith: VERIFY_TAG } },
    ],
  }
  const warehouses: Prisma.WarehouseWhereInput = {
    OR: [
      { name: { startsWith: 'WH-pipe-' } },
      { name: { startsWith: VERIFY_TAG } },
    ],
  }
  const storefrontProducts: Prisma.StorefrontProductWhereInput = {
    OR: [
      { title: 'Produit pipeline' },
      { title: { startsWith: VERIFY_TAG } },
      { handle: { startsWith: 'pipe-prod-' } },
      { handle: { startsWith: VERIFY_TAG } },
    ],
  }
  return { inventoryItems, websites, users, roles, warehouses, storefrontProducts }
}

export type PipelineMappingOrphanDetail = {
  id: string
  designation: string
  sku: string | null
  tenantId: string | null
  channelMappings: Array<{
    id: string
    channelType: string
    sourceVariantId: string
    sourceVariantMissing: boolean
  }>
  inventoryLevels: Array<{ id: string; warehouseId: string }>
  inventoryMovements: Array<{ id: string; movementType: string }>
  storefrontProductCount: number
}

/**
 * Articles « Produit pipeline » sans fiche vitrine, avec mapping MANUAL dont sourceVariantId
 * pointe vers un InventoryItem déjà supprimé (effet secondaire des runs verify pipeline crashés).
 */
export async function collectProduitPipelineMappingOrphans(
  prisma: PrismaClient,
): Promise<PipelineMappingOrphanDetail[]> {
  const candidates = await prisma.inventoryItem.findMany({
    where: {
      designation: 'Produit pipeline',
      storefrontProducts: { none: {} },
      channelMappings: {
        some: { channelType: 'MANUAL', isActive: true },
      },
    },
    include: {
      channelMappings: {
        where: { channelType: 'MANUAL', isActive: true },
        select: { id: true, channelType: true, sourceVariantId: true },
      },
      inventoryLevels: { select: { id: true, warehouseId: true } },
      movements: {
        select: { id: true, movementType: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      },
      _count: { select: { storefrontProducts: true } },
    },
  })

  const orphans: PipelineMappingOrphanDetail[] = []
  for (const item of candidates) {
    const mappings = await Promise.all(
      item.channelMappings.map(async (m) => {
        const ref = await prisma.inventoryItem.findUnique({
          where: { id: m.sourceVariantId },
          select: { id: true },
        })
        return {
          id: m.id,
          channelType: m.channelType,
          sourceVariantId: m.sourceVariantId,
          sourceVariantMissing: ref == null,
        }
      }),
    )
    if (!mappings.some((m) => m.sourceVariantMissing)) continue
    orphans.push({
      id: item.id,
      designation: item.designation,
      sku: item.sku,
      tenantId: item.tenantId,
      channelMappings: mappings,
      inventoryLevels: item.inventoryLevels,
      inventoryMovements: item.movements,
      storefrontProductCount: item._count.storefrontProducts,
    })
  }
  return orphans
}

export async function collectVerifyOrphans(prisma: PrismaClient) {
  const w = verifyArtifactWhere()

  const pipelineMappingOrphans = await collectProduitPipelineMappingOrphans(prisma)

  const inventoryItems = await prisma.inventoryItem.findMany({
    where: w.inventoryItems,
    select: { id: true, designation: true, sku: true, tenantId: true },
  })

  const pipelineIds = new Set(pipelineMappingOrphans.map((i) => i.id))
  for (const row of pipelineMappingOrphans) {
    if (!inventoryItems.some((i) => i.id === row.id)) {
      inventoryItems.push({
        id: row.id,
        designation: row.designation,
        sku: row.sku,
        tenantId: row.tenantId ?? '',
      })
    }
  }

  const channelProductMappings =
    pipelineMappingOrphans.length > 0
      ? await prisma.channelProductMapping.findMany({
          where: { inventoryItemId: { in: [...pipelineIds] } },
          select: {
            id: true,
            inventoryItemId: true,
            channelType: true,
            sourceVariantId: true,
          },
        })
      : []

  const websites = await prisma.website.findMany({
    where: w.websites,
    select: {
      id: true,
      name: true,
      subdomain: true,
      tenantId: true,
      channelIntegrationId: true,
    },
  })

  const websiteIds = websites.map((row) => row.id)
  const channelIds = [
    ...new Set(
      websites.map((row) => row.channelIntegrationId).filter((id): id is string => id != null),
    ),
  ]

  const channels =
    channelIds.length > 0
      ? await prisma.channelIntegration.findMany({
          where: { id: { in: channelIds } },
          select: { id: true, shopDomain: true, type: true },
        })
      : []

  const shopDomains = [
    ...new Set(channels.map((c) => c.shopDomain).filter((d): d is string => d != null)),
  ]

  const storefrontProducts = await prisma.storefrontProduct.findMany({
    where: {
      OR: [
        w.storefrontProducts,
        ...(inventoryItems.length > 0
          ? [{ inventoryItemId: { in: inventoryItems.map((i) => i.id) } }]
          : []),
      ],
    },
    select: { id: true, title: true, handle: true, inventoryItemId: true },
  })

  const inventoryItemIds = [
    ...new Set([
      ...inventoryItems.map((i) => i.id),
      ...storefrontProducts.map((p) => p.inventoryItemId),
    ]),
  ]

  const inventoryLevels =
    inventoryItemIds.length > 0
      ? await prisma.inventoryLevel.findMany({
          where: { inventoryItemId: { in: inventoryItemIds } },
          select: { id: true, inventoryItemId: true, warehouseId: true },
        })
      : []

  const manualCodOrders =
    shopDomains.length > 0
      ? await prisma.manualCodOrder.findMany({
          where: { shopDomain: { in: shopDomains } },
          select: { id: true, shopDomain: true, syntheticOrderId: true },
        })
      : []

  const codConfirmations =
    shopDomains.length > 0
      ? await prisma.codOrderConfirmation.findMany({
          where: { shopDomain: { in: shopDomains } },
          select: { id: true, shopDomain: true, orderId: true },
        })
      : []

  const users = await prisma.user.findMany({
    where: w.users,
    select: { id: true, email: true, fullName: true },
  })

  const roles = await prisma.role.findMany({
    where: w.roles,
    select: { id: true, slug: true, name: true },
  })

  const warehouses = await prisma.warehouse.findMany({
    where: w.warehouses,
    select: { id: true, name: true },
  })

  const hrTasks = await prisma.hrTask.findMany({
    where: {
      OR: [
        { name: { startsWith: VERIFY_TAG } },
        {
          name: 'Confirmation commande',
          rules: {
            some: {
              role: {
                OR: [
                  { slug: { startsWith: 'pipe-agent-' } },
                  { slug: { startsWith: VERIFY_TAG } },
                ],
              },
            },
          },
        },
      ],
    },
    select: { id: true, name: true },
  })

  const fulfillmentConfigs =
    channelIds.length > 0
      ? await prisma.fulfillmentConfig.findMany({
          where: { channelIntegrationId: { in: channelIds } },
          select: { id: true, channelIntegrationId: true, name: true },
        })
      : []

  const universalOrders =
    channelIds.length > 0
      ? await prisma.universalOrder.findMany({
          where: { channelIntegrationId: { in: channelIds } },
          select: { id: true, sourceOrderId: true },
        })
      : []

  const uoIds = universalOrders.map((u) => u.id)
  const packPick =
    uoIds.length > 0
      ? await prisma.packPickOrder.findMany({
          where: { universalOrderId: { in: uoIds } },
          select: { id: true, universalOrderId: true },
        })
      : []
  const movements =
    uoIds.length > 0
      ? await prisma.inventoryMovement.findMany({
          where: { universalOrderId: { in: uoIds } },
          select: { id: true, movementType: true, universalOrderId: true },
        })
      : []
  const hrEarnings =
    uoIds.length > 0
      ? await prisma.hrTaskEarning.findMany({
          where: { universalOrderId: { in: uoIds } },
          select: { id: true, universalOrderId: true },
        })
      : []

  const idempotency =
    websiteIds.length > 0
      ? await prisma.storefrontCheckoutIdempotency.findMany({
          where: { websiteId: { in: websiteIds } },
          select: { id: true, websiteId: true, idempotencyKey: true },
        })
      : []

  const itemMovements =
    inventoryItemIds.length > 0
      ? await prisma.inventoryMovement.findMany({
          where: { inventoryItemId: { in: inventoryItemIds } },
          select: { id: true, inventoryItemId: true, movementType: true },
        })
      : []

  return {
    inventoryItems,
    inventoryLevels,
    itemMovements,
    channelProductMappings,
    pipelineMappingOrphans,
    storefrontProducts,
    websites,
    channelIntegrations: channels,
    manualCodOrders,
    codOrderConfirmations: codConfirmations,
    warehouses,
    users,
    roles,
    hrTasks,
    fulfillmentConfigs,
    universalOrders,
    packPickOrders: packPick,
    inventoryMovements: movements,
    hrTaskEarnings: hrEarnings,
    storefrontCheckoutIdempotency: idempotency,
  }
}

export async function deleteVerifyOrphans(
  prisma: PrismaClient,
  orphans: Awaited<ReturnType<typeof collectVerifyOrphans>>,
): Promise<VerifyCleanupReport> {
  const tracker = new VerifyRunTracker()
  for (const row of orphans.websites) tracker.trackWebsite(row.id)
  for (const row of orphans.channelIntegrations) tracker.trackChannel(row.id)
  for (const row of orphans.channelIntegrations) {
    if (row.shopDomain) tracker.trackShopDomain(row.shopDomain)
  }
  for (const row of orphans.warehouses) tracker.trackWarehouse(row.id)
  for (const row of orphans.inventoryItems) tracker.trackInventoryItem(row.id)
  for (const row of orphans.storefrontProducts) tracker.trackStorefrontProduct(row.id)
  for (const row of orphans.users) tracker.trackUser(row.id)
  for (const row of orphans.roles) tracker.trackRole(row.id)
  for (const row of orphans.hrTasks) tracker.trackHrTask(row.id)
  for (const row of orphans.universalOrders) tracker.trackUniversalOrder(row.id)
  return tracker.cleanup(prisma)
}
