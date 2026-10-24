import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { Link } from 'react-router-dom'
import {
  Ban,
  CheckCircle2,
  Copy,
  HelpCircle,
  MapPinOff,
  PackageX,
  Phone,
  PhoneCall,
  PhoneMissed,
  PhoneOff,
  Tag,
  XCircle,
} from 'lucide-react'

import { Button } from '@afterlead/ui'

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import type { CallOutcomeRule } from '@/lib/confirmation-api'
import {
  defaultRuleFor,
  isCustomized,
  isFinalOutcome,
  isRetryOutcome,
  OUTCOME_GROUPS,
  outcomeSentence,
  defaultStageForStatus,
} from '@/pages/settings/outcome-rules-logic'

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
import { AgentPriorityEditor } from '@/pages/settings/agent-priority-editor'
import { UpsellPointsSettingsSection } from '@/pages/settings/UpsellPointsSettingsSection'
import { fetchOrderSources } from '@/lib/orders-api'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n } from '@/lib/i18n'
import { Time24Input } from '@/components/ui/time-24-input'
import { cn } from '@/lib/utils'
import {
  CallOrderPriorityEditor,
  DEFAULT_PRIORITY_ORDER,
} from '@/pages/orders/confirmation-priority-criteria'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  SettingsToggleRow,
  sx,
  useSettingsDirty,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'
import { currentAppDateLocale } from '@/lib/date-format'

const MANAGERS = new Set(['OWNER', 'TENANT_ADMIN'])

const OUTCOME_ICONS: Record<string, { icon: ComponentType<{ className?: string }>; className: string }> = {
  confirmed: { icon: CheckCircle2, className: 'text-emerald-500' },
  cancelled: { icon: XCircle, className: 'text-red-500' },
  recall: { icon: PhoneCall, className: 'text-sky-500' },
  hesitant: { icon: HelpCircle, className: 'text-amber-500' },
  price_refuse: { icon: Tag, className: 'text-orange-500' },
  delivery_refuse: { icon: XCircle, className: 'text-orange-500' },
  busy: { icon: Phone, className: 'text-violet-500' },
  no_answer: { icon: PhoneMissed, className: 'text-violet-500' },
  phone_off: { icon: PhoneOff, className: 'text-violet-500' },
  rejected: { icon: PhoneOff, className: 'text-violet-400' },
  fake_number: { icon: Ban, className: 'text-neutral-400' },
  duplicate: { icon: Copy, className: 'text-neutral-400' },
  out_of_zone: { icon: MapPinOff, className: 'text-neutral-400' },
  do_not_call: { icon: Ban, className: 'text-neutral-400' },
  product_unavailable: { icon: PackageX, className: 'text-neutral-400' },
}


const CONFIRMATION_TIMEZONES = [
  { value: 'Africa/Tunis', label: 'Tunis (UTC+1)' },
  { value: 'Africa/Algiers', label: 'Alger (UTC+1)' },
  { value: 'Africa/Casablanca', label: 'Casablanca (UTC+0/+1)' },
  { value: 'Africa/Tripoli', label: 'Tripoli (UTC+2)' },
  { value: 'Europe/Paris', label: 'Paris (UTC+1/+2)' },
  { value: 'Europe/Brussels', label: 'Bruxelles (UTC+1/+2)' },
  { value: 'Europe/London', label: 'Londres (UTC+0/+1)' },
  { value: 'UTC', label: 'UTC' },
] as const

const ALL_DAY_START = '00:00'
const ALL_DAY_END = '24:00'
const DEFAULT_RANGE_START = '09:00'
const DEFAULT_RANGE_END = '18:00'

function isWorkdayAllDay(start: string, end: string) {
  const norm = (hm: string) => {
    const [h, m] = hm.split(':').map((x) => Number(x))
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0)
  }
  return norm(start) === 0 && norm(end) >= 23 * 60 + 59
}

