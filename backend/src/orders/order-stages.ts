import { OrderStatus, type Prisma, type PrismaClient } from '@prisma/client'
import { defaultModeScopeForStatus, flowRank, stageActiveInMode, type FlowMode } from '@afterlead/shared'

import { canTransition, isFulfillmentOnlyTarget, ORDER_STATUS_LABEL_FR } from '../apps/core/order-status'

export const STAGE_PALETTE = [
  '#d97706',
  '#2563eb',
  '#0284c7',
  '#7c3aed',
  '#4f46e5',
  '#ea580c',
  '#0891b2',
  '#dc2626',
  '#16a34a',
  '#059669',
  '#e11d48',
  '#78716c',
  '#0f766e',
  '#9333ea',
  '#ca8a04',
  '#334155',
] as const

/** Une étape par défaut par statut global. Nom = libellé du statut, au singulier, partout. */
export const DEFAULT_ORDER_STAGES: Array<{
  globalStatus: OrderStatus
  name: string
  color: string
  position: number
}> = [
  { globalStatus: 'PENDING', name: 'En attente', color: '#d97706', position: 10 },
  { globalStatus: 'POSTPONED', name: 'Reportée', color: '#ea580c', position: 20 },
  { globalStatus: 'CONFIRMED', name: 'Confirmée', color: '#2563eb', position: 30 },
  { globalStatus: 'AT_FULFILLMENT', name: 'Envoyée au fulfillment', color: '#0284c7', position: 40 },
  { globalStatus: 'AWAITING_STOCK', name: 'Attente stock', color: '#7c3aed', position: 50 },
  { globalStatus: 'AWAITING_PARCEL', name: 'Attente colis', color: '#a855f7', position: 55 },
  { globalStatus: 'PACKING', name: 'En préparation', color: '#4f46e5', position: 60 },
  { globalStatus: 'READY_TO_SHIP', name: 'Prêt à expédier', color: '#4f46e5', position: 70 },
  { globalStatus: 'SHIPPED', name: 'Expédiée', color: '#0284c7', position: 80 },
  { globalStatus: 'OUT_FOR_DELIVERY', name: 'En livraison', color: '#0891b2', position: 90 },
  { globalStatus: 'DELIVERY_FAILED', name: 'Échec livraison', color: '#dc2626', position: 100 },
  { globalStatus: 'DELIVERED', name: 'Livrée', color: '#16a34a', position: 110 },
  { globalStatus: 'PAID', name: 'Payée', color: '#059669', position: 120 },
  { globalStatus: 'RETURN_IN_TRANSIT', name: 'Retour en cours', color: '#e11d48', position: 130 },
  { globalStatus: 'RETURNED', name: 'Retournée', color: '#78716c', position: 140 },
  { globalStatus: 'CANCELLED', name: 'Annulée', color: '#dc2626', position: 150 },
  { globalStatus: 'UNREACHABLE', name: 'Injoignable', color: '#78716c', position: 160 },
  { globalStatus: 'ON_HOLD', name: 'En pause', color: '#a16207', position: 170 },
  { globalStatus: 'PARTIALLY_DELIVERED', name: 'Partiellement livrée', color: '#65a30d', position: 190 },
  { globalStatus: 'LOST', name: 'Perdue', color: '#44403c', position: 200 },
  { globalStatus: 'STORE_PICKUP', name: 'Retrait sur place', color: '#0d9488', position: 220 },
  { globalStatus: 'RETURN_REQUESTED', name: 'Retour demandé', color: '#e11d48', position: 230 },
  { globalStatus: 'EXCHANGE_REQUESTED', name: 'Échange demandé', color: '#c026d3', position: 240 },
  { globalStatus: 'RETURN_QC', name: 'Contrôle retour', color: '#9f1239', position: 250 },
]

export function globalStatusLabel(status: OrderStatus): string {
  return ORDER_STATUS_LABEL_FR[status]
}

