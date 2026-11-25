import type { WorkflowStage } from '@/lib/workflow-api'
import type { OrderStatusApi } from '@/lib/orders-api'

/** Étapes visibles (activées) d’un statut, triées par position. */
export function visibleStagesForStatus(
  stages: WorkflowStage[],
  status: OrderStatusApi,
): WorkflowStage[] {
  return stages
    .filter((stage) => stage.globalStatus === status && stage.enabled && stage.activeInMode)
    .sort((a, b) => a.position - b.position)
}

/** Étape par défaut d’un statut : celle marquée par défaut, sinon la première visible. */
export function defaultStageForStatus(
  stages: WorkflowStage[],
  status: OrderStatusApi,
): WorkflowStage | null {
  const visible = visibleStagesForStatus(stages, status)
  return visible.find((stage) => stage.isDefault) ?? visible[0] ?? null
}

/**
 * Étape réellement rejointe pour un statut : mapping explicite (étape encore
 * visible pour ce statut), sinon mapping hérité (portée par défaut), sinon
 * étape par défaut du statut.
 */
export function resultingStage(
  stages: WorkflowStage[],
  status: OrderStatusApi,
  explicitStageId: string | null | undefined,
  inheritedStageId?: string | null,
): WorkflowStage | null {
  const visible = visibleStagesForStatus(stages, status)
  const explicit = visible.find((stage) => stage.id === explicitStageId)
  if (explicit) return explicit
  const inherited = visible.find((stage) => stage.id === inheritedStageId)
  if (inherited) return inherited
  return visible.find((stage) => stage.isDefault) ?? visible[0] ?? null
}

/** Un choix n’existe que si le statut a au moins deux étapes visibles. */
export function hasStageChoice(stages: WorkflowStage[], status: OrderStatusApi): boolean {
  return visibleStagesForStatus(stages, status).length >= 2
}
