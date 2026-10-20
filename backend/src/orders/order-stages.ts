import { OrderStatus, type Prisma, type PrismaClient } from '@prisma/client'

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
  { globalStatus: 'AT_FULFILLMENT', name: 'Chez le fulfillment', color: '#0284c7', position: 40 },
  { globalStatus: 'AWAITING_STOCK', name: 'Attente stock', color: '#7c3aed', position: 50 },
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
  { globalStatus: 'AWAITING_PAYMENT', name: 'Attente paiement', color: '#b45309', position: 180 },
  { globalStatus: 'PARTIALLY_DELIVERED', name: 'Partiellement livrée', color: '#65a30d', position: 190 },
  { globalStatus: 'LOST', name: 'Perdue', color: '#44403c', position: 200 },
  { globalStatus: 'REFUNDED', name: 'Remboursée', color: '#0f766e', position: 210 },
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
  isDefault: boolean
  enabled: boolean
}

/** Étape cible après un changement de statut global. Préférence seulement si elle appartient au statut appliqué. */
export function resolveStageAssignment(
  stages: StagePick[],
  appliedStatus: OrderStatus,
  preferredStageId?: string | null,
): string | null {
  if (preferredStageId) {
    const preferred = stages.find(
      (stage) => stage.id === preferredStageId && stage.enabled && stage.globalStatus === appliedStatus,
    )
    if (preferred) return preferred.id
  }
  const fallback = stages.find(
    (stage) => stage.globalStatus === appliedStatus && stage.enabled && stage.isDefault,
  )
  return fallback?.id ?? stages.find((stage) => stage.globalStatus === appliedStatus && stage.enabled)?.id ?? null
}

export function stageVisibleToTeams(
  stage: { allTeams: boolean; teamIds: string[] },
  actor: { role: string | null | undefined; teamIds: string[] },
): boolean {
  if (actor.role === 'OWNER' || actor.role === 'TENANT_ADMIN') return true
  if (stage.allTeams) return true
  return stage.teamIds.some((id) => actor.teamIds.includes(id))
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

export type StageProposal = {
  name: string
  description: string
  globalStatus: OrderStatus
  color: string
  enabled: boolean
  /** add = nouvelle, rename = nom différent d’une étape existante, disable = désactiver l’existante, keep = inchangée */
  action: 'add' | 'rename' | 'disable' | 'keep'
  matchId?: string
}

const SUGGESTIONS: Array<{ test: RegExp; stage: Omit<StageProposal, 'action' | 'matchId'> }> = [
  {
    test: /injoign|ne r[ée]pond|sans r[ée]ponse/i,
    stage: {
      name: 'Clients injoignables',
      description: 'Relances épuisées ou numéro silencieux.',
      globalStatus: 'UNREACHABLE',
      color: '#78716c',
      enabled: true,
    },
  },
  {
    test: /stock|rupture/i,
    stage: {
      name: 'En attente de stock',
      description: 'Confirmée, en attente de réassort.',
      globalStatus: 'AWAITING_STOCK',
      color: '#7c3aed',
      enabled: true,
    },
  },
  {
    test: /h[ée]sit/i,
    stage: {
      name: 'Client hésitant',
      description: 'Le client veut rappeler avant de confirmer.',
      globalStatus: 'POSTPONED',
      color: '#ea580c',
      enabled: true,
    },
  },
  {
    test: /livreur|exp[ée]dition s[ée]par|remise|enl[èe]vement/i,
    stage: {
      name: 'À remettre au livreur',
      description: 'Colis prêt, en attente d’enlèvement.',
      globalStatus: 'READY_TO_SHIP',
      color: '#4f46e5',
      enabled: true,
    },
  },
]

export function suggestStagesFromPrompt(
  prompt: string,
  current: Array<{ id: string; name: string; globalStatus: OrderStatus; enabled: boolean }>,
): StageProposal[] {
  const proposal: StageProposal[] = current.map((stage) => ({
    name: stage.name,
    description: '',
    globalStatus: stage.globalStatus,
    color: DEFAULT_ORDER_STAGES.find((row) => row.globalStatus === stage.globalStatus)?.color ?? '#334155',
    enabled: stage.enabled,
    action: 'keep',
    matchId: stage.id,
  }))
  for (const hint of SUGGESTIONS) {
    if (!hint.test.test(prompt)) continue
    const sameName = proposal.find(
      (row) => row.globalStatus === hint.stage.globalStatus && row.name.toLowerCase() === hint.stage.name.toLowerCase(),
    )
    if (sameName) continue
    proposal.push({ ...hint.stage, action: 'add' })
  }
  return proposal
}

export function diffWorkflowProposal(proposal: StageProposal[]) {
  return {
    added: proposal.filter((row) => row.action === 'add').map((row) => row.name),
    renamed: proposal.filter((row) => row.action === 'rename').map((row) => row.name),
    disabled: proposal.filter((row) => row.action === 'disable').map((row) => row.name),
  }
}

export function canMoveToGlobalStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true
  if (isFulfillmentOnlyTarget(to)) return false
  return canTransition(from, to)
}

type SeedDb = Prisma.TransactionClient | PrismaClient

export async function defaultStageId(db: SeedDb, tenantId: string, status: OrderStatus) {
  await seedOrderStages(db, tenantId)
  const stage = await db.orderStage.findFirst({
    where: { tenantId, globalStatus: status, enabled: true, isDefault: true },
    select: { id: true },
  })
  return stage?.id ?? null
}

export async function seedOrderStages(db: SeedDb, tenantId: string) {
  const existing = await db.orderStage.count({ where: { tenantId } })
  if (existing > 0) return
  await db.orderStage.createMany({
    data: DEFAULT_ORDER_STAGES.map((row) => ({
      tenantId,
      name: row.name,
      description: '',
      color: row.color,
      globalStatus: row.globalStatus,
      position: row.position,
      enabled: true,
      isDefault: true,
      allTeams: true,
    })),
  })
}