type StagePick = {
  id: string
  globalStatus: OrderStatus
  enabled: boolean
  position: number
  hidden: boolean
  isDefault: boolean
  /** Étapes jumelles du statut CONFIRMED : 'SHELF' | 'PARCEL_ONLY' (null = les deux modes). */
  modeScope?: string | null
}

function inMode(stage: StagePick, mode?: FlowMode): boolean {
  if (!mode || stage.hidden || !stage.modeScope) return true
  return stageActiveInMode({ globalStatus: stage.globalStatus, modeScope: stage.modeScope as FlowMode }, mode)
}

/**
 * Étape cible après un changement de statut global. Préférence seulement si elle appartient au statut
 * appliqué (et, quand le mode est connu, au mode de réservation courant : « À étiqueter » n’existe
 * qu’en colis prêts, « Confirmée » qu’en classique).
 */
export function resolveStageAssignment(
  stages: StagePick[],
  appliedStatus: OrderStatus,
  preferredStageId?: string | null,
  mode?: FlowMode,
): string | null {
  if (preferredStageId) {
    const preferred = stages.find(
      (stage) =>
        stage.id === preferredStageId &&
        stage.enabled &&
        stage.globalStatus === appliedStatus &&
        inMode(stage, mode),
    )
    if (preferred) return preferred.id
  }
  const ofStatus = stages.filter((stage) => stage.globalStatus === appliedStatus && inMode(stage, mode))
  // 1) étape marchande marquée « par défaut » pour ce statut ;
  const merchantDefault = ofStatus.find((stage) => !stage.hidden && stage.isDefault)
  if (merchantDefault) return merchantDefault.id
  // 2) sinon le repli système caché (la commande n’apparaît que dans « Toutes ») ;
  const hiddenFallback = ofStatus.find((stage) => stage.hidden)
  if (hiddenFallback) return hiddenFallback.id
  // 3) dernier recours : première étape marchande affichée, par position.
  const firstVisible = ofStatus
    .filter((stage) => !stage.hidden && stage.enabled)
    .sort((a, b) => a.position - b.position)[0]
  return firstVisible?.id ?? ofStatus.find((stage) => stage.enabled)?.id ?? null
}

export function disableStageBlock(args: {
  enabledPeers: number
  orderCount: number
  reassignToStageId?: string | null
}): 'ok' | 'last_enabled' | 'needs_reassign' {
  if (args.enabledPeers < 1) return 'last_enabled'
  if (args.orderCount > 0 && !args.reassignToStageId) return 'needs_reassign'
  return 'ok'
}

export function canMoveToGlobalStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true
  if (isFulfillmentOnlyTarget(to)) return false
  return canTransition(from, to)
}

type SeedDb = Prisma.TransactionClient | PrismaClient

export async function firstEnabledStageId(db: SeedDb, tenantId: string, status: OrderStatus) {
  await seedOrderStages(db, tenantId)
  const merchantDefault = await db.orderStage.findFirst({
    where: { tenantId, globalStatus: status, hidden: false, isDefault: true },
    select: { id: true },
  })
  if (merchantDefault) return merchantDefault.id
  const fallback = await db.orderStage.findFirst({
    where: { tenantId, globalStatus: status, hidden: true },
    select: { id: true },
  })
  if (fallback) return fallback.id
  const firstVisible = await db.orderStage.findFirst({
    where: { tenantId, globalStatus: status, hidden: false, enabled: true },
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
    select: { id: true },
  })
  return firstVisible?.id ?? null
}

/** Jeu marchand semé par défaut, dans l’ordre du flux canonique (voir packages/shared/src/order-flow.ts). */
export const MERCHANT_DEFAULT_STATUSES: OrderStatus[] = [
  'PENDING',
  'POSTPONED',
  'AWAITING_PARCEL',
  'CONFIRMED',
  'AWAITING_STOCK',
  'PACKING',
  'READY_TO_SHIP',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'PAID',
  'DELIVERY_FAILED',
  'RETURN_IN_TRANSIT',
  'RETURNED',
  'CANCELLED',
]

