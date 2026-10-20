import { apiFetch } from '@/lib/api'
import type { OrderStatusApi } from '@/lib/orders-api'

export type WorkflowStage = {
  id: string
  name: string
  description: string
  color: string
  globalStatus: OrderStatusApi
  globalLabel: string
  position: number
  enabled: boolean
  isDefault: boolean
  orderCount: number
  allTeams: boolean
  teams: Array<{ id: string; name: string }>
}

export type WorkflowPhase = 'confirmation' | 'preparation' | 'transit' | 'outcome' | 'exception'

export type WorkflowCatalog = {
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

export type WorkTeam = {
  id: string
  name: string
  members: Array<{ userId: string; name: string; email: string }>
}

export function fetchWorkflow(token: string) {
  return apiFetch<WorkflowCatalog>('/workflow/stages', { token })
}

export function createStage(
  token: string,
  body: {
    name: string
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

export function fetchOutcomeRoutes(token: string) {
  return apiFetch<{ routes: Record<string, string> }>('/workflow/outcomes', { token })
}

export function setOutcomeRoute(token: string, outcome: string, stageId: string | null) {
  return apiFetch(`/workflow/outcomes/${outcome}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ stageId }),
  })
}

export function fetchWorkTeams(token: string) {
  return apiFetch<{ teams: WorkTeam[] }>('/workflow/teams', { token })
}

export function createWorkTeam(token: string, name: string, userIds: string[]) {
  return apiFetch('/workflow/teams', { method: 'POST', token, body: JSON.stringify({ name, userIds }) })
}

export function updateWorkTeam(token: string, id: string, body: { name?: string; userIds?: string[] }) {
  return apiFetch(`/workflow/teams/${id}`, { method: 'PATCH', token, body: JSON.stringify(body) })
}

export function deleteWorkTeam(token: string, id: string) {
  return apiFetch(`/workflow/teams/${id}`, { method: 'DELETE', token })
}

export type StageProposal = {
  name: string
  description: string
  globalStatus: OrderStatusApi
  color: string
  enabled: boolean
  action: 'add' | 'rename' | 'disable' | 'keep'
  matchId?: string
}

export function proposeWorkflow(token: string, prompt: string) {
  return apiFetch<{ proposal: StageProposal[]; diff: { added: string[]; renamed: string[]; disabled: string[] }; saved: false }>(
    '/workflow/propose',
    { method: 'POST', token, body: JSON.stringify({ prompt }) },
  )
}

export function applyWorkflow(token: string, proposal: StageProposal[]) {
  return apiFetch<WorkflowCatalog>('/workflow/apply', {
    method: 'POST',
    token,
    body: JSON.stringify({ proposal }),
  })
}
