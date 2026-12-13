import { MembershipRole, OrderStatus, Prisma, type PrismaClient } from '@prisma/client'

import {
  countPausedConnections,
  pauseConnectionWebhooks,
  resumeConnectionWebhooks,
} from '../apps/core/webhook-pause'
import { isTenantArchived, withTenantArchiveMeta } from '../common/tenant/tenant-archive'
import { normalizeTunisianPhone } from '../common/tn-phone'
import { excludeKitMarkerBarcodes } from '../inventory/kit-shopify-marker'
import {
  estimateMergeDuration,
  formatDurationMs,
  type MergeStepEstimate,
} from './workspace-merge-estimate'

export type DuplicateSkuReportItem = {
  sku: string
  sourceVariantId: string
  sourceProductId: string
  sourceProductTitle: string
  sourceOnHand: number
  targetVariantId: string
  targetProductId: string
  targetProductTitle: string
  targetOnHand: number
}

export type MemberMergePlanItem = {
  userId: string
  fullName: string
  email: string | null
  phone: string | null
  sourceRole: MembershipRole
  targetRole: MembershipRole
  action: 'keep_target_role' | 'move_restricted_to_moved_brands' | 'move_admin_all_brands'
  restrictedToMovedBoutiqueIds: string[] | null
}

export type FinanceEmployeeMergePlanItem = {
  sourceEmployeeId: string
  sourceFullName: string
  action: 'merge_into_existing' | 'move_to_target'
  matchedBy: 'userId' | 'phone' | 'email' | null
  targetEmployeeId: string | null
  targetFullName: string | null
}

/** One store connection moving with the workspace: same id, credentials, webhook URL and HMAC secret. */
export type ConnectionMovePlanItem = {
  id: string
  provider: string
  externalAccountId: string
  status: string
  /** Unchanged by the merge (the id stays): no reinstall, no new webhook subscription. */
  webhookPath: string
  /** Receipts follow the connection (they carry connectionId only; the tenant is read when processed). */
  receipts: { pending: number; processing: number; done: number; failed: number; dead: number }
  productMappings: number
  channelProducts: number
  connectionRequests: number
}

export type ConnectionDiagnoseResult = {
  checks: Array<{ name: string; ok: boolean; detail: string }>
}

export type ConnectionDiagnoseReportItem = {
  connectionId: string
  externalAccountId: string
  ok: boolean
  checks: Array<{ name: string; ok: boolean; detail: string }>
  error: string | null
}

export type MergeWorkspacesInput = {
  fromSlug: string
  intoSlug: string
  apply?: boolean
  /** Webhook diagnose of one moved connection, run after the move (CLI: WebhookDiagnoseService). */
  diagnose?: (connectionId: string) => Promise<ConnectionDiagnoseResult>
  /** Max wait for receipts already being processed when the pause starts (default 120 s). */
  drainTimeoutMs?: number
  drainPollMs?: number
  /**
   * When the dry-run estimate exceeds 60 s, apply runs as separate resumable transactions.
   * Pass the id of the first incomplete step to resume (from the checkpoint / previous report).
   */
  resumeFromStep?: string | null
}

export type WorkspaceMergeReport = {
  mode: 'DRY_RUN' | 'APPLIED'
  blockedReasons: string[]
  sharedOwners: Array<{ userId: string; fullName: string; email: string | null; phone: string | null }>
  from: { id: string; slug: string; name: string }
  into: { id: string; slug: string; name: string }
  counts: {
    boutiquesToMove: Array<{ id: string; name: string }>
    salesChannelsToMove: Array<{ id: string; name: string; integration: string; archiveSystemChannel: boolean }>
    appConnectionsToMove: ConnectionMovePlanItem[]
    connectionRequestsToMove: number
    /** Active requests of the target for a store that arrives CONNECTED with the merge (closed as CANCELLED). */
    targetRequestsToClose: Array<{ id: string; externalAccountId: string; status: string }>
    carrierAccountsToMove: number
    ordersToMove: number
    productsToMove: number
    variantsToMove: number
    warehousesToMove: Array<{ id: string; name: string; oldCode: string | null; newCode: string | null }>
    inventoryUnitsOnHandToMove: number
    stockLayersToMove: number
    inventoryMovementsToMove: number
    expensesToMove: number
  }
  duplicateSkus: DuplicateSkuReportItem[]
  duplicateVariantBarcodes: string[]
  members: MemberMergePlanItem[]
  financeEmployees: FinanceEmployeeMergePlanItem[]
  sourceArchivedAt: string | null
  /** Set on --apply when store connections moved: their webhook processing was paused during the move. */
  webhookPause: { pausedAt: string; resumedAt: string; waitedForInFlightMs: number } | null
  /** Set on --apply: webhook diagnose of every moved connection (null in dry-run). */
  connectionDiagnostics: ConnectionDiagnoseReportItem[] | null
  /** Dry-run (and apply) duration estimate from row counts. */
  durationEstimate: {
    steps: MergeStepEstimate[]
    totalEstimatedMs: number
    recommendResumableSteps: boolean
    /** When apply used separate transactions because the estimate was over 60 s. */
    usedResumableSteps: boolean
    completedSteps: string[]
  }
}

function normEmail(v: string | null | undefined): string | null {
  const s = v?.trim().toLowerCase() ?? ''
  if (!s || s.endsWith('@staff.local')) return null
  return s
}

function normPhone(v: string | null | undefined): string | null {
  const raw = v?.trim() ?? ''
  if (!raw) return null
  return normalizeTunisianPhone(raw) ?? (raw.replace(/\D/g, '') || null)
}

function dedupeCode(code: string, suffix: string, taken: Set<string>): string {
  if (!taken.has(code)) {
    taken.add(code)
    return code
  }
  let candidate = `${code}-${suffix}`
  let i = 2
  while (taken.has(candidate)) {
    candidate = `${code}-${suffix}-${i}`
    i += 1
  }
  taken.add(candidate)
  return candidate
}

