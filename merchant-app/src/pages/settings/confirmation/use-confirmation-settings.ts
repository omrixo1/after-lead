import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  DEFAULT_AGENT_PRIORITY_SETTINGS,
  fetchAgentScores,
  fetchAssignmentSupervision,
  fetchConfirmationSettings,
  fetchUnreachableOrders,
  patchConfirmationSettings,
  recomputeAgentScores,
  type TenantConfirmationSettings,
} from '@/lib/confirmation-api'
import { fetchOrderSources } from '@/lib/orders-api'
import { fetchWorkTeamsDetailed } from '@/lib/team-api'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { useI18n } from '@/lib/i18n'
import { workflowStatusKey } from '@/lib/stage-label'
import {
  useSettingsDirty,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'
import { MANAGERS } from '@/pages/settings/confirmation/confirmation-shared'

export type ConfirmationLoadOpts = {
  /** Boutiques (priorité / routage). */
  stores?: boolean
  /** Scores agents. */
  scores?: boolean
  /** File injoignables. */
  unreachable?: boolean
  /** Supervision attribution. */
  assignment?: boolean
  /** Workflow (résultats d’appel). */
  workflow?: boolean
  /** Équipes de travail (routage). */
  teams?: boolean
}

/**
 * Charge / enregistre les réglages Confirmation pour une sous-page.
 * Dirty + barre sticky + garde de navigation non enregistrée.
 */
export function useConfirmationSettings(opts: ConfirmationLoadOpts = {}) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')
  const dirtyCtx = useSettingsDirty()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [settings, setSettings] = useState<TenantConfirmationSettings | null>(null)
  const [baseline, setBaseline] = useState<TenantConfirmationSettings | null>(null)
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [rawStatusLabels, setStatusLabels] = useState<Record<string, string>>({})
  const statusLabels = useMemo(() => {
    const labels: Record<string, string> = {}
    for (const [status, label] of Object.entries(rawStatusLabels)) {
      const key = workflowStatusKey(status)
      labels[status] = key ? t(key) : label
    }
    return labels
  }, [rawStatusLabels, t])
  const [assignmentCounts, setAssignmentCounts] = useState<
    Array<{ userId: string; name: string; openCount: number }>
  >([])
  const [unreachable, setUnreachable] = useState<
    Array<{
      id: string
      externalNumber: string | null
      customerName: string
      phone: string
      attemptCount: number
      unreachableAt: string | null
      total: number
      currency: string
    }>
  >([])
  const [stores, setStores] = useState<Array<{ id: string; name: string; status: string }>>([])
  const [teams, setTeams] = useState<Array<{ id: string; name: string }>>([])
  const [scoresComputedAt, setScoresComputedAt] = useState<string | null>(null)
  const [recalculating, setRecalculating] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = useMemo(() => {
    if (!settings || !baseline) return false
    return JSON.stringify(settings) !== JSON.stringify(baseline)
  }, [settings, baseline])

  useUnsavedGuard(dirty && canManage)
  useEffect(() => {
    dirtyCtx?.setDirty(dirty && canManage)
    return () => dirtyCtx?.setDirty(false)
  }, [dirty, canManage, dirtyCtx])

  useEffect(() => {
    if (!token) {
      setLoading(false)
      return
    }
    if (!canManage) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    const tasks: Promise<unknown>[] = [fetchConfirmationSettings(token)]
    const idx = { settings: 0 } as Record<string, number>
    let next = 1
    if (opts.unreachable) {
      idx.unreachable = next++
      tasks.push(fetchUnreachableOrders(token))
    }
    if (opts.stores) {
      idx.stores = next++
      tasks.push(fetchOrderSources(token))
    }
    if (opts.workflow) {
      idx.workflow = next++
      tasks.push(fetchWorkflow(token).catch(() => ({ stages: [] as WorkflowStage[] })))
    }
    if (opts.assignment) {
      idx.assignment = next++
      tasks.push(
        fetchAssignmentSupervision(token).catch(
          () => [] as Array<{ userId: string; name: string; openCount: number }>,
        ),
      )
    }
    if (opts.scores) {
      idx.scores = next++
      tasks.push(
        fetchAgentScores(token).catch(() => ({ scores: [], computedAt: null as string | null })),
      )
    }
    if (opts.teams) {
      idx.teams = next++
      tasks.push(
        fetchWorkTeamsDetailed(token).catch(() => ({ teams: [] as Array<{ id: string; name: string }> })),
      )
    }

    Promise.all(tasks)
      .then((results) => {
        if (cancelled) return
        const s = results[0] as TenantConfirmationSettings
        setSettings(s)
        setBaseline(s)
        if (opts.unreachable) {
          const u = results[idx.unreachable!] as { items: typeof unreachable }
          setUnreachable(u.items)
        }
        if (opts.stores) {
          const sources = results[idx.stores!] as {
            connections?: Array<{ id: string; name: string; status: string }>
          }
          setStores(sources.connections ?? [])
        }
        if (opts.workflow) {
          const workflow = results[idx.workflow!] as {
            stages: WorkflowStage[]
            globalStatuses?: Array<{ status: string; label: string }>
          }
          setStages(workflow.stages)
          const labels: Record<string, string> = {}
          for (const g of workflow.globalStatuses ?? []) {
            labels[g.status] = g.label
          }
          for (const stage of workflow.stages) {
            if (!labels[stage.globalStatus]) labels[stage.globalStatus] = stage.globalLabel
          }
          setStatusLabels(labels)
        }
        if (opts.assignment) {
          setAssignmentCounts(
            results[idx.assignment!] as Array<{ userId: string; name: string; openCount: number }>,
          )
        }
        if (opts.scores) {
          const agentScores = results[idx.scores!] as { computedAt: string | null }
          setScoresComputedAt(agentScores.computedAt)
        }
        if (opts.teams) {
          const tw = results[idx.teams!] as { teams: Array<{ id: string; name: string }> }
          setTeams(tw.teams.map((x) => ({ id: x.id, name: x.name })))
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // opts flags are stable per page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, canManage])

  async function save() {
    if (!token || !settings) return
    setSaving(true)
    setError(null)
    try {
      const next = await patchConfirmationSettings(token, settings)
      setSettings(next)
      setBaseline(next)
      showSuccess(t('settings.confirmation.updated'))
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('common.error')
      setError(msg)
      showError(msg)
    } finally {
      setSaving(false)
    }
  }

  async function handleRecalculateScores() {
    if (!token) return
    setRecalculating(true)
    try {
      const res = await recomputeAgentScores(token)
      setScoresComputedAt(res.computedAt)
      showSuccess(t('settings.agentPriority.recalculated'))
    } catch (err) {
      showError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setRecalculating(false)
    }
  }

  function cancel() {
    if (baseline) setSettings(baseline)
    setError(null)
  }

  return {
    t,
    canManage,
    settings,
    setSettings,
    baseline,
    stages,
    statusLabels,
    assignmentCounts,
    unreachable,
    stores,
    teams,
    scoresComputedAt,
    recalculating,
    loading,
    saving,
    error,
    dirty,
    toast,
    dismiss,
    showSuccess,
    showError,
    save,
    cancel,
    handleRecalculateScores,
    defaultAgentPriority: DEFAULT_AGENT_PRIORITY_SETTINGS,
  }
}