export function SettingsConfirmationPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')
  const dirtyCtx = useSettingsDirty()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [settings, setSettings] = useState<TenantConfirmationSettings | null>(null)
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [statusLabels, setStatusLabels] = useState<Record<string, string>>({})
  const [editingRuleIndex, setEditingRuleIndex] = useState<number | null>(null)
  const [assignmentCounts, setAssignmentCounts] = useState<
    Array<{ userId: string; name: string; openCount: number }>
  >([])
  const [baseline, setBaseline] = useState<TenantConfirmationSettings | null>(null)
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
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [scoresComputedAt, setScoresComputedAt] = useState<string | null>(null)
  const [recalculating, setRecalculating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stores, setStores] = useState<Array<{ id: string; name: string; status: string }>>([])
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
    Promise.all([
      fetchConfirmationSettings(token),
      fetchUnreachableOrders(token),
      fetchOrderSources(token),
      fetchWorkflow(token).catch(() => ({ stages: [] as WorkflowStage[] })),
      fetchAssignmentSupervision(token).catch(
        () => [] as Array<{ userId: string; name: string; openCount: number }>,
      ),
      fetchAgentScores(token).catch(() => ({ scores: [], computedAt: null as string | null })),
    ])
      .then(([s, u, sources, workflow, counts, agentScores]) => {
        if (cancelled) return
        setStages(workflow.stages)
        const labels: Record<string, string> = {}
        for (const g of (workflow as { globalStatuses?: Array<{ status: string; label: string }> }).globalStatuses ?? []) {
          labels[g.status] = g.label
        }
        for (const stage of workflow.stages) {
          if (!labels[stage.globalStatus]) labels[stage.globalStatus] = stage.globalLabel
        }
        setStatusLabels(labels)
        setAssignmentCounts(counts)
        setSettings(s)
        setBaseline(s)
        setUnreachable(u.items)
        setStores(sources.connections ?? [])
        setScoresComputedAt(agentScores.computedAt)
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
  }, [token, canManage])

  function patchRule(index: number, patch: Partial<NonNullable<TenantConfirmationSettings['callOutcomeRules']>[number]>) {
    setSettings((current) => {
      if (!current?.callOutcomeRules) return current
      const callOutcomeRules = current.callOutcomeRules.slice()
      callOutcomeRules[index] = { ...callOutcomeRules[index], ...patch }
      return { ...current, callOutcomeRules }
    })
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
      const msg = err instanceof Error ? err.message : 'Erreur'
      setError(msg)
      showError(msg)
    } finally {
      setSaving(false)
    }
  }

  if (!canManage) {
    return (
      <div className={sx.page}>
        <SettingsPageHeader
          title={t('settings.nav.confirmation')}
          description={t('settings.confirmation.lead')}
        />
        <SettingsReadonlyBanner />
      </div>
    )
  }

  if (loading || !settings) {
    return <SettingsPageSkeleton variant="form" />
  }

  return (
    <>
      <SettingsDirtyBar
        dirty={dirty}
        saving={saving}
        error={error}
        onCancel={() => {
          if (baseline) setSettings(baseline)
          setError(null)
        }}
        onSave={() => void save()}
      />
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('settings.nav.confirmation')}
        description={t('settings.confirmation.lead')}
      />

      <div className="space-y-5">
        <SettingsSection title="Horaires d'appel">
            <div>
              <div className="grid gap-3 sm:grid-cols-2">
                <SettingsField label="Mode" className="py-0 sm:col-span-2">
                  <div
                    className="inline-flex rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 dark:border-neutral-700 dark:bg-neutral-950"
                    role="group"
                    aria-label="Mode horaires"
                  >
                    {(
                      [
                        { id: 'all' as const, label: 'Toute la journée' },
                        { id: 'range' as const, label: 'Plage horaire' },
                      ] as const
                    ).map((opt) => {
                      const allDay = isWorkdayAllDay(settings.workdayStart, settings.workdayEnd)
                      const selected = opt.id === 'all' ? allDay : !allDay
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!canManage}
                          onClick={() => {
                            if (!canManage) return
                            setSettings((s) => {
                              if (!s) return s
                              if (opt.id === 'all') {
                                return {
                                  ...s,
                                  workdayStart: ALL_DAY_START,
                                  workdayEnd: ALL_DAY_END,
                                }
                              }
                              const start = isWorkdayAllDay(s.workdayStart, s.workdayEnd)
                                ? DEFAULT_RANGE_START
                                : s.workdayStart
                              const end =
                                isWorkdayAllDay(s.workdayStart, s.workdayEnd) ||
                                s.workdayEnd === ALL_DAY_END
                                  ? DEFAULT_RANGE_END
                                  : s.workdayEnd
                              return { ...s, workdayStart: start, workdayEnd: end }
                            })
                          }}
                          className={cn(
                            'rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors',
                            selected
                              ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-800 dark:text-neutral-50'
                              : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200',
                            !canManage && 'opacity-60',
                          )}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </SettingsField>
                {!isWorkdayAllDay(settings.workdayStart, settings.workdayEnd) ? (
                  <>
                    <SettingsField
                      label="Début"
                      help="Format 24 h (09:00)."
                      className="py-0"
                    >
                      <Time24Input
                        value={settings.workdayStart}
                        disabled={!canManage}
                        onChange={(v) =>
                          setSettings((s) => (s ? { ...s, workdayStart: v } : s))
                        }
                      />
                    </SettingsField>
                    <SettingsField label="Fin" help="Format 24 h (18:00)." className="py-0">
                      <Time24Input
                        value={
                          settings.workdayEnd === ALL_DAY_END
                            ? DEFAULT_RANGE_END
                            : settings.workdayEnd
                        }
                        disabled={!canManage}
                        onChange={(v) =>
                          setSettings((s) => (s ? { ...s, workdayEnd: v } : s))
                        }
                      />
                    </SettingsField>
                  </>
                ) : null}
                <SettingsField label="Fuseau" className="py-0">
                  <select
                    value={settings.timezone}
                    disabled={!canManage}
                    onChange={(e) =>
                      setSettings((s) => (s ? { ...s, timezone: e.target.value } : s))
                    }
                    className={sx.control}
                  >
                    {CONFIRMATION_TIMEZONES.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                    {!CONFIRMATION_TIMEZONES.some((tz) => tz.value === settings.timezone) &&
                    settings.timezone ? (
                      <option value={settings.timezone}>{settings.timezone}</option>
                    ) : null}
                  </select>
                </SettingsField>
              </div>
              <p className={cn(sx.help, 'mt-2')}>
                {isWorkdayAllDay(settings.workdayStart, settings.workdayEnd)
                  ? 'Les rappels peuvent être planifiés à toute heure.'
                  : 'Les rappels hors plage sont reportés au début de la prochaine journée.'}
              </p>
            </div>
        </SettingsSection>

        <SettingsSection
          title="Répartition"
          description="File partagée ou règles ; stickiness des rappels et capacité."
        >
          <SettingsField label="Mode">
            <select
              value={settings.dispatchMode ?? 'SHARED_POOL'}
              onChange={(e) =>
                setSettings((s) =>
                  s
                    ? {
                        ...s,
                        dispatchMode: e.target.value === 'RULES' ? 'RULES' : 'SHARED_POOL',
                      }
                    : s,
                )
              }
              className={sx.control}
            >
              <option value="SHARED_POOL">File partagée</option>
              <option value="RULES">Règles</option>
            </select>
          </SettingsField>
          <label className="flex items-start gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={settings.callbackStickiness === true}
              onChange={(e) =>
                setSettings((s) => (s ? { ...s, callbackStickiness: e.target.checked } : s))
              }
              className="mt-0.5 size-3.5 accent-neutral-900"
            />
            <span>
              <span className="font-medium">Préférer le même agent</span>
              <span className="mt-0.5 block text-[12px] text-neutral-500">
                Si activé : le rappel dû va à l’agent d’origine seulement s’il est en ligne et libre ;
                sinon à n’importe qui. Désactivé (défaut) : premier agent disponible.
              </span>
            </span>
          </label>
          <SettingsField label="Max par heure (vide = illimité)">
            <input
              type="number"
              min={1}
              max={200}
              value={settings.maxPerHour ?? ''}
              placeholder="—"
              onChange={(e) =>
                setSettings((s) =>
                  s
                    ? {
                        ...s,
                        maxPerHour: e.target.value === '' ? null : Number(e.target.value) || null,
                      }
                    : s,
                )
              }
              className={sx.control}
            />
          </SettingsField>
          <SettingsField label="SLA (heures)">
            <input
              type="number"
              min={1}
              max={168}
              value={settings.slaHours ?? 24}
              disabled={!canManage}
              onChange={(e) =>
                setSettings((s) =>
                  s
                    ? { ...s, slaHours: Math.max(1, Number(e.target.value) || 24) }
                    : s,
                )
              }
              className={sx.control}
            />
          </SettingsField>
        </SettingsSection>

        <SettingsSection
          title="Ordre des appels"
          description="Choisissez quelles commandes vos agents appellent en premier."
        >
          {!canManage ? (
            <p className={sx.help}>Réglé par votre responsable</p>
          ) : null}
          <CallOrderPriorityEditor
            settings={{
              ...settings,
              priorityOrder: settings.priorityOrder?.length
                ? settings.priorityOrder
                : DEFAULT_PRIORITY_ORDER.map((i) => ({ ...i, params: { ...i.params } })),
            }}
            onChange={(next) => setSettings(next)}
            stores={stores}
            readOnly={!canManage}
            embedded
          />
          {!canManage ? null : (
            <button
              type="button"
              className="mt-2 text-[12px] text-neutral-600 underline-offset-2 hover:underline dark:text-neutral-300"
              onClick={() =>
                setSettings((s) =>
                  s
                    ? {
                        ...s,
                        prioritizeEnabled: true,
                        priorityOrder: DEFAULT_PRIORITY_ORDER.map((i) => ({
                          ...i,
                          params: { ...i.params },
                        })),
                        slaHours: 24,
                        callbackLatenessCapHours: 2,
                      }
                    : s,
                )
              }
            >
              Réinitialiser l’ordre recommandé
            </button>
          )}
          <div className="mt-4 border-t border-neutral-100 pt-4 dark:border-white/[0.06]">
            <SettingsToggleRow
              label="Autoriser les filtres agents"
              help="Si activé, les agents peuvent filtrer la file par boutique. Défaut : désactivé."
              checked={settings.allowAgentFilters === true}
              disabled={!canManage}
              onCheckedChange={(v) =>
                setSettings((s) => (s ? { ...s, allowAgentFilters: v } : s))
              }
            />
          </div>
        </SettingsSection>

        <SettingsSection
          title={t('settings.agentPriority.title')}
          description={t('settings.agentPriority.description')}
        >
          <AgentPriorityEditor
            value={settings.agentPriority ?? DEFAULT_AGENT_PRIORITY_SETTINGS}
            onChange={(agentPriority) =>
              setSettings((s) => (s ? { ...s, agentPriority } : s))
            }
            stores={stores}
            readOnly={!canManage}
            onRecalculate={() => void handleRecalculateScores()}
            recalculating={recalculating}
            lastComputedAt={scoresComputedAt}
          />
        </SettingsSection>

        <SettingsSection
          title="Script d’appel"
          description="Affiché sur la carte commande pour les agents."
        >
          <SettingsField label="Script global">
            <textarea
              rows={4}
              value={settings.callScript ?? ''}
              disabled={!canManage}
              onChange={(e) =>
                setSettings((s) => (s ? { ...s, callScript: e.target.value || null } : s))
              }
              className={cn(sx.control, 'min-h-[88px] resize-y')}
              placeholder="Bonjour, je vous appelle pour confirmer votre commande…"
            />
          </SettingsField>

          <SettingsToggleRow
            label="Script upsell"
            help="Propose un texte d’upsell sur la carte agent après le script d’appel."
            checked={settings.upsellScriptEnabled === true}
            disabled={!canManage}
            onCheckedChange={(v) =>
              setSettings((s) => (s ? { ...s, upsellScriptEnabled: v } : s))
            }
          />
          {settings.upsellScriptEnabled ? (
            <SettingsField label="Texte upsell">
              <textarea
                rows={3}
                value={settings.upsellScript ?? ''}
                disabled={!canManage}
                onChange={(e) =>
                  setSettings((s) => (s ? { ...s, upsellScript: e.target.value || null } : s))
                }
                className={cn(sx.control, 'min-h-[72px] resize-y')}
                placeholder="Puisque vous confirmez, je peux aussi vous proposer…"
              />
            </SettingsField>
          ) : null}
        </SettingsSection>

        <UpsellPointsSettingsSection canManage={canManage} />

        <SettingsSection
          title="Attribution"
          description="File partagée, ou attribution automatique dès l’entrée dans une étape."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <SettingsField label="Mode d'attribution">
              <select
                className={sx.control}
                disabled={!canManage}
                value={settings.assignmentMode ?? 'SHARED_POOL'}
                onChange={(e) =>
                  setSettings((s) =>
                    s ? { ...s, assignmentMode: e.target.value === 'PUSH' ? 'PUSH' : 'SHARED_POOL' } : s,
                  )
                }
              >
                <option value="SHARED_POOL">File partagée</option>
                <option value="PUSH">Attribution automatique</option>
              </select>
            </SettingsField>
            <SettingsField label="Répartition">
              <select
                className={sx.control}
                disabled={!canManage || settings.assignmentMode !== 'PUSH'}
                value={settings.assignmentSplit ?? 'round_robin'}
                onChange={(e) =>
                  setSettings((s) =>
                    s
                      ? {
                          ...s,
                          assignmentSplit: e.target.value as TenantConfirmationSettings['assignmentSplit'],
                        }
                      : s,
                  )
                }
              >
                <option value="round_robin">Équitable</option>
                <option value="weighted">Pondérée (% par membre)</option>
                <option value="confirm_rate">Par taux de confirmation</option>
              </select>
            </SettingsField>
            <SettingsField label="Limite par personne (par étape)">
              <input
                type="number"
                min={1}
                className={sx.control}
                disabled={!canManage || settings.assignmentMode !== 'PUSH'}
                value={settings.assignmentMaxOpen ?? 20}
                onChange={(e) =>
                  setSettings((s) => (s ? { ...s, assignmentMaxOpen: Number(e.target.value) || 20 } : s))
                }
              />
            </SettingsField>
            <SettingsField label="Hors ligne depuis (minutes)">
              <input
                type="number"
                min={1}
                className={sx.control}
                disabled={!canManage || settings.assignmentMode !== 'PUSH'}
                value={settings.assignmentOfflineMin ?? 15}
                onChange={(e) =>
                  setSettings((s) => (s ? { ...s, assignmentOfflineMin: Number(e.target.value) || 15 } : s))
                }
              />
            </SettingsField>
          </div>
          <SettingsToggleRow
            label="Ensuite, montrer la file partagée"
            help="Après ses commandes attribuées, l’agent voit aussi le pool non attribué."
            checked={settings.assignmentShowPool === true}
            disabled={!canManage || settings.assignmentMode !== 'PUSH'}
            onCheckedChange={(checked) =>
              setSettings((s) => (s ? { ...s, assignmentShowPool: checked } : s))
            }
          />
          <p className="mt-3 text-[13px] text-[var(--settings-body,#525252)]">
            Les équipes par étape se règlent dans Workflow des commandes. Seuls les membres en ligne et
            sous la limite reçoivent des commandes ; un client récurrent revient à son agent s’il est
            disponible.
          </p>
          {assignmentCounts.length > 0 ? (
            <ul className="mt-3 divide-y divide-[var(--settings-border,#e5e5e5)] text-[13px]">
              {assignmentCounts.map((row) => (
                <li key={row.userId} className="flex items-center justify-between py-2">
                  <span>{row.name}</span>
                  <span>{row.openCount} commande(s) ouverte(s)</span>
                </li>
              ))}
            </ul>
          ) : null}
        </SettingsSection>

        <SettingsSection
          title="File d'appels"
          description="Ordre d'arrivée des commandes dans la file et comportement après un appel sans réponse."
        >
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <SettingsField label="Ordre de la file">
              <select
                className={sx.control}
                value={settings.queueOrder ?? 'priority'}
                disabled={!canManage}
                onChange={(e) =>
                  setSettings((s) =>
                    s ? { ...s, queueOrder: e.target.value as TenantConfirmationSettings['queueOrder'] } : s,
                  )
                }
              >
                <option value="recent">Récentes d’abord</option>
                <option value="oldest">Anciennes d’abord</option>
                <option value="priority">Priorisation</option>
              </select>
            </SettingsField>
            <SettingsToggleRow
              label="Réattribuer après un appel sans réponse"
              help="L’agent suivant prend la commande après un résultat sans contact."
              checked={settings.reassignAfterNoAnswer === true}
              disabled={!canManage}
              onCheckedChange={(checked) =>
                setSettings((s) => (s ? { ...s, reassignAfterNoAnswer: checked } : s))
              }
            />
            <SettingsToggleRow
              label="Enregistrement des appels"
              help="Bientôt"
              checked={false}
              disabled
              onCheckedChange={() => undefined}
            />
          </div>
        </SettingsSection>

        <SettingsSection
          title={t('settings.outcomes.title')}
          description={t('settings.outcomes.description')}
        >
          <div>
            <div className="mb-2 flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!canManage || !settings.callOutcomeDefaults?.length}
                onClick={() =>
                  setSettings((s) =>
                    s?.callOutcomeDefaults
                      ? {
                          ...s,
                          callOutcomeRules: s.callOutcomeDefaults.map((r) => ({ ...r })),
                        }
                      : s,
                  )
                }
              >
                {t('settings.outcomes.resetAll')}
              </Button>
            </div>
            {OUTCOME_GROUPS.map((group) => {
              const rows = (settings.callOutcomeRules ?? [])
                .map((rule, index) => ({ rule, index }))
                .filter(({ rule }) => group.outcomes.includes(rule.outcome))
              if (rows.length === 0) return null
              return (
                <div key={group.id} className="mb-2">
                  <p className="px-1 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-neutral-400 first:pt-1">
                    {t(`settings.outcomes.group.${group.id}` as 'settings.outcomes.group.contact')}
                  </p>
                  <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700">
                    {rows.map(({ rule, index }) => (
                      <OutcomeSummaryRow
                        key={rule.outcome}
                        rule={rule}
                        customized={isCustomized(rule, settings.callOutcomeDefaults)}
                        sentence={outcomeSentence(rule, stages, statusLabels, (key, vars) =>
                          t(key as 'settings.outcomes.title', vars),
                        )}
                        disabled={!canManage}
                        onEdit={() => setEditingRuleIndex(index)}
                      />
                    ))}
                  </div>
                </div>
              )
            })}
            {(settings.callOutcomeRules ?? []).some(
              (rule) => !OUTCOME_GROUPS.some((g) => g.outcomes.includes(rule.outcome)),
            ) ? (
              <div className="mb-2">
                <p className="px-1 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                  {t('settings.outcomes.group.other')}
                </p>
                <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700">
                  {(settings.callOutcomeRules ?? [])
                    .map((rule, index) => ({ rule, index }))
                    .filter(({ rule }) => !OUTCOME_GROUPS.some((g) => g.outcomes.includes(rule.outcome)))
                    .map(({ rule, index }) => (
                      <OutcomeSummaryRow
                        key={rule.outcome}
                        rule={rule}
                        customized={isCustomized(rule, settings.callOutcomeDefaults)}
                        sentence={outcomeSentence(rule, stages, statusLabels, (key, vars) =>
                          t(key as 'settings.outcomes.title', vars),
                        )}
                        disabled={!canManage}
                        onEdit={() => setEditingRuleIndex(index)}
                      />
                    ))}
                </div>
              </div>
            ) : null}
          </div>
        </SettingsSection>

        {editingRuleIndex != null && settings.callOutcomeRules?.[editingRuleIndex] ? (
          <OutcomeRuleDrawer
            rule={settings.callOutcomeRules[editingRuleIndex]}
            stages={stages}
            statusLabels={statusLabels}
            defaults={settings.callOutcomeDefaults}
            canManage={canManage}
            onClose={() => setEditingRuleIndex(null)}
            onApply={(next) => {
              patchRule(editingRuleIndex, next)
              setEditingRuleIndex(null)
            }}
          />
        ) : null}

        <SettingsSection
          title="Injoignables"
          description="Commandes sorties de la file après le plafond de tentatives."
        >
          {unreachable.length === 0 ? (
            <p className="text-[13px] text-[var(--settings-body,#525252)]">
              Aucune commande pour l’instant.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--settings-border,#e5e5e5)] text-[13px]">
              {unreachable.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <Link
                      to={`/app/orders?open=${o.id}`}
                      className="font-medium text-[var(--settings-title,#171717)] underline-offset-2 hover:underline"
                    >
                      {formatOrderRef(o.externalNumber, o.id)}
                    </Link>
                    <div className="text-[12px] text-[var(--settings-body,#525252)]">
                      {o.customerName} · {o.phone} · {o.attemptCount} tent.
                    </div>
                  </div>
                  <span className="text-[12px] text-[var(--settings-body,#525252)]">
                    {o.unreachableAt ? new Date(o.unreachableAt).toLocaleString(currentAppDateLocale()) : '—'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SettingsSection>
      </div>

      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
    </div>
    </>
  )
}


/**
 * Ligne résumé d’un résultat d’appel (56 px) : icône + nom, phrase en
 * français clair générée depuis la règle, badge « Personnalisé » si la
 * règle s’écarte du défaut, bouton Modifier → drawer d’édition.
 */
function OutcomeSummaryRow({
  rule,
  customized,
  sentence,
  disabled,
  onEdit,
}: {
  rule: CallOutcomeRule
  customized: boolean
  sentence: string
  disabled: boolean
  onEdit: () => void
}) {
  const { t } = useI18n()
  const meta = OUTCOME_ICONS[rule.outcome] ?? { icon: Phone, className: 'text-neutral-400' }
  const Icon = meta.icon
  return (
    <div
      className={cn(
        'flex h-14 items-center gap-3 border-b border-neutral-100 px-3 last:border-b-0 dark:border-white/[0.06]',
        !disabled && 'cursor-pointer transition-colors hover:bg-neutral-50 dark:hover:bg-white/[0.03]',
      )}
      onClick={disabled ? undefined : onEdit}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Icon className={cn('size-4 shrink-0', meta.className)} />
        <span className="truncate whitespace-nowrap text-[13px] font-medium text-neutral-800 dark:text-neutral-100">
          {rule.label.replace(/\s*\(.*\)$/, '')}
        </span>
        {customized ? (
          <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
            {t('settings.outcomes.customized')}
          </span>
        ) : null}
      </span>
      <span className="min-w-0 flex-1 truncate text-[13px] text-neutral-500 dark:text-neutral-400">
        {sentence}
      </span>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="shrink-0"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation()
          onEdit()
        }}
      >
        {t('settings.outcomes.edit')}
      </Button>
    </div>
  )
}

/** Options d’étapes groupées par statut système (optgroup = libellé du statut). */
function StageOptions({ stages, includeId }: { stages: WorkflowStage[]; includeId?: string | null }) {
  const groups = new Map<string, { label: string; stages: WorkflowStage[] }>()
  for (const stage of stages) {
    if (!stage.enabled && stage.id !== includeId) continue
    const group = groups.get(stage.globalStatus) ?? { label: stage.globalLabel, stages: [] }
    group.stages.push(stage)
    groups.set(stage.globalStatus, group)
  }
  return (
    <>
      {[...groups.values()].map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.stages.map((stage) => (
            <option key={stage.id} value={stage.id}>
              {stage.name}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  )
}

/**
 * Drawer d’édition d’UN résultat d’appel : phrase d’aperçu en direct,
 * étape cible (jamais « Étape actuelle » pour une issue finale), champs
 * de relance pour les issues concernées, « étape si échec » obligatoire.
 */
function OutcomeRuleDrawer({
  rule,
  stages,
  statusLabels,
  defaults,
  canManage,
  onClose,
  onApply,
}: {
  rule: CallOutcomeRule
  stages: WorkflowStage[]
  statusLabels: Record<string, string>
  defaults: CallOutcomeRule[] | undefined
  canManage: boolean
  onClose: () => void
  onApply: (next: CallOutcomeRule) => void
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<CallOutcomeRule>(() => {
    const base = { ...rule }
    // Pré-remplit une étape si échec héritée vide (le serveur normalise aussi).
    if (isRetryOutcome(base.outcome) && !base.failureStageId && !base.failureStatus) {
      base.failureStatus =
        base.outcome === 'recall' || base.outcome === 'hesitant' ? 'CANCELLED' : 'UNREACHABLE'
    }
    return base
  })
  const [unit, setUnit] = useState<'min' | 'h'>(
    draft.delayMinutes >= 60 && draft.delayMinutes % 60 === 0 ? 'h' : 'min',
  )
  const retry = isRetryOutcome(draft.outcome)
  const failureMissing = retry && !draft.failureStageId && !draft.failureStatus
  const sentence = outcomeSentence(draft, stages, statusLabels, (key, vars) =>
    t(key as 'settings.outcomes.title', vars),
  )
  const delayValue = unit === 'h' ? Math.round(draft.delayMinutes / 60) : draft.delayMinutes

  const stagePatch = (stageId: string) => {
    const stage = stages.find((s) => s.id === stageId)
    return stage
      ? { targetStageId: stage.id, targetStatus: stage.globalStatus }
      : { targetStageId: null, targetStatus: null }
  }
  const failurePatch = (stageId: string) => {
    const stage = stages.find((s) => s.id === stageId)
    return stage
      ? { failureStageId: stage.id, failureStatus: stage.globalStatus }
      : { failureStageId: null, failureStatus: null }
  }
  // Valeur affichée : l’étape choisie, sinon l’étape par défaut du statut
  // visé (« Étape actuelle » seulement si aucun statut n’est visé).
  const effectiveTargetId =
    draft.targetStageId ?? defaultStageForStatus(stages, draft.targetStatus)?.id ?? ''
  const effectiveFailureId =
    draft.failureStageId ?? defaultStageForStatus(stages, draft.failureStatus)?.id ?? ''

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent side="right" className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{rule.label.replace(/\s*\(.*\)$/, '')}</SheetTitle>
          <SheetDescription className="rounded-lg bg-neutral-50 px-3 py-2 text-[13px] text-neutral-700 dark:bg-neutral-800/60 dark:text-neutral-200">
            {sentence}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 overflow-y-auto px-4">
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-neutral-500">
              {t('settings.outcomes.drawer.targetStage')}
            </span>
            <select
              className={cn(sx.control, 'w-full')}
              disabled={!canManage}
              value={effectiveTargetId}
              onChange={(e) => setDraft((d) => ({ ...d, ...stagePatch(e.target.value) }))}
            >
              {!isFinalOutcome(draft.outcome) ? (
                <option value="">{t('settings.outcomes.drawer.currentStage')}</option>
              ) : null}
              <StageOptions stages={stages} includeId={draft.targetStageId} />
            </select>
          </label>

          {retry ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-neutral-500">
                    {t('settings.outcomes.drawer.delay')}
                  </span>
                  <span className="flex">
                    <input
                      type="number"
                      min={0}
                      className={cn(sx.control, 'min-w-0 flex-1 rounded-r-none')}
                      disabled={!canManage}
                      value={delayValue}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0)
                        setDraft((d) => ({ ...d, delayMinutes: unit === 'h' ? v * 60 : v }))
                      }}
                    />
                    <select
                      className={cn(sx.control, 'w-[72px] shrink-0 rounded-l-none border-l-0 px-2')}
                      disabled={!canManage}
                      value={unit}
                      aria-label={t('settings.outcomes.drawer.delay')}
                      onChange={(e) => setUnit(e.target.value === 'h' ? 'h' : 'min')}
                    >
                      <option value="min">{t('settings.outcomes.unit.min')}</option>
                      <option value="h">{t('settings.outcomes.unit.hour')}</option>
                    </select>
                  </span>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-neutral-500">
                    {t('settings.outcomes.drawer.maxAttempts')}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    className={cn(sx.control, 'w-full')}
                    disabled={!canManage}
                    value={draft.maxAttempts}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        maxAttempts: Math.min(20, Math.max(1, Number(e.target.value) || 1)),
                      }))
                    }
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-neutral-500">
                  {t('settings.outcomes.drawer.then')}
                </span>
                <select
                  className={cn(sx.control, 'w-full')}
                  disabled={!canManage}
                  value={effectiveFailureId}
                  aria-invalid={failureMissing}
                  onChange={(e) => setDraft((d) => ({ ...d, ...failurePatch(e.target.value) }))}
                >
                  {effectiveFailureId === '' ? (
                    <option value="">{t('settings.outcomes.drawer.failureRequired')}</option>
                  ) : null}
                  <StageOptions stages={stages} includeId={draft.failureStageId} />
                </select>
                {failureMissing ? (
                  <span className="mt-1 block text-[12px] text-red-600 dark:text-red-400">
                    {t('settings.outcomes.drawer.failureRequired')}
                  </span>
                ) : null}
              </label>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-neutral-700 dark:text-neutral-200">
                  {t('settings.outcomes.drawer.countsAsNoContact')}
                </span>
                <Switch
                  size="sm"
                  checked={draft.countsAsNoContact}
                  disabled={!canManage}
                  onCheckedChange={(v) => setDraft((d) => ({ ...d, countsAsNoContact: v }))}
                />
              </div>
            </>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-neutral-700 dark:text-neutral-200">
              {t('settings.outcomes.drawer.requiresReason')}
            </span>
            <Switch
              size="sm"
              checked={draft.requiresReason}
              disabled={!canManage}
              onCheckedChange={(v) => setDraft((d) => ({ ...d, requiresReason: v }))}
            />
          </div>
        </div>

        <SheetFooter className="flex-row items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mr-auto"
            disabled={!canManage || !defaultRuleFor(draft.outcome, defaults)}
            onClick={() => {
              const def = defaultRuleFor(draft.outcome, defaults)
              if (def) {
                setDraft({ ...def })
                setUnit(def.delayMinutes >= 60 && def.delayMinutes % 60 === 0 ? 'h' : 'min')
              }
            }}
          >
            {t('settings.outcomes.resetDefault')}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {t('settings.outcomes.drawer.cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!canManage || failureMissing}
            onClick={() => {
              // Pour une finale, la cible choisie est toujours explicite
              // (étape par défaut du statut si aucun choix ne résout).
              const next =
                isFinalOutcome(draft.outcome) && effectiveTargetId
                  ? { ...draft, ...stagePatch(effectiveTargetId) }
                  : draft
              onApply(next)
            }}
          >
            {t('settings.outcomes.drawer.save')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
