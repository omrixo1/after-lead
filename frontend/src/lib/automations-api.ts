import { apiFetch } from '@/lib/api'

export type AutomationExecution = {
  id: string
  orderId: string | null
  dryRun: boolean
  status: string
  detail: unknown
  createdAt: string
}

export type AutomationRule = {
  id: string
  name: string
  enabled: boolean
  templateKey: string | null
  trigger: unknown
  conditions: unknown
  actions: unknown
  executions: AutomationExecution[]
}

export function fetchAutomations(token: string) {
  return apiFetch<AutomationRule[]>('/automations', { token })
}

export function installAutomationTemplates(token: string) {
  return apiFetch<AutomationRule[]>('/automations/templates', { token, method: 'POST' })
}

export function setAutomationEnabled(token: string, id: string, enabled: boolean) {
  return apiFetch<AutomationRule>(`/automations/${id}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify({ enabled }),
  })
}

export function dryRunAutomation(token: string, id: string) {
  return apiFetch<{ tested: number; matches: string[] }>(`/automations/${id}/dry-run`, {
    token,
    method: 'POST',
  })
}
