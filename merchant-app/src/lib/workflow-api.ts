import type { FlowGroup, FlowMode, StageNameI18n } from '@afterlead/shared'

import { apiFetch } from '@/lib/api'
import type { OrderStatusApi } from '@/lib/orders-api'

export type WorkflowStage = {
  id: string
  name: string
  /** Per-language display overrides (empty = custom name or status label). */
  nameI18n?: StageNameI18n
  description: string
  color: string
  globalStatus: OrderStatusApi
  globalLabel: string
  position: number
  enabled: boolean
  isDefault: boolean
  /** Reservation mode the stage is tied to (null = both). */
  modeScope: FlowMode | null
  /** Group of the canonical order flow. */
  group: FlowGroup
  /** False = stage of the other reservation mode (greyed « Autre mode », no tab). */
  activeInMode: boolean
  orderCount: number
  /** Lecture seule : équipes pouvant voir l’étape (dérivé de TeamStageAccess). */
  teams: Array<{ id: string; name: string }>
}

export type WorkflowPhase = 'confirmation' | 'preparation' | 'transit' | 'outcome' | 'exception'

export type WorkflowCatalog = {
  /** Current reservation mode: decides which stages are active. */
  mode: FlowMode
  /** False = no fulfillment center: « At fulfillment » stages are hidden. */
  fulfillmentCenterInUse: boolean
  /** Stages hidden for lack of a fulfillment center (listed, never deleted). */
  hiddenFulfillmentStages: Array<{ id: string; name: string }>
  stages: WorkflowStage[]
  palette: string[]
  globalStatuses: Array<{
    status: OrderStatusApi
    label: string
    color: string
    phase: WorkflowPhase
    meaning: string
    explanation: string
    systemOnly: boolean
    orderCount: number
    entries: string[]
    exits: string[]
  }>
}

export function fetchWorkflow(token: string) {
  return apiFetch<WorkflowCatalog>('/workflow/stages', { token })
}

export function createStage(
  token: string,
  body: {
    name: string
    nameI18n?: StageNameI18n
    description?: string
    color: string
    globalStatus: OrderStatusApi
    allTeams?: boolean
    teamIds?: string[]
    isDefault?: boolean
  },
) {
  return apiFetch<WorkflowStage>('/workflow/stages', { method: 'POST', token, body: JSON.stringify(body) })
}

export function updateStage(
  token: string,
  id: string,
  body: Partial<{
    name: string
    nameI18n: StageNameI18n
    description: string
    color: string
    globalStatus: OrderStatusApi
    allTeams: boolean
    teamIds: string[]
    enabled: boolean
    reassignToStageId: string | null
  }>,
) {
  return apiFetch<WorkflowStage>(`/workflow/stages/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function duplicateStage(token: string, id: string) {
  return apiFetch<WorkflowStage>(`/workflow/stages/${id}/duplicate`, { method: 'POST', token })
}

export function deleteStage(
  token: string,
  id: string,
  reassignToStageId?: string,
  fallbackToSystem = false,
) {
  return apiFetch<{ ok: boolean }>(`/workflow/stages/${id}`, {
    method: 'DELETE',
    token,
    body: JSON.stringify({ reassignToStageId: reassignToStageId ?? null, fallbackToSystem }),
  })
}

export function reorderStages(token: string, ids: string[]) {
  return apiFetch('/workflow/stages/reorder', { method: 'PATCH', token, body: JSON.stringify({ ids }) })
}

export function moveOrderToStage(token: string, orderId: string, stageId: string) {
  return apiFetch(`/workflow/orders/${orderId}/move`, {
    method: 'POST',
    token,
    body: JSON.stringify({ stageId }),
  })
}