/**
 * « À étiqueter » : jumelle PARCEL_ONLY du statut CONFIRMED (« À étiqueter » n’est pas un statut :
 * c’est une commande confirmée dont le colis est réservé). Non défaut tant que le tenant est en classique.
 */
export const TO_LABEL_STAGE = {
  name: 'À étiqueter',
  nameI18n: { fr: 'À étiqueter', en: 'To label', ar: 'للتوسيم' },
  color: '#0d9488',
  globalStatus: OrderStatus.CONFIRMED,
  modeScope: 'PARCEL_ONLY' as const,
}

function visibleSeedRow(tenantId: string, status: OrderStatus, position: number) {
  const row = DEFAULT_ORDER_STAGES.find((item) => item.globalStatus === status)!
  return {
    tenantId,
    name: row.name,
    description: '',
    color: row.color,
    globalStatus: row.globalStatus,
    position,
    enabled: true,
    isDefault: true,
    hidden: false,
    // Seul le défaut visible de CONFIRMED est la jumelle « classique » ; les statuts propres à un mode
    // (attente stock / colis, préparation) sont bornés par le flux canonique, pas par la colonne.
    modeScope: status === 'CONFIRMED' ? ('SHELF' as const) : null,
  }
}

function toLabelSeedRow(tenantId: string, position: number) {
  return {
    tenantId,
    name: TO_LABEL_STAGE.name,
    nameI18n: TO_LABEL_STAGE.nameI18n,
    description: '',
    color: TO_LABEL_STAGE.color,
    globalStatus: TO_LABEL_STAGE.globalStatus,
    position,
    enabled: true,
    isDefault: false,
    hidden: false,
    modeScope: TO_LABEL_STAGE.modeScope,
  }
}

export async function seedOrderStages(db: SeedDb, tenantId: string) {
  const existing = await db.orderStage.count({ where: { tenantId } })
  if (existing === 0) {
    await db.orderStage.createMany({
      data: [
        // Repli système caché pour chaque statut.
        ...DEFAULT_ORDER_STAGES.map((row, index) => ({
          tenantId,
          name: row.name,
          description: '',
          color: row.color,
          globalStatus: row.globalStatus,
          position: 9000 + (index + 1) * 10,
          enabled: true,
          isDefault: false,
          hidden: true,
        })),
        // Jeu marchand visible par défaut (par défaut de leur statut), dans l’ordre du flux.
        ...MERCHANT_DEFAULT_STATUSES.map((status, index) => visibleSeedRow(tenantId, status, (index + 1) * 10)),
        toLabelSeedRow(tenantId, (MERCHANT_DEFAULT_STATUSES.length + 1) * 10),
      ],
      // Concurrence : les index uniques partiels (un défaut visible et un
      // repli caché par statut) font sauter les lignes déjà semées.
      skipDuplicates: true,
    })
    return
  }
  // Tenant existant : un seul passage sur les lignes pour tout garantir.
  const rows = await db.orderStage.findMany({
    where: { tenantId },
    select: { globalStatus: true, hidden: true, isDefault: true, modeScope: true, position: true },
  })
  // 1) un repli caché par statut.
  const covered = new Set(rows.filter((row) => row.hidden).map((row) => row.globalStatus))
  const missing = DEFAULT_ORDER_STAGES.filter((row) => !covered.has(row.globalStatus))
  if (missing.length) {
    await db.orderStage.createMany({
      data: missing.map((row, index) => ({
        tenantId,
        name: row.name,
        description: '',
        color: row.color,
        globalStatus: row.globalStatus,
        position: 9000 + (index + 1) * 10,
        enabled: true,
        isDefault: false,
        hidden: true,
      })),
      skipDuplicates: true,
    })
  }
  // 2) une étape visible par défaut pour chaque statut du jeu marchand (ex. AWAITING_PARCEL, RETURN_IN_TRANSIT).
  const visibleCovered = new Set(rows.filter((row) => !row.hidden && row.isDefault).map((row) => row.globalStatus))
  const missingVisible = MERCHANT_DEFAULT_STATUSES.filter((status) => !visibleCovered.has(status))
  let maxPosition = rows.filter((row) => !row.hidden).reduce((max, row) => Math.max(max, row.position), 0)
  if (missingVisible.length) {
    // L’index « un défaut par statut » ignore `hidden` : un repli caché marqué défaut le bloquerait.
    await db.orderStage.updateMany({
      where: { tenantId, hidden: true, isDefault: true, globalStatus: { in: missingVisible } },
      data: { isDefault: false },
    })
    await db.orderStage.createMany({
      data: missingVisible.map((status) => {
        maxPosition += 10
        return visibleSeedRow(tenantId, status, maxPosition)
      }),
      skipDuplicates: true,
    })
  }
  // 3) la jumelle « À étiqueter » ; si le tenant est en colis prêts, elle devient l’étape de CONFIRMED.
  const hasToLabel = rows.some(
    (row) => !row.hidden && row.globalStatus === TO_LABEL_STAGE.globalStatus && row.modeScope === TO_LABEL_STAGE.modeScope,
  )
  if (!hasToLabel) {
    const created = await db.orderStage.createMany({
      data: [toLabelSeedRow(tenantId, maxPosition + 10)],
      skipDuplicates: true,
    })
    if (created.count > 0) {
      const confirmedDefault = await db.orderStage.findFirst({
        where: { tenantId, globalStatus: 'CONFIRMED', hidden: false, modeScope: 'SHELF' },
        select: { id: true, teamAccess: { select: { teamId: true, canView: true, canManage: true } } },
      })
      const twin = await db.orderStage.findFirst({
        where: { tenantId, globalStatus: 'CONFIRMED', hidden: false, modeScope: 'PARCEL_ONLY' },
        select: { id: true },
      })
      if (twin && confirmedDefault?.teamAccess.length) {
        await db.teamStageAccess.createMany({
          data: confirmedDefault.teamAccess.map((row) => ({ ...row, stageId: twin.id })),
          skipDuplicates: true,
        })
      }
      const settings = await db.tenantInventorySettings.findUnique({
        where: { tenantId },
        select: { reservationMode: true },
      })
      await syncModeStages(db, tenantId, settings?.reservationMode ?? 'SHELF')
    }
  }
}

