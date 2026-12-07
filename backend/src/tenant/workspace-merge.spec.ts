import {
  AppConnectionStatus,
  MembershipRole,
  OrderStatus,
  PrismaClient,
} from '@prisma/client'

import { isWebhooksPaused } from '../apps/core/webhook-pause'
import { WebhookWorker } from '../apps/core/webhook-worker'
import { isTenantArchived } from '../common/tenant/tenant-archive'

import { mergeWorkspaces } from './workspace-merge'

describe('mergeWorkspaces (e2e against local test Postgres)', () => {
  let prisma: PrismaClient
  const createdTenantIds: string[] = []
  const createdUserIds: string[] = []

  beforeAll(() => {
    prisma = new PrismaClient()
  })

  afterAll(async () => {
    if (createdTenantIds.length) {
      await prisma.auditLog.deleteMany({ where: { tenantId: { in: createdTenantIds } } }).catch(() => {})
      await prisma.tenant.deleteMany({ where: { id: { in: createdTenantIds } } }).catch(() => {})
    }
    if (createdUserIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {})
    }
    await prisma.$disconnect()
  })

  async function seedUser(tag: string, overrides?: { phone?: string; email?: string }) {
    const u = await prisma.user.create({
      data: {
        fullName: `User ${tag}`,
        email: overrides?.email ?? `${tag}@merge.test`,
        phone: overrides?.phone ?? null,
        passwordHash: 'not-used-in-test',
        status: 'ACTIVE',
      },
    })
    createdUserIds.push(u.id)
    return u
  }

  it('refuses merge when workspaces do not share an active OWNER user', async () => {
    const stamp = `${Date.now()}-diff`
    const owner1 = await seedUser(`o1-${stamp}`)
    const owner2 = await seedUser(`o2-${stamp}`)
    const t1 = await prisma.tenant.create({ data: { name: 'T1', slug: `m-t1-${stamp}` } })
    const t2 = await prisma.tenant.create({ data: { name: 'T2', slug: `m-t2-${stamp}` } })
    createdTenantIds.push(t1.id, t2.id)

    await prisma.membership.createMany({
      data: [
        { userId: owner1.id, tenantId: t1.id, role: MembershipRole.OWNER },
        { userId: owner2.id, tenantId: t2.id, role: MembershipRole.OWNER },
      ],
    })

    await expect(
      mergeWorkspaces(prisma, { fromSlug: t2.slug, intoSlug: t1.slug, apply: false }),
    ).rejects.toThrow(/same active OWNER/)
  })

  it('reports duplicate SKUs in dry-run and blocks --apply without merging silently', async () => {
    const stamp = `${Date.now()}-sku`
    const owner = await seedUser(`owner-${stamp}`)
    const into = await prisma.tenant.create({ data: { name: 'Into Co', slug: `into-${stamp}` } })
    const from = await prisma.tenant.create({ data: { name: 'From Co', slug: `from-${stamp}` } })
    createdTenantIds.push(into.id, from.id)

    await prisma.membership.createMany({
      data: [
        { userId: owner.id, tenantId: into.id, role: MembershipRole.OWNER },
        { userId: owner.id, tenantId: from.id, role: MembershipRole.OWNER },
      ],
    })

    const pInto = await prisma.product.create({ data: { tenantId: into.id, title: 'Target Tee' } })
    const pFrom = await prisma.product.create({ data: { tenantId: from.id, title: 'Source Tee' } })
    await prisma.variant.create({ data: { tenantId: into.id, productId: pInto.id, sku: 'DUP-SKU-1', title: 'M' } })
    await prisma.variant.create({ data: { tenantId: from.id, productId: pFrom.id, sku: 'DUP-SKU-1', title: 'M' } })

    const dry = await mergeWorkspaces(prisma, { fromSlug: from.slug, intoSlug: into.slug })
    expect(dry.mode).toBe('DRY_RUN')
    expect(dry.duplicateSkus).toHaveLength(1)
    expect(dry.duplicateSkus[0]?.sku).toBe('DUP-SKU-1')
    expect(dry.blockedReasons.length).toBeGreaterThan(0)

    await expect(
      mergeWorkspaces(prisma, { fromSlug: from.slug, intoSlug: into.slug, apply: true }),
    ).rejects.toThrow(/duplicate SKU/)
  })

  it('moves boutiques, Shopify connections, orders, stock, merges members & finance employees, and archives source', async () => {
    const stamp = `${Date.now()}-full`
    const owner = await seedUser(`owner-${stamp}`, { phone: '+21699111222' })
    const sharedStaff = await seedUser(`shared-${stamp}`, {
      email: `shared-${stamp}@merge.test`,
      phone: '+21622333444',
    })
    const brandOnlyAgent = await seedUser(`agent-${stamp}`, { phone: '+21655666777' })
    const fromOnlyFinUser = await seedUser(`finonly-${stamp}`, { phone: '+21644888999' })

    const into = await prisma.tenant.create({ data: { name: 'Main Company', slug: `main-${stamp}` } })
    const from = await prisma.tenant.create({ data: { name: 'Second Brand WS', slug: `sec-${stamp}` } })
    createdTenantIds.push(into.id, from.id)

    await prisma.membership.createMany({
      data: [
        { userId: owner.id, tenantId: into.id, role: MembershipRole.OWNER },
        { userId: owner.id, tenantId: from.id, role: MembershipRole.OWNER },
        // Shared member is TENANT_ADMIN in target, AGENT in source -> keeps TENANT_ADMIN in target!
        { userId: sharedStaff.id, tenantId: into.id, role: MembershipRole.TENANT_ADMIN },
        { userId: sharedStaff.id, tenantId: from.id, role: MembershipRole.AGENT },
        // Agent only in source -> moves to target restricted to moved brand ONLY!
        { userId: brandOnlyAgent.id, tenantId: from.id, role: MembershipRole.AGENT },
      ],
    })

    const boutiqueInto = await prisma.boutique.create({
      data: { tenantId: into.id, name: 'Brand Alpha', isDefault: true },
    })
    const boutiqueFrom = await prisma.boutique.create({
      data: { tenantId: from.id, name: 'Brand Beta', isDefault: true },
    })

    await prisma.salesChannel.create({
      data: { tenantId: into.id, boutiqueId: boutiqueInto.id, name: 'Manuel', integration: 'manual', isDefault: true },
    })
    await prisma.salesChannel.create({
      data: { tenantId: from.id, boutiqueId: boutiqueFrom.id, name: 'Manuel', integration: 'manual', isDefault: true },
    })

    const shopConn = await prisma.appConnection.create({
      data: {
        tenantId: from.id,
        name: 'Shopify Beta',
        provider: 'shopify',
        externalAccountId: `beta-${stamp}.myshopify.com`,
        status: AppConnectionStatus.CONNECTED,
        credentialsEnc: 'opaque-encrypted-token-preserved-verbatim',
      },
    })
    const shopChannel = await prisma.salesChannel.create({
      data: {
        tenantId: from.id,
        boutiqueId: boutiqueFrom.id,
        connectionId: shopConn.id,
        name: 'Shopify Beta',
        integration: 'shopify',
      },
    })

    const intoStage = await prisma.orderStage.create({
      data: {
        tenantId: into.id,
        name: 'En attente',
        color: '#2563eb',
        position: 1,
        globalStatus: OrderStatus.PENDING,
        isDefault: true,
      },
    })
    const fromStage = await prisma.orderStage.create({
      data: {
        tenantId: from.id,
        name: 'En attente src',
        color: '#2563eb',
        position: 1,
        globalStatus: OrderStatus.PENDING,
        isDefault: true,
      },
    })

    const movedOrder = await prisma.order.create({
      data: {
        tenantId: from.id,
        boutiqueId: boutiqueFrom.id,
        salesChannelId: shopChannel.id,
        connectionId: shopConn.id,
        stageId: fromStage.id,
        source: 'shopify',
        externalId: `ext-${stamp}`,
        externalNumber: '#9001',
        customerName: 'Test Client',
        customerPhone: '20123456',
        lines: [],
        total: 89,
      },
    })

    const whInto = await prisma.warehouse.create({
      data: { tenantId: into.id, name: 'Main WH', code: 'MAIN', isDefault: true },
    })
    const whFrom = await prisma.warehouse.create({
      data: { tenantId: from.id, name: 'Beta WH', code: 'MAIN', isDefault: true },
    })
    const zoneFrom = await prisma.warehouseZone.create({
      data: { tenantId: from.id, warehouseId: whFrom.id, name: 'Stockage', type: 'STORAGE' },
    })
    const locFrom = await prisma.warehouseLocation.create({
      data: { tenantId: from.id, warehouseId: whFrom.id, zoneId: zoneFrom.id, code: 'A-01-01-01' },
    })
    expect(whInto.id).toBeDefined()

    const prodFrom = await prisma.product.create({
      data: { tenantId: from.id, title: 'Beta Hoodie' },
    })
    const varFrom = await prisma.variant.create({
      data: { tenantId: from.id, productId: prodFrom.id, sku: `BETA-${stamp}`, title: 'L', price: 79 },
    })
    await prisma.inventoryLevel.create({
      data: { variantId: varFrom.id, warehouseId: whFrom.id, locationId: locFrom.id, onHand: 15, reserved: 0 },
    })

    // Finance employees: sharedStaff exists in BOTH workspaces -> merged by phone/userId!
    const intoFinShared = await prisma.financeEmployee.create({
      data: {
        tenantId: into.id,
        userId: sharedStaff.id,
        fullName: 'Shared Staff Target',
        monthlySalaryMillimes: 1_000_000,
        startDate: new Date('2026-01-01'),
      },
    })
    const fromFinShared = await prisma.financeEmployee.create({
      data: {
        tenantId: from.id,
        userId: sharedStaff.id,
        fullName: 'Shared Staff Source',
        monthlySalaryMillimes: 900_000,
        startDate: new Date('2026-02-01'),
      },
    })
    const advanceOnDuplicate = await prisma.financeSalaryAdvance.create({
      data: {
        tenantId: from.id,
        employeeId: fromFinShared.id,
        date: new Date('2026-03-10'),
        amountMillimes: 150_000,
      },
    })
    const fromFinUnique = await prisma.financeEmployee.create({
      data: {
        tenantId: from.id,
        userId: fromOnlyFinUser.id,
        fullName: 'Source Only Fin Employee',
        monthlySalaryMillimes: 750_000,
        startDate: new Date('2026-03-01'),
      },
    })

    // Dry-run first: zero mutations.
    const dry = await mergeWorkspaces(prisma, { fromSlug: from.slug, intoSlug: into.slug })
    expect(dry.mode).toBe('DRY_RUN')
    expect(dry.counts.ordersToMove).toBe(1)
    expect(dry.counts.inventoryUnitsOnHandToMove).toBe(15)
    expect((await prisma.boutique.findUnique({ where: { id: boutiqueFrom.id } }))?.tenantId).toBe(from.id)

    // Apply merge!
    const applied = await mergeWorkspaces(prisma, {
      fromSlug: from.slug,
      intoSlug: into.slug,
      apply: true,
    })
    expect(applied.mode).toBe('APPLIED')
    expect(applied.sourceArchivedAt).toBeTruthy()

    // Boutique, Shopify connection (with untouched id & credentialsEnc), order, product & stock moved.
    const movedBoutique = await prisma.boutique.findUnique({ where: { id: boutiqueFrom.id } })
    expect(movedBoutique?.tenantId).toBe(into.id)
    expect(movedBoutique?.isDefault).toBe(false)

    const movedConn = await prisma.appConnection.findUnique({ where: { id: shopConn.id } })
    expect(movedConn?.tenantId).toBe(into.id)
    expect(movedConn?.credentialsEnc).toBe('opaque-encrypted-token-preserved-verbatim')

    const reloadedOrder = await prisma.order.findUnique({ where: { id: movedOrder.id } })
    expect(reloadedOrder?.tenantId).toBe(into.id)
    expect(reloadedOrder?.boutiqueId).toBe(boutiqueFrom.id)
    expect(reloadedOrder?.stageId).toBe(intoStage.id)

    const reloadedVar = await prisma.variant.findUnique({ where: { id: varFrom.id } })
    expect(reloadedVar?.tenantId).toBe(into.id)

    // Members merged properly.
    const sharedTargetMem = await prisma.membership.findUnique({
      where: { userId_tenantId: { userId: sharedStaff.id, tenantId: into.id } },
    })
    expect(sharedTargetMem?.role).toBe(MembershipRole.TENANT_ADMIN)

    const agentTargetMem = await prisma.membership.findUnique({
      where: { userId_tenantId: { userId: brandOnlyAgent.id, tenantId: into.id } },
      include: { storeAccess: true },
    })
    expect(agentTargetMem?.role).toBe(MembershipRole.AGENT)
    expect(agentTargetMem?.restrictStores).toBe(true)
    expect(agentTargetMem?.storeAccess.map((s) => s.boutiqueId)).toEqual([boutiqueFrom.id])

    // Finance employees merged properly.
    const reloadedAdvance = await prisma.financeSalaryAdvance.findUnique({
      where: { id: advanceOnDuplicate.id },
    })
    expect(reloadedAdvance?.tenantId).toBe(into.id)
    expect(reloadedAdvance?.employeeId).toBe(intoFinShared.id)

    const archivedDupFin = await prisma.financeEmployee.findUnique({ where: { id: fromFinShared.id } })
    expect(archivedDupFin?.deletedAt).not.toBeNull()

    const movedUniqueFin = await prisma.financeEmployee.findUnique({ where: { id: fromFinUnique.id } })
    expect(movedUniqueFin?.tenantId).toBe(into.id)

    // Source workspace archived, NOT deleted, and no active memberships remain on source.
    const reloadedFrom = await prisma.tenant.findUnique({ where: { id: from.id } })
    expect(reloadedFrom).not.toBeNull()
    expect(isTenantArchived(reloadedFrom?.appearanceDefaults)).toBe(true)
    expect(await prisma.membership.count({ where: { tenantId: from.id, disabledAt: null } })).toBe(0)
  })

  it('moves each store connection by tenantId only, with its receipts, mappings and requests; webhooks paused then resumed; diagnose reported', async () => {
    const stamp = `${Date.now()}-conn`
    const owner = await seedUser(`owner-${stamp}`)
    const into = await prisma.tenant.create({ data: { name: 'Group', slug: `grp-${stamp}` } })
    const from = await prisma.tenant.create({ data: { name: 'Brand WS', slug: `bws-${stamp}` } })
    createdTenantIds.push(into.id, from.id)
    await prisma.membership.createMany({
      data: [
        { userId: owner.id, tenantId: into.id, role: MembershipRole.OWNER },
        { userId: owner.id, tenantId: from.id, role: MembershipRole.OWNER },
      ],
    })

    const store = (key: string, createdAt: Date) =>
      prisma.appConnection.create({
        data: {
          tenantId: from.id,
          name: `Store ${key}`,
          provider: 'shopify',
          externalAccountId: `${key}-${stamp}.myshopify.com`,
          status: AppConnectionStatus.CONNECTED,
          credentialsEnc: `opaque-${key}`,
          settings: { stockPush: { enabled: true } },
          createdAt,
        },
      })
    const s1 = await store('s1', new Date(Date.now() - 60_000))
    const s2 = await store('s2', new Date())
    const product = await prisma.product.create({ data: { tenantId: from.id, title: 'Sérum' } })
    const variant = await prisma.variant.create({
      data: { tenantId: from.id, productId: product.id, sku: `SER-${stamp}`, title: '30 ml' },
    })
    for (const s of [s1, s2]) {
      await prisma.channelProduct.create({ data: { connectionId: s.id, externalProductId: `p-${s.id}`, productId: product.id } })
      await prisma.productMapping.create({
        data: { connectionId: s.id, externalVariantId: `v-${s.id}`, variantId: variant.id, inventoryItemId: `i-${s.id}` },
      })
    }
    const receipt = (connectionId: string, tag: string, status: 'PENDING' | 'PROCESSING' | 'DONE', startedAgoMs?: number) =>
      prisma.webhookReceipt.create({
        data: {
          connectionId,
          eventId: `${tag}-${stamp}`,
          topic: 'orders/create',
          payload: { id: tag },
          status,
          processingStartedAt: startedAgoMs === undefined ? null : new Date(Date.now() - startedAgoMs),
        },
      })
    const pending = await receipt(s1.id, 'pending', 'PENDING')
    await receipt(s1.id, 'done', 'DONE')
    // A receipt stuck by a dead worker (> 2 min) does not hold the merge: reclaimed after the move.
    await receipt(s2.id, 'stuck', 'PROCESSING', 10 * 60_000)
    await prisma.connectionRequest.create({
      data: {
        tenantId: from.id,
        provider: 'shopify',
        externalAccountId: s1.externalAccountId,
        status: 'COMPLETED',
        requestedById: owner.id,
        connectionId: s1.id,
      },
    })
    // The target had asked for store 2 (refused there as « connected elsewhere »): closed by the merge, not a blocker.
    const targetRequest = await prisma.connectionRequest.create({
      data: { tenantId: into.id, provider: 'shopify', externalAccountId: s2.externalAccountId, status: 'REQUESTED', requestedById: owner.id },
    })

    const dry = await mergeWorkspaces(prisma, { fromSlug: from.slug, intoSlug: into.slug })
    expect(dry.blockedReasons).toEqual([])
    expect(dry.connectionDiagnostics).toBeNull()
    const plan1 = dry.counts.appConnectionsToMove.find((c) => c.id === s1.id)!
    expect(plan1).toMatchObject({
      webhookPath: `/webhooks/shopify/${s1.id}`,
      receipts: { pending: 1, processing: 0, done: 1, failed: 0, dead: 0 },
      productMappings: 1,
      channelProducts: 1,
      connectionRequests: 1,
    })
    expect(dry.counts.targetRequestsToClose.map((r) => r.id)).toEqual([targetRequest.id])

    // A receipt being processed right now holds the merge until it finishes; nothing moves if it never does.
    const inFlight = await receipt(s1.id, 'inflight', 'PROCESSING', 0)
    await expect(
      mergeWorkspaces(prisma, { fromSlug: from.slug, intoSlug: into.slug, apply: true, drainTimeoutMs: 200, drainPollMs: 50 }),
    ).rejects.toThrow(/still being processed/)
    expect((await prisma.appConnection.findUniqueOrThrow({ where: { id: s1.id } })).tenantId).toBe(from.id)
    expect(isWebhooksPaused((await prisma.appConnection.findUniqueOrThrow({ where: { id: s1.id } })).settings)).toBe(false)

    let pausedWhileWaiting: boolean | null = null
    let claimedWhilePaused: unknown = 'not-checked'
    const worker = new WebhookWorker(prisma as never, {} as never, {} as never, {} as never, {} as never)
    setTimeout(() => {
      void (async () => {
        const conn = await prisma.appConnection.findUniqueOrThrow({ where: { id: s1.id } })
        pausedWhileWaiting = isWebhooksPaused(conn.settings)
        claimedWhilePaused = await worker.claimOne([from.id, into.id])
        await prisma.webhookReceipt.update({ where: { id: inFlight.id }, data: { status: 'DONE', processingStartedAt: null } })
      })()
    }, 150)

    const diagnosed: Array<{ id: string; tenantId: string; paused: boolean }> = []
    const applied = await mergeWorkspaces(prisma, {
      fromSlug: from.slug,
      intoSlug: into.slug,
      apply: true,
      drainPollMs: 50,
      diagnose: async (connectionId) => {
        const conn = await prisma.appConnection.findUniqueOrThrow({ where: { id: connectionId } })
        diagnosed.push({ id: connectionId, tenantId: conn.tenantId, paused: isWebhooksPaused(conn.settings) })
        if (connectionId === s2.id) throw new Error('Shopify unreachable')
        return { checks: [{ name: 'Abonnements Shopify', ok: true, detail: `/webhooks/shopify/${connectionId}` }] }
      },
    })

    expect(pausedWhileWaiting).toBe(true)
    expect(claimedWhilePaused).toBeNull()
    expect(applied.webhookPause?.waitedForInFlightMs).toBeGreaterThanOrEqual(100)
    expect(diagnosed).toEqual([
      { id: s1.id, tenantId: into.id, paused: false },
      { id: s2.id, tenantId: into.id, paused: false },
    ])
    expect(applied.connectionDiagnostics).toEqual([
      expect.objectContaining({ connectionId: s1.id, ok: true, error: null }),
      expect.objectContaining({ connectionId: s2.id, ok: false, error: 'Shopify unreachable' }),
    ])

    for (const s of [s1, s2]) {
      const moved = await prisma.appConnection.findUniqueOrThrow({ where: { id: s.id } })
      expect(moved.tenantId).toBe(into.id)
      expect(moved.credentialsEnc).toBe(s.credentialsEnc)
      expect(moved.settings).toEqual({ stockPush: { enabled: true } })
      expect(await prisma.productMapping.count({ where: { connectionId: s.id, variantId: variant.id } })).toBe(1)
      expect(await prisma.channelProduct.count({ where: { connectionId: s.id, productId: product.id } })).toBe(1)
    }
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: variant.id } })).tenantId).toBe(into.id)
    expect((await prisma.connectionRequest.findFirstOrThrow({ where: { connectionId: s1.id } })).tenantId).toBe(into.id)
    expect((await prisma.connectionRequest.findUniqueOrThrow({ where: { id: targetRequest.id } })).status).toBe('CANCELLED')

    // The receipt received before the move is processed in the new workspace.
    const claimed = await worker.claimOne([into.id])
    expect(claimed).toMatchObject({ id: pending.id, connectionId: s1.id, tenantId: into.id })
    expect(await worker.claimOne([from.id])).toBeNull()
  })
})