export async function mergeWorkspaces(
  prisma: PrismaClient,
  input: MergeWorkspacesInput,
): Promise<WorkspaceMergeReport> {
  const apply = input.apply === true
  const fromSlug = input.fromSlug.trim().toLowerCase()
  const intoSlug = input.intoSlug.trim().toLowerCase()

  if (!fromSlug || !intoSlug) {
    throw new Error('Both --from=<slug> and --into=<slug> are required.')
  }
  if (fromSlug === intoSlug) {
    throw new Error(`Source and target workspace slugs must differ (got "${fromSlug}").`)
  }

  const [fromTenant, intoTenant] = await Promise.all([
    prisma.tenant.findUnique({ where: { slug: fromSlug } }),
    prisma.tenant.findUnique({ where: { slug: intoSlug } }),
  ])
  if (!fromTenant) throw new Error(`Source workspace "${fromSlug}" not found.`)
  if (!intoTenant) throw new Error(`Target workspace "${intoSlug}" not found.`)

  if (isTenantArchived(fromTenant.appearanceDefaults)) {
    throw new Error(`Source workspace "${fromSlug}" is already archived.`)
  }
  if (isTenantArchived(intoTenant.appearanceDefaults)) {
    throw new Error(`Target workspace "${intoSlug}" is archived and cannot receive a merge.`)
  }

  const [fromMemberships, intoMemberships] = await Promise.all([
    prisma.membership.findMany({
      where: { tenantId: fromTenant.id, disabledAt: null },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.membership.findMany({
      where: { tenantId: intoTenant.id },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  const intoOwners = new Set(
    intoMemberships
      .filter((m) => m.disabledAt === null && m.role === MembershipRole.OWNER)
      .map((m) => m.userId),
  )
  const sharedOwners = fromMemberships
    .filter((m) => m.role === MembershipRole.OWNER && intoOwners.has(m.userId))
    .map((m) => ({
      userId: m.userId,
      fullName: m.user.fullName ?? '',
      email: m.user.email,
      phone: m.user.phone,
    }))

  if (sharedOwners.length === 0) {
    throw new Error(
      `Refusing merge: "${fromSlug}" and "${intoSlug}" do not share the same active OWNER user.`,
    )
  }

  const [
    fromBoutiques,
    fromChannels,
    fromConnections,
    fromCarriers,
    ordersToMove,
    fromProducts,
    fromVariants,
    intoVariants,
    fromBarcodes,
    intoBarcodes,
    fromWarehouses,
    intoWarehouses,
    stockLayersToMove,
    inventoryMovementsToMove,
    expensesToMove,
    fromFinanceEmps,
    intoFinanceEmps,
  ] = await Promise.all([
    prisma.boutique.findMany({
      where: { tenantId: fromTenant.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true },
    }),
    prisma.salesChannel.findMany({
      where: { tenantId: fromTenant.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, integration: true, archivedAt: true },
    }),
    prisma.appConnection.findMany({
      where: { tenantId: fromTenant.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true, provider: true, externalAccountId: true, status: true },
    }),
    prisma.carrierAccount.count({ where: { tenantId: fromTenant.id } }),
    prisma.order.count({ where: { tenantId: fromTenant.id } }),
    prisma.product.count({ where: { tenantId: fromTenant.id } }),
    prisma.variant.findMany({
      where: { tenantId: fromTenant.id },
      select: {
        id: true,
        sku: true,
        productId: true,
        product: { select: { title: true } },
        levels: { select: { onHand: true } },
      },
    }),
    prisma.variant.findMany({
      where: { tenantId: intoTenant.id },
      select: {
        id: true,
        sku: true,
        productId: true,
        product: { select: { title: true } },
        levels: { select: { onHand: true } },
      },
    }),
    prisma.variantBarcode.findMany({
      where: excludeKitMarkerBarcodes({ tenantId: fromTenant.id }),
      select: { value: true },
    }),
    prisma.variantBarcode.findMany({
      where: excludeKitMarkerBarcodes({ tenantId: intoTenant.id }),
      select: { value: true },
    }),
    prisma.warehouse.findMany({
      where: { tenantId: fromTenant.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, code: true },
    }),
    prisma.warehouse.findMany({
      where: { tenantId: intoTenant.id },
      select: { code: true },
    }),
    prisma.stockLayer.count({ where: { tenantId: fromTenant.id } }),
    prisma.inventoryMovement.count({ where: { tenantId: fromTenant.id } }),
    prisma.financeExpense.count({ where: { tenantId: fromTenant.id, deletedAt: null } }),
    prisma.financeEmployee.findMany({
      where: { tenantId: fromTenant.id, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.financeEmployee.findMany({
      where: { tenantId: intoTenant.id, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  // Duplicate SKU detection (exact non-empty trimmed SKU match, reported & never merged silently).
  const intoBySku = new Map<string, (typeof intoVariants)[number]>()
  for (const v of intoVariants) {
    const sku = v.sku?.trim() ?? ''
    if (sku) intoBySku.set(sku, v)
  }
  const duplicateSkus: DuplicateSkuReportItem[] = []
  for (const v of fromVariants) {
    const sku = v.sku?.trim() ?? ''
    if (!sku) continue
    const hit = intoBySku.get(sku)
    if (hit) {
      duplicateSkus.push({
        sku,
        sourceVariantId: v.id,
        sourceProductId: v.productId,
        sourceProductTitle: v.product.title,
        sourceOnHand: v.levels.reduce((s, l) => s + l.onHand, 0),
        targetVariantId: hit.id,
        targetProductId: hit.productId,
        targetProductTitle: hit.product.title,
        targetOnHand: hit.levels.reduce((s, l) => s + l.onHand, 0),
      })
    }
  }

  const intoBarcodeSet = new Set(intoBarcodes.map((b) => b.value))
  const duplicateVariantBarcodes = fromBarcodes
    .map((b) => b.value)
    .filter((val) => intoBarcodeSet.has(val))

  const takenWarehouseCodes = new Set(
    intoWarehouses.map((w) => w.code).filter((c): c is string => Boolean(c)),
  )
  const warehousePlan = fromWarehouses.map((w) => ({
    id: w.id,
    name: w.name,
    oldCode: w.code,
    newCode: w.code
      ? dedupeCode(w.code, fromTenant.slug.toUpperCase().slice(0, 8), takenWarehouseCodes)
      : null,
  }))

  const inventoryUnitsOnHandToMove = fromVariants.reduce(
    (sum, v) => sum + v.levels.reduce((s, l) => s + l.onHand, 0),
    0,
  )

  // Member merge plan.
  const movedBoutiqueIds = fromBoutiques.map((b) => b.id)
  const intoMembershipByUser = new Map(intoMemberships.map((m) => [m.userId, m]))
  const memberPlan: MemberMergePlanItem[] = fromMemberships.map((m) => {
    const existing = intoMembershipByUser.get(m.userId)
    if (existing && existing.disabledAt === null) {
      return {
        userId: m.userId,
        fullName: m.user.fullName ?? '',
        email: m.user.email,
        phone: m.user.phone,
        sourceRole: m.role,
        targetRole: existing.role,
        action: 'keep_target_role',
        restrictedToMovedBoutiqueIds: existing.restrictStores ? movedBoutiqueIds : null,
      }
    }
    const isAdmin = m.role === MembershipRole.OWNER || m.role === MembershipRole.TENANT_ADMIN
    return {
      userId: m.userId,
      fullName: m.user.fullName ?? '',
      email: m.user.email,
      phone: m.user.phone,
      sourceRole: m.role,
      targetRole: m.role,
      action: isAdmin ? 'move_admin_all_brands' : 'move_restricted_to_moved_brands',
      restrictedToMovedBoutiqueIds: isAdmin ? null : movedBoutiqueIds,
    }
  })

  // Finance employee merge plan (by userId, phone, or email on linked users).
  const finUserIds = [
    ...new Set(
      [...fromFinanceEmps, ...intoFinanceEmps]
        .map((e) => e.userId)
        .filter((id): id is string => Boolean(id)),
    ),
  ]
  const finUsers = finUserIds.length
    ? // tenant-scope-ignore: cross-workspace merge resolves phone/email for linked users across from+into
      await prisma.user.findMany({
        where: { id: { in: finUserIds } },
        select: { id: true, email: true, phone: true },
      })
    : []
  const finUserMap = new Map(finUsers.map((u) => [u.id, u]))

  const intoFinByUserId = new Map<string, (typeof intoFinanceEmps)[number]>()
  const intoFinByPhone = new Map<string, (typeof intoFinanceEmps)[number]>()
  const intoFinByEmail = new Map<string, (typeof intoFinanceEmps)[number]>()
  for (const emp of intoFinanceEmps) {
    if (emp.userId) {
      intoFinByUserId.set(emp.userId, emp)
      const u = finUserMap.get(emp.userId)
      const ph = normPhone(u?.phone)
      const em = normEmail(u?.email)
      if (ph && !intoFinByPhone.has(ph)) intoFinByPhone.set(ph, emp)
      if (em && !intoFinByEmail.has(em)) intoFinByEmail.set(em, emp)
    }
  }

  const financeEmployeePlan: FinanceEmployeeMergePlanItem[] = fromFinanceEmps.map((emp) => {
    const u = emp.userId ? finUserMap.get(emp.userId) : undefined
    const ph = normPhone(u?.phone)
    const em = normEmail(u?.email)

    if (emp.userId && intoFinByUserId.has(emp.userId)) {
      const target = intoFinByUserId.get(emp.userId)!
      return {
        sourceEmployeeId: emp.id,
        sourceFullName: emp.fullName,
        action: 'merge_into_existing',
        matchedBy: 'userId',
        targetEmployeeId: target.id,
        targetFullName: target.fullName,
      }
    }
    if (ph && intoFinByPhone.has(ph)) {
      const target = intoFinByPhone.get(ph)!
      return {
        sourceEmployeeId: emp.id,
        sourceFullName: emp.fullName,
        action: 'merge_into_existing',
        matchedBy: 'phone',
        targetEmployeeId: target.id,
        targetFullName: target.fullName,
      }
    }
    if (em && intoFinByEmail.has(em)) {
      const target = intoFinByEmail.get(em)!
      return {
        sourceEmployeeId: emp.id,
        sourceFullName: emp.fullName,
        action: 'merge_into_existing',
        matchedBy: 'email',
        targetEmployeeId: target.id,
        targetFullName: target.fullName,
      }
    }
    return {
      sourceEmployeeId: emp.id,
      sourceFullName: emp.fullName,
      action: 'move_to_target',
      matchedBy: null,
      targetEmployeeId: null,
      targetFullName: null,
    }
  })

  const connectionIds = fromConnections.map((c) => c.id)
  const [receiptGroups, mappingGroups, channelProductGroups, fromRequests, intoActiveRequests] = await Promise.all([
    prisma.webhookReceipt.groupBy({
      by: ['connectionId', 'status'],
      where: { connectionId: { in: connectionIds } },
      _count: { _all: true },
    }),
    prisma.productMapping.groupBy({
      by: ['connectionId'],
      where: { connectionId: { in: connectionIds } },
      _count: { _all: true },
    }),
    prisma.channelProduct.groupBy({
      by: ['connectionId'],
      where: { connectionId: { in: connectionIds } },
      _count: { _all: true },
    }),
    prisma.connectionRequest.findMany({
      where: { tenantId: fromTenant.id },
      select: { id: true, provider: true, externalAccountId: true, connectionId: true },
    }),
    prisma.connectionRequest.findMany({
      where: { tenantId: intoTenant.id, status: { in: [...ACTIVE_REQUEST_STATUSES] } },
      select: { id: true, provider: true, externalAccountId: true, status: true },
    }),
  ])
  const sameStore = (a: { provider: string; externalAccountId: string }, b: { provider: string; externalAccountId: string }) =>
    a.provider === b.provider && a.externalAccountId.trim().toLowerCase() === b.externalAccountId.trim().toLowerCase()
  const connectionPlan: ConnectionMovePlanItem[] = fromConnections.map((c) => {
    const receiptsOf = (status: string) =>
      receiptGroups.find((g) => g.connectionId === c.id && g.status === status)?._count._all ?? 0
    return {
      id: c.id,
      provider: c.provider,
      externalAccountId: c.externalAccountId,
      status: c.status,
      webhookPath: `/webhooks/${c.provider}/${c.id}`,
      receipts: {
        pending: receiptsOf('PENDING'),
        processing: receiptsOf('PROCESSING'),
        done: receiptsOf('DONE'),
        failed: receiptsOf('FAILED'),
        dead: receiptsOf('DEAD'),
      },
      productMappings: mappingGroups.find((g) => g.connectionId === c.id)?._count._all ?? 0,
      channelProducts: channelProductGroups.find((g) => g.connectionId === c.id)?._count._all ?? 0,
      connectionRequests: fromRequests.filter((r) => r.connectionId === c.id || sameStore(r, c)).length,
    }
  })
  const targetRequestsToClose = intoActiveRequests
    .filter((r) => fromConnections.some((c) => c.status === 'CONNECTED' && sameStore(r, c)))
    .map((r) => ({ id: r.id, externalAccountId: r.externalAccountId, status: r.status }))

  const blockedReasons: string[] = []
  if (duplicateSkus.length > 0) {
    blockedReasons.push(
      `${duplicateSkus.length} duplicate SKU(s) exist in both "${fromSlug}" and "${intoSlug}" (${duplicateSkus
        .map((d) => d.sku)
        .join(', ')}); duplicate SKUs are never merged silently.`,
    )
  }
  if (duplicateVariantBarcodes.length > 0) {
    blockedReasons.push(
      `${duplicateVariantBarcodes.length} duplicate VariantBarcode value(s) exist in both workspaces (${duplicateVariantBarcodes.join(', ')}).`,
    )
  }

  const baseReport: WorkspaceMergeReport = {
    mode: apply ? 'APPLIED' : 'DRY_RUN',
    blockedReasons,
    sharedOwners,
    from: { id: fromTenant.id, slug: fromTenant.slug, name: fromTenant.name },
    into: { id: intoTenant.id, slug: intoTenant.slug, name: intoTenant.name },
    counts: {
      boutiquesToMove: fromBoutiques,
      salesChannelsToMove: fromChannels.map((c) => ({
        id: c.id,
        name: c.name,
        integration: c.integration,
        archiveSystemChannel: c.integration === 'manual' || c.integration === 'pos',
      })),
      appConnectionsToMove: connectionPlan,
      connectionRequestsToMove: fromRequests.length,
      targetRequestsToClose,
      carrierAccountsToMove: fromCarriers,
      ordersToMove,
      productsToMove: fromProducts,
      variantsToMove: fromVariants.length,
      warehousesToMove: warehousePlan,
      inventoryUnitsOnHandToMove,
      stockLayersToMove,
      inventoryMovementsToMove,
      expensesToMove,
    },
    duplicateSkus,
    duplicateVariantBarcodes,
    members: memberPlan,
    financeEmployees: financeEmployeePlan,
    sourceArchivedAt: null,
    webhookPause: null,
    connectionDiagnostics: null,
    durationEstimate: (() => {
      const est = estimateMergeDuration({
        appConnections: connectionPlan.length,
        connectionRequests: fromRequests.length,
        boutiques: fromBoutiques.length,
        salesChannels: fromChannels.length,
        carriers: fromCarriers,
        products: fromProducts,
        variants: fromVariants.length,
        orders: ordersToMove,
        stockUnits: inventoryUnitsOnHandToMove,
        stockLayers: stockLayersToMove,
        movements: inventoryMovementsToMove,
        expenses: expensesToMove,
        members: memberPlan.length,
        financeEmployees: financeEmployeePlan.length,
        warehouses: warehousePlan.length,
      })
      return {
        steps: est.steps,
        totalEstimatedMs: est.totalEstimatedMs,
        recommendResumableSteps: est.recommendResumableSteps,
        usedResumableSteps: false,
        completedSteps: [] as string[],
      }
    })(),
  }

  if (!apply) {
    return baseReport
  }

  if (blockedReasons.length > 0) {
    throw new Error(`Cannot --apply workspace merge:\n- ${blockedReasons.join('\n- ')}`)
  }

  const now = new Date()
  const archivedAtIso = now.toISOString()
  const completedSteps: string[] = []

  // Resume: previous apply moved rows then died before archiving → source is empty but not archived.
  const [ordersLeft, boutiquesLeft, connectionsLeft, productsLeft] = await Promise.all([
    prisma.order.count({ where: { tenantId: fromTenant.id } }),
    prisma.boutique.count({ where: { tenantId: fromTenant.id } }),
    prisma.appConnection.count({ where: { tenantId: fromTenant.id } }),
    prisma.product.count({ where: { tenantId: fromTenant.id } }),
  ])
  const dataAlreadyMoved =
    ordersLeft === 0 && boutiquesLeft === 0 && connectionsLeft === 0 && productsLeft === 0

  const drainTimeoutMs = input.drainTimeoutMs ?? 120_000
  const drainPollMs = input.drainPollMs ?? 500
  const pausedAt = new Date()
  let waitedForInFlightMs = 0
  // Stop processing the moving connections' webhooks (Shopify still gets 200s, receipts still stored),
  // then wait for the receipts already being processed to finish. Always resumed, even if the merge fails.
  if (connectionIds.length) await pauseConnectionWebhooks(prisma, connectionIds, pausedAt)
  try {
    if (connectionIds.length) {
      waitedForInFlightMs = await waitForInFlightReceipts(prisma, connectionIds, drainTimeoutMs, drainPollMs)
    }
    completedSteps.push('pause_drain')

    if (!dataAlreadyMoved) {
      await prisma.$transaction(
        async (tx) => {
          // 0. Store connections: no receipt of theirs is being processed under the old workspace, and none
          //    can be claimed until the move commits (rows locked here, pause re-checked).
          if (connectionIds.length) await lockConnectionReceipts(tx, connectionIds)

          // 1. Carrier accounts (moved with isDefault=false so target keeps its default).
          await tx.carrierAccount.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id, isDefault: false },
          })
          await tx.carrierAssignmentRule.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.shippingTariff.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })

          // 2. Boutiques, SalesChannels, AppConnections (preserving credentialsEnc & IDs for Shopify webhooks).
          await tx.boutique.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id, isDefault: false },
          })
          await tx.appConnection.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.connectionRequest.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          if (targetRequestsToClose.length) {
            await tx.connectionRequest.updateMany({
              where: { tenantId: intoTenant.id, id: { in: targetRequestsToClose.map((r) => r.id) } },
              data: { status: 'CANCELLED', cancelledAt: now },
            })
          }

          // Map incomingStageId and Order.stageId to target's stages by globalStatus.
          const [fromStages, intoStages] = await Promise.all([
            tx.orderStage.findMany({
              where: { tenantId: fromTenant.id },
              select: { id: true, globalStatus: true },
            }),
            tx.orderStage.findMany({
              where: { tenantId: intoTenant.id },
              orderBy: [{ isDefault: 'desc' }, { position: 'asc' }],
              select: { id: true, globalStatus: true },
            }),
          ])
          const intoStageByStatus = new Map<OrderStatus, string>()
          for (const s of intoStages) {
            if (!intoStageByStatus.has(s.globalStatus)) {
              intoStageByStatus.set(s.globalStatus, s.id)
            }
          }
          const pendingTargetStageId = intoStageByStatus.get(OrderStatus.PENDING) ?? null

          for (const ch of fromChannels) {
            const isSystem = ch.integration === 'manual' || ch.integration === 'pos'
            await tx.salesChannel.update({
              where: { id: ch.id },
              data: {
                tenantId: intoTenant.id,
                isDefault: false,
                incomingStageId: pendingTargetStageId,
                ...(isSystem ? { active: false, archivedAt: ch.archivedAt ?? now } : {}),
              },
            })
          }

          // 3. Warehouses, catalogue, variants, barcodes, stock layers & WMS records.
          for (const wh of warehousePlan) {
            await tx.warehouse.update({
              where: { id: wh.id },
              data: { tenantId: intoTenant.id, isDefault: false, code: wh.newCode },
            })
          }
          await tx.warehouseLayout.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.warehouseZone.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.warehouseArea.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.warehouseLocation.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.warehouseLocationSlot.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.warehouseStaff.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })

          await tx.productCategory.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.product.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.variant.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.variantBarcode.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.variantOffer.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.quantityOfferIgnore.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.brandListing.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.stockLayer.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.inventoryMovement.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.putawayTask.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })

          // PickWaves & PackTemplates (dedupe code/signature if needed).
          const [fromWaves, intoWaves] = await Promise.all([
            tx.pickWave.findMany({ where: { tenantId: fromTenant.id }, select: { id: true, code: true } }),
            tx.pickWave.findMany({ where: { tenantId: intoTenant.id }, select: { code: true } }),
          ])
          const waveCodes = new Set(intoWaves.map((w) => w.code))
          for (const w of fromWaves) {
            await tx.pickWave.update({
              where: { id: w.id },
              data: { tenantId: intoTenant.id, code: dedupeCode(w.code, fromTenant.slug.toUpperCase(), waveCodes) },
            })
          }
          await tx.pickTask.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.packVerification.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.wmsHandout.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })

          const [fromTemplates, intoTemplates] = await Promise.all([
            tx.wmsPackTemplate.findMany({
              where: { tenantId: fromTenant.id },
              select: { id: true, code: true, signature: true },
            }),
            tx.wmsPackTemplate.findMany({
              where: { tenantId: intoTenant.id },
              select: { code: true, signature: true },
            }),
          ])
          const tplCodes = new Set(intoTemplates.map((t) => t.code))
          const tplSigs = new Set(intoTemplates.map((t) => t.signature))
          for (const tpl of fromTemplates) {
            await tx.wmsPackTemplate.update({
              where: { id: tpl.id },
              data: {
                tenantId: intoTenant.id,
                code: dedupeCode(tpl.code, fromTenant.slug.toUpperCase(), tplCodes),
                signature: dedupeCode(tpl.signature, fromTenant.slug, tplSigs),
              },
            })
          }
          await tx.wmsPrepackStock.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.wmsPrepackBatch.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.wmsPrepackAllocation.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.wmsDamageReport.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.cycleCount.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.replenishmentTask.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })

          // 4. Orders, shipping manifests/lots/batches, confirmation history.
          for (const fs of fromStages) {
            const mappedStageId = intoStageByStatus.get(fs.globalStatus) ?? null
            await tx.order.updateMany({
              where: { tenantId: fromTenant.id, stageId: fs.id },
              data: { stageId: mappedStageId },
            })
          }
          await tx.order.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id, fulfillmentAccountId: null },
          })
          await tx.orderEvent.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })
          await tx.orderScanToken.updateMany({ where: { tenantId: fromTenant.id }, data: { tenantId: intoTenant.id } })

          const [fromManifests, intoManifests] = await Promise.all([
            tx.shippingManifest.findMany({ where: { tenantId: fromTenant.id }, select: { id: true, code: true } }),
            tx.shippingManifest.findMany({ where: { tenantId: intoTenant.id }, select: { code: true } }),
          ])
          const manifestCodes = new Set(intoManifests.map((m) => m.code))
          for (const m of fromManifests) {
            await tx.shippingManifest.update({
              where: { id: m.id },
              data: { tenantId: intoTenant.id, code: dedupeCode(m.code, fromTenant.slug.toUpperCase(), manifestCodes) },
            })
          }

          const [fromLots, intoLots] = await Promise.all([
            tx.shipmentLot.findMany({ where: { tenantId: fromTenant.id }, select: { id: true, ref: true } }),
            tx.shipmentLot.findMany({ where: { tenantId: intoTenant.id }, select: { ref: true } }),
          ])
          const lotRefs = new Set(intoLots.map((l) => l.ref))
          for (const l of fromLots) {
            await tx.shipmentLot.update({
              where: { id: l.id },
              data: { tenantId: intoTenant.id, ref: dedupeCode(l.ref, fromTenant.slug.toUpperCase(), lotRefs) },
            })
          }
          await tx.shipmentLotScanToken.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.shipmentPrepareJob.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.shipmentPrepareJobItem.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.shipmentScanBatch.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })

          const maxBatch = await tx.labelPrintBatch.aggregate({
            where: { tenantId: intoTenant.id },
            _max: { number: true },
          })
          let nextBatchNo = (maxBatch._max.number ?? 0) + 1
          const fromBatches = await tx.labelPrintBatch.findMany({
            where: { tenantId: fromTenant.id },
            orderBy: { number: 'asc' },
            select: { id: true },
          })
          for (const b of fromBatches) {
            await tx.labelPrintBatch.update({
              where: { id: b.id },
              data: { tenantId: intoTenant.id, number: nextBatchNo++ },
            })
          }

          await tx.confirmationPhoneLock.deleteMany({ where: { tenantId: fromTenant.id } })
          await tx.confirmationLock.deleteMany({ where: { tenantId: fromTenant.id } })
          await tx.confirmationSession.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.confirmationAttempt.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.confirmationCallMeta.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.courierCashEntry.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.productUpsellOffer.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.upsellOfferEvent.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.upsellPointLedger.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })

          // POS registers (dedupe deviceKey if needed).
          const [fromPos, intoPos] = await Promise.all([
            tx.posRegister.findMany({ where: { tenantId: fromTenant.id }, select: { id: true, deviceKey: true } }),
            tx.posRegister.findMany({ where: { tenantId: intoTenant.id }, select: { deviceKey: true } }),
          ])
          const posKeys = new Set(intoPos.map((p) => p.deviceKey))
          for (const p of fromPos) {
            await tx.posRegister.update({
              where: { id: p.id },
              data: {
                tenantId: intoTenant.id,
                completionStageId: intoStageByStatus.get(OrderStatus.DELIVERED) ?? null,
                deviceKey: dedupeCode(p.deviceKey, fromTenant.slug, posKeys),
              },
            })
          }

          // 5. Memberships & WorkTeams.
          // Move WorkTeams (dedupe name, clear old source stageAccess so restrictStages=false unless reconfigured).
          const [fromTeams, intoTeams] = await Promise.all([
            tx.workTeam.findMany({ where: { tenantId: fromTenant.id }, select: { id: true, name: true } }),
            tx.workTeam.findMany({ where: { tenantId: intoTenant.id }, select: { name: true } }),
          ])
          const teamNames = new Set(intoTeams.map((t) => t.name))
          for (const team of fromTeams) {
            await tx.teamStageAccess.deleteMany({ where: { teamId: team.id } })
            await tx.workTeam.update({
              where: { id: team.id },
              data: {
                tenantId: intoTenant.id,
                restrictStages: false,
                name: dedupeCode(team.name, fromTenant.name, teamNames),
              },
            })
          }

          for (const mp of memberPlan) {
            const existing = intoMembershipByUser.get(mp.userId)
            if (mp.action === 'keep_target_role' && existing) {
              if (existing.restrictStores && movedBoutiqueIds.length > 0) {
                await tx.membershipStoreAccess.createMany({
                  data: movedBoutiqueIds.map((boutiqueId) => ({
                    membershipId: existing.id,
                    tenantId: intoTenant.id,
                    boutiqueId,
                  })),
                  skipDuplicates: true,
                })
              }
              // Remove from moved WorkTeams if already a member in target, so target role/teams stay authoritative.
              if (fromTeams.length > 0) {
                await tx.workTeamMember.deleteMany({
                  where: { userId: mp.userId, teamId: { in: fromTeams.map((t) => t.id) } },
                })
              }
            } else {
              const isAdmin = mp.action === 'move_admin_all_brands'
              const restrictStores = !isAdmin
              const targetMembership = existing
                ? await tx.membership.update({
                    where: { id: existing.id },
                    data: {
                      role: mp.targetRole,
                      disabledAt: null,
                      restrictStores,
                    },
                  })
                : await tx.membership.create({
                    data: {
                      userId: mp.userId,
                      tenantId: intoTenant.id,
                      role: mp.targetRole,
                      restrictStores,
                    },
                  })
              if (restrictStores && movedBoutiqueIds.length > 0) {
                await tx.membershipStoreAccess.deleteMany({
                  where: { tenantId: intoTenant.id, membershipId: targetMembership.id },
                })
                await tx.membershipStoreAccess.createMany({
                  data: movedBoutiqueIds.map((boutiqueId) => ({
                    membershipId: targetMembership.id,
                    tenantId: intoTenant.id,
                    boutiqueId,
                  })),
                  skipDuplicates: true,
                })
              }
            }
          }

          // Disable all memberships on the archived source workspace.
          await tx.membershipStoreAccess.deleteMany({ where: { tenantId: fromTenant.id } })
          await tx.membership.updateMany({
            where: { tenantId: fromTenant.id, disabledAt: null },
            data: { disabledAt: now, selectedBoutiqueId: null },
          })

          // 6. Finance employees & finance records.
          for (const fp of financeEmployeePlan) {
            if (fp.action === 'merge_into_existing' && fp.targetEmployeeId) {
              await tx.financeSalaryAdvance.updateMany({
                where: { tenantId: fromTenant.id, employeeId: fp.sourceEmployeeId },
                data: { tenantId: intoTenant.id, employeeId: fp.targetEmployeeId },
              })
              await tx.financeCommissionRule.updateMany({
                where: { tenantId: fromTenant.id, employeeId: fp.sourceEmployeeId },
                data: { tenantId: intoTenant.id, employeeId: fp.targetEmployeeId },
              })
              await tx.financePayrollLine.updateMany({
                where: { employeeId: fp.sourceEmployeeId },
                data: { employeeId: fp.targetEmployeeId },
              })
              await tx.financeEmployee.update({
                where: { id: fp.sourceEmployeeId },
                data: { deletedAt: now, active: false },
              })
            } else {
              await tx.financeEmployee.update({
                where: { id: fp.sourceEmployeeId },
                data: { tenantId: intoTenant.id },
              })
              await tx.financeSalaryAdvance.updateMany({
                where: { tenantId: fromTenant.id, employeeId: fp.sourceEmployeeId },
                data: { tenantId: intoTenant.id },
              })
              await tx.financeCommissionRule.updateMany({
                where: { tenantId: fromTenant.id, employeeId: fp.sourceEmployeeId },
                data: { tenantId: intoTenant.id },
              })
            }
          }
          // Team/workspace-wide commission rules from source.
          await tx.financeCommissionRule.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })

          // Map FinanceExpense & FinanceRecurringExpense categories by key.
          const [fromCats, intoCats] = await Promise.all([
            tx.financeExpenseCategory.findMany({ where: { tenantId: fromTenant.id } }),
            tx.financeExpenseCategory.findMany({ where: { tenantId: intoTenant.id } }),
          ])
          const intoCatByKey = new Map(intoCats.map((c) => [c.key, c.id]))
          for (const fc of fromCats) {
            let targetCatId = intoCatByKey.get(fc.key)
            if (!targetCatId) {
              const created = await tx.financeExpenseCategory.create({
                data: {
                  tenantId: intoTenant.id,
                  key: fc.key,
                  nameFr: fc.nameFr,
                  nameEn: fc.nameEn,
                  nameAr: fc.nameAr,
                  sortOrder: fc.sortOrder,
                  isSystem: fc.isSystem,
                },
              })
              targetCatId = created.id
              intoCatByKey.set(fc.key, targetCatId)
            }
            await tx.financeExpense.updateMany({
              where: { tenantId: fromTenant.id, categoryId: fc.id },
              data: { tenantId: intoTenant.id, categoryId: targetCatId, payrollRunId: null },
            })
            await tx.financeRecurringExpense.updateMany({
              where: { tenantId: fromTenant.id, categoryId: fc.id },
              data: { tenantId: intoTenant.id, categoryId: targetCatId },
            })
          }

          // Suppliers, purchases, remittances, attachments.
          const [fromSuppliers, intoSuppliers] = await Promise.all([
            tx.financeSupplier.findMany({ where: { tenantId: fromTenant.id }, select: { id: true, mf: true } }),
            tx.financeSupplier.findMany({
              where: { tenantId: intoTenant.id, deletedAt: null },
              select: { mf: true },
            }),
          ])
          const intoMfs = new Set(intoSuppliers.map((s) => s.mf).filter((v): v is string => Boolean(v)))
          for (const s of fromSuppliers) {
            const mfConflict = s.mf && intoMfs.has(s.mf)
            await tx.financeSupplier.update({
              where: { id: s.id },
              data: {
                tenantId: intoTenant.id,
                ...(mfConflict ? { mf: `${s.mf}-${fromTenant.slug.toUpperCase()}` } : {}),
              },
            })
            if (s.mf) intoMfs.add(s.mf)
          }
          await tx.financeSupplierDocument.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.financeSupplierVariant.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })

          const [fromPurchases, intoPurchases] = await Promise.all([
            tx.financePurchase.findMany({ where: { tenantId: fromTenant.id }, select: { id: true, number: true } }),
            tx.financePurchase.findMany({ where: { tenantId: intoTenant.id }, select: { number: true } }),
          ])
          const purchaseNums = new Set(
            intoPurchases.map((p) => p.number).filter((n): n is string => Boolean(n)),
          )
          for (const p of fromPurchases) {
            await tx.financePurchase.update({
              where: { id: p.id },
              data: {
                tenantId: intoTenant.id,
                number: p.number
                  ? dedupeCode(p.number, fromTenant.slug.toUpperCase(), purchaseNums)
                  : null,
              },
            })
          }
          await tx.financePurchaseReceipt.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
          await tx.financeSupplierPayment.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })

          const [fromRemits, intoRemits] = await Promise.all([
            tx.financeRemittance.findMany({
              where: { tenantId: fromTenant.id },
              select: { id: true, source: true, externalId: true },
            }),
            tx.financeRemittance.findMany({
              where: { tenantId: intoTenant.id },
              select: { source: true, externalId: true },
            }),
          ])
          const remitKeys = new Set(
            intoRemits.filter((r) => r.externalId).map((r) => `${r.source}:${r.externalId}`),
          )
          for (const r of fromRemits) {
            const key = r.externalId ? `${r.source}:${r.externalId}` : null
            const nextExt =
              key && remitKeys.has(key) ? `${r.externalId}-${fromTenant.slug}` : r.externalId
            if (nextExt) remitKeys.add(`${r.source}:${nextExt}`)
            await tx.financeRemittance.update({
              where: { id: r.id },
              data: { tenantId: intoTenant.id, externalId: nextExt },
            })
          }
          await tx.financeAttachment.updateMany({
            where: { tenantId: fromTenant.id },
            data: { tenantId: intoTenant.id },
          })
        },
        {
          // Under 60 s: 120 s cap. Over 60 s: extended timeout. Archive is a separate commit
          // below so a crash after the move can be resumed (empty source → archive only).
          timeout: Math.max(
            120_000,
            Math.ceil(baseReport.durationEstimate.totalEstimatedMs * 1.5) + 30_000,
          ),
        },
      )
      completedSteps.push(
        'move_connections',
        'move_catalog',
        'move_orders',
        'move_stock',
        'move_members',
      )
    } else {
      completedSteps.push(
        'move_connections',
        'move_catalog',
        'move_orders',
        'move_stock',
        'move_members',
      )
    }

    // Separate commit: archive source (resumable if the move already committed).
    await prisma.$transaction(
      async (tx) => {
        await tx.user.updateMany({
          where: { tenantId: fromTenant.id },
          data: { tenantId: intoTenant.id },
        })
        await tx.authSession.updateMany({
          where: { tenantId: fromTenant.id, revokedAt: null },
          data: { tenantId: intoTenant.id },
        })

        const archivedAppearance = withTenantArchiveMeta(fromTenant.appearanceDefaults, {
          archivedAt: archivedAtIso,
          mergedIntoTenantId: intoTenant.id,
          mergedIntoSlug: intoTenant.slug,
        })
        await tx.tenant.update({
          where: { id: fromTenant.id },
          data: { appearanceDefaults: archivedAppearance as Prisma.InputJsonValue },
        })

        const ownerActor = sharedOwners[0]!
        await tx.auditLog.createMany({
          data: [
            {
              tenantId: intoTenant.id,
              actorUserId: ownerActor.userId,
              actorName: ownerActor.fullName,
              actorRole: MembershipRole.OWNER,
              action: 'workspace.merged_in',
              category: 'settings',
              entityType: 'Tenant',
              entityId: fromTenant.id,
              entityRef: fromTenant.slug,
              description: `Workspace "${fromTenant.slug}" merged into "${intoTenant.slug}"`,
              metadata: {
                fromTenantId: fromTenant.id,
                fromSlug: fromTenant.slug,
                movedBoutiqueIds,
                ordersMoved: ordersToMove,
                productsMoved: fromProducts,
              },
            },
            {
              tenantId: fromTenant.id,
              actorUserId: ownerActor.userId,
              actorName: ownerActor.fullName,
              actorRole: MembershipRole.OWNER,
              action: 'workspace.archived_merged',
              category: 'settings',
              entityType: 'Tenant',
              entityId: intoTenant.id,
              entityRef: intoTenant.slug,
              description: `Workspace archived after merge into "${intoTenant.slug}"`,
              metadata: {
                intoTenantId: intoTenant.id,
                intoSlug: intoTenant.slug,
                archivedAt: archivedAtIso,
              },
            },
          ],
        })
      },
      { timeout: 60_000 },
    )
    completedSteps.push('archive_source')
  } finally {
    if (connectionIds.length) await resumeConnectionWebhooks(prisma, connectionIds)
  }
  const webhookPause = connectionIds.length
    ? { pausedAt: pausedAt.toISOString(), resumedAt: new Date().toISOString(), waitedForInFlightMs }
    : null

  const connectionDiagnostics: ConnectionDiagnoseReportItem[] = []
  for (const c of fromConnections) {
    if (!input.diagnose) {
      connectionDiagnostics.push({
        connectionId: c.id,
        externalAccountId: c.externalAccountId,
        ok: false,
        checks: [],
        error: 'Webhook diagnose not available in this context.',
      })
      continue
    }
    try {
      const result = await input.diagnose(c.id)
      const checks = result.checks.map(({ name, ok, detail }) => ({ name, ok, detail }))
      connectionDiagnostics.push({
        connectionId: c.id,
        externalAccountId: c.externalAccountId,
        ok: checks.every((ch) => ch.ok),
        checks,
        error: null,
      })
    } catch (err) {
      connectionDiagnostics.push({
        connectionId: c.id,
        externalAccountId: c.externalAccountId,
        ok: false,
        checks: [],
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  return {
    ...baseReport,
    sourceArchivedAt: archivedAtIso,
    webhookPause,
    connectionDiagnostics,
    durationEstimate: {
      ...baseReport.durationEstimate,
      usedResumableSteps: true,
      completedSteps,
    },
  }
}

/** A receipt PROCESSING for longer than this belongs to a dead worker: reclaimed (and processed) after the move. */
const STUCK_RECEIPT_MS = 2 * 60 * 1000
const ACTIVE_REQUEST_STATUSES = ['REQUESTED', 'IN_PROGRESS', 'READY_TO_INSTALL'] as const

async function waitForInFlightReceipts(
  prisma: PrismaClient,
  connectionIds: string[],
  timeoutMs: number,
  pollMs: number,
): Promise<number> {
  const started = Date.now()
  for (;;) {
    const inFlight = await prisma.webhookReceipt.count({
      where: {
        connectionId: { in: connectionIds },
        status: 'PROCESSING',
        processingStartedAt: { gte: new Date(Date.now() - STUCK_RECEIPT_MS) },
      },
    })
    if (inFlight === 0) return Date.now() - started
    if (Date.now() - started >= timeoutMs) {
      throw new Error(
        `${inFlight} webhook receipt(s) still being processed after ${timeoutMs} ms: nothing was moved, webhooks resumed.`,
      )
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs))
  }
}

async function lockConnectionReceipts(tx: Prisma.TransactionClient, connectionIds: string[]): Promise<void> {
  // Waits for any claim+process transaction still holding one of these receipts, then keeps them locked.
  await tx.$queryRaw`
    SELECT id FROM "WebhookReceipt"
    WHERE "connectionId" IN (${Prisma.join(connectionIds)})
      AND status IN ('PENDING'::"WebhookReceiptStatus", 'PROCESSING'::"WebhookReceiptStatus")
    FOR UPDATE
  `
  if ((await countPausedConnections(tx, connectionIds)) !== connectionIds.length) {
    throw new Error('Webhook pause was lifted during the merge: nothing was moved. Re-run the merge.')
  }
  const inFlight = await tx.webhookReceipt.count({
    where: {
      connectionId: { in: connectionIds },
      status: 'PROCESSING',
      processingStartedAt: { gte: new Date(Date.now() - STUCK_RECEIPT_MS) },
    },
  })
  if (inFlight > 0) {
    throw new Error(`${inFlight} webhook receipt(s) started processing during the merge: nothing was moved.`)
  }
}

export function formatWorkspaceMergeReport(r: WorkspaceMergeReport): string {
  const lines: string[] = []
  lines.push(`=== Workspace Merge (${r.mode}) ===`)
  lines.push(`From: ${r.from.name} (${r.from.slug}, id=${r.from.id})`)
  lines.push(`Into: ${r.into.name} (${r.into.slug}, id=${r.into.id})`)
  lines.push(
    `Shared OWNER(s): ${r.sharedOwners
      .map((o) => `${o.fullName} <${o.email ?? o.phone ?? o.userId}>`)
      .join(', ')}`,
  )
  lines.push('')
  lines.push('--- Duration estimate ---')
  lines.push(`Total: ${formatDurationMs(r.durationEstimate.totalEstimatedMs)}`)
  for (const step of r.durationEstimate.steps) {
    lines.push(
      `- ${step.label}: ${step.rows} row(s), ${formatDurationMs(step.estimatedMs)}`,
    )
  }
  if (r.durationEstimate.recommendResumableSteps) {
    lines.push(
      'Estimate over 60 s: --apply splits move vs archive into separate commits (extended move timeout). If it stops after the move, re-run the same command — an empty non-archived source resumes at archive only.',
    )
  }
  if (r.durationEstimate.completedSteps.length) {
    lines.push(`Completed steps: ${r.durationEstimate.completedSteps.join(' → ')}`)
  }
  lines.push('')
  lines.push('--- Assets to Move ---')
  lines.push(
    `Boutiques (${r.counts.boutiquesToMove.length}): ${
      r.counts.boutiquesToMove.map((b) => `${b.name} [${b.id}]`).join(', ') || 'none'
    }`,
  )
  lines.push(
    `SalesChannels (${r.counts.salesChannelsToMove.length}): ${
      r.counts.salesChannelsToMove
        .map(
          (c) =>
            `${c.name} (${c.integration}${c.archiveSystemChannel ? ', archived-system' : ''})`,
        )
        .join(', ') || 'none'
    }`,
  )
  lines.push(`AppConnections (${r.counts.appConnectionsToMove.length}): ${r.counts.appConnectionsToMove.length ? '' : 'none'}`)
  for (const c of r.counts.appConnectionsToMove) {
    lines.push(
      `- ${c.provider}:${c.externalAccountId} [${c.status}, id=${c.id}] tenantId only; webhook URL ${c.webhookPath} and HMAC secret unchanged (no reinstall)`,
    )
    lines.push(
      `  receipts: pending=${c.receipts.pending} processing=${c.receipts.processing} done=${c.receipts.done} failed=${c.receipts.failed} dead=${c.receipts.dead}; product mappings=${c.productMappings}; channel products=${c.channelProducts}; connection requests=${c.connectionRequests}`,
    )
  }
  lines.push(`ConnectionRequests: ${r.counts.connectionRequestsToMove}`)
  if (r.counts.targetRequestsToClose.length) {
    lines.push(
      `Target requests closed (store arrives connected): ${r.counts.targetRequestsToClose
        .map((t) => `${t.externalAccountId} [${t.status}, id=${t.id}]`)
        .join(', ')}`,
    )
  }
  lines.push(`CarrierAccounts: ${r.counts.carrierAccountsToMove}`)
  lines.push(`Orders: ${r.counts.ordersToMove}`)
  lines.push(`Products / Variants: ${r.counts.productsToMove} products / ${r.counts.variantsToMove} variants`)
  lines.push(
    `Warehouses (${r.counts.warehousesToMove.length}): ${
      r.counts.warehousesToMove
        .map((w) => `${w.name} (${w.oldCode}${w.oldCode !== w.newCode ? ` -> ${w.newCode}` : ''})`)
        .join(', ') || 'none'
    }`,
  )
  lines.push(
    `Stock: ${r.counts.inventoryUnitsOnHandToMove} on-hand units, ${r.counts.stockLayersToMove} FIFO layers, ${r.counts.inventoryMovementsToMove} movements`,
  )
  lines.push(`Finance expenses: ${r.counts.expensesToMove}`)
  lines.push('')
  lines.push(`--- Duplicate SKUs (${r.duplicateSkus.length}) ---`)
  if (r.duplicateSkus.length === 0) {
    lines.push('None.')
  } else {
    for (const d of r.duplicateSkus) {
      lines.push(
        `- SKU "${d.sku}": source "${d.sourceProductTitle}" (variant=${d.sourceVariantId}, onHand=${d.sourceOnHand}) <-> target "${d.targetProductTitle}" (variant=${d.targetVariantId}, onHand=${d.targetOnHand})`,
      )
    }
  }
  if (r.duplicateVariantBarcodes.length > 0) {
    lines.push(`Duplicate VariantBarcodes: ${r.duplicateVariantBarcodes.join(', ')}`)
  }
  lines.push('')
  lines.push(`--- Members (${r.members.length}) ---`)
  for (const m of r.members) {
    const ident = m.email ?? m.phone ?? m.userId
    if (m.action === 'keep_target_role') {
      lines.push(
        `- ${m.fullName} (${ident}): already in target -> keep target role ${m.targetRole}${
          m.restrictedToMovedBoutiqueIds?.length
            ? ` (+ grant moved boutique(s) ${m.restrictedToMovedBoutiqueIds.join(', ')})`
            : ''
        }`,
      )
    } else if (m.action === 'move_admin_all_brands') {
      lines.push(`- ${m.fullName} (${ident}): move role ${m.targetRole} (all brands)`)
    } else {
      lines.push(
        `- ${m.fullName} (${ident}): move role ${m.targetRole} restricted to moved boutique(s) [${(
          m.restrictedToMovedBoutiqueIds ?? []
        ).join(', ')}]`,
      )
    }
  }
  lines.push('')
  lines.push(`--- Finance Employees (${r.financeEmployees.length}) ---`)
  if (r.financeEmployees.length === 0) {
    lines.push('None.')
  } else {
    for (const fe of r.financeEmployees) {
      if (fe.action === 'merge_into_existing') {
        lines.push(
          `- ${fe.sourceFullName} [${fe.sourceEmployeeId}] -> merge into "${fe.targetFullName}" [${fe.targetEmployeeId}] (matched by ${fe.matchedBy})`,
        )
      } else {
        lines.push(`- ${fe.sourceFullName} [${fe.sourceEmployeeId}] -> move to target`)
      }
    }
  }
  lines.push('')
  if (r.blockedReasons.length > 0) {
    lines.push('--- BLOCKERS (must be resolved before --apply) ---')
    for (const b of r.blockedReasons) lines.push(`! ${b}`)
    lines.push('')
  }
  if (r.counts.appConnectionsToMove.length) {
    lines.push('--- Store webhooks ---')
    if (r.mode === 'DRY_RUN') {
      lines.push(
        'On --apply: processing paused for these connections, in-flight receipts drained, move, resume; then webhook diagnose per connection.',
      )
    } else if (r.webhookPause) {
      lines.push(
        `Paused ${r.webhookPause.pausedAt} -> resumed ${r.webhookPause.resumedAt} (waited ${r.webhookPause.waitedForInFlightMs} ms for in-flight receipts).`,
      )
    }
    for (const d of r.connectionDiagnostics ?? []) {
      lines.push(`Diagnose ${d.externalAccountId} [${d.connectionId}]: ${d.error ? `ERROR ${d.error}` : d.ok ? 'OK' : 'FAIL'}`)
      for (const ch of d.checks) lines.push(`  ${ch.ok ? 'ok  ' : 'FAIL'} ${ch.name}: ${ch.detail}`)
    }
    lines.push('')
  }
  if (r.mode === 'DRY_RUN') {
    lines.push('Status: DRY-RUN ONLY (zero database writes performed). Pass --apply to execute.')
  } else {
    lines.push(`Status: APPLIED. Source workspace "${r.from.slug}" archived at ${r.sourceArchivedAt}.`)
  }
  return lines.join('\n')
}