/**
 * Aligne les deux étapes jumelles de CONFIRMED sur le mode de réservation : celle du mode courant devient
 * l’étape par défaut du statut et reprend les commandes CONFIRMED de l’autre (le WMS on/off ne change rien).
 * Sans effet si le marchand a choisi sa propre étape par défaut pour CONFIRMED.
 */
export async function syncModeStages(db: SeedDb, tenantId: string, mode: FlowMode) {
  const twins = await db.orderStage.findMany({
    where: { tenantId, globalStatus: 'CONFIRMED', hidden: false, modeScope: { in: ['SHELF', 'PARCEL_ONLY'] } },
    select: { id: true, modeScope: true, isDefault: true },
  })
  const target = twins.find((row) => row.modeScope === mode)
  const other = twins.find((row) => row.modeScope !== mode)
  if (!target || !other) return
  if (other.isDefault) {
    await db.orderStage.update({ where: { id: other.id }, data: { isDefault: false } })
    await db.orderStage.update({ where: { id: target.id }, data: { isDefault: true } })
  }
  await db.order.updateMany({
    where: { tenantId, status: 'CONFIRMED', stageId: other.id },
    data: { stageId: target.id },
  })
}

/** Étape à créer pour un nouveau statut : les statuts propres à un mode restent bornés à ce mode. */
export function modeScopeForNewStage(status: OrderStatus): FlowMode | null {
  return defaultModeScopeForStatus(status)
}

/** Rang canonique d’une étape (tri Réglages / onglets). */
export function stageFlowRank(stage: { globalStatus: string; modeScope?: string | null }): number {
  return flowRank({ globalStatus: stage.globalStatus, modeScope: (stage.modeScope as FlowMode | null) ?? null })
}
