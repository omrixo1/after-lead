import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import {
  fetchAssignmentSupervision,
  fetchConfirmationSettings,
  fetchUnreachableOrders,
  patchConfirmationSettings,
  type TenantConfirmationSettings,
} from '@/lib/confirmation-api'
import { fetchOrderSources } from '@/lib/orders-api'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n } from '@/lib/i18n'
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

const MANAGERS = new Set(['OWNER', 'TENANT_ADMIN'])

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
  const [error, setError] = useState<string | null>(null)
  const [stores, setStores] = useState<Array<{ id: string; name: string; status: string }>>([])
  const connectedStores = useMemo(
    () => stores.filter((s) => s.status === 'CONNECTED'),
    [stores],
  )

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
    ])
      .then(([s, u, sources, workflow, counts]) => {
        if (cancelled) return
        setStages(workflow.stages)
        setAssignmentCounts(counts)
        const normalized: TenantConfirmationSettings = {
          ...s,
          maxRecalls: s.maxRecalls ?? 5,
          maxRecallsAction: s.maxRecallsAction === 'cancel' ? 'cancel' : 'escalate',
        }
        setSettings(normalized)
        setBaseline(normalized)
        setUnreachable(u.items)
        setStores(sources.connections ?? [])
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
        <SettingsSection
          title={t('settings.confirmation.section.calls')}
          description={t('settings.confirmation.hint.calls')}
        >
          <div className="space-y-5">
            <div>
              <p className={cn(sx.label, 'mb-1')}>Tentatives</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <SettingsField
                  label="Tentatives sans réponse max"
                  help="Ne répond pas, Occupé, Tél. éteint. Les rappels demandés par le client ne comptent pas."
                  className="py-0"
                >
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={settings.maxAttempts}
                    onChange={(e) =>
                      setSettings((s) =>
                        s ? { ...s, maxAttempts: Number(e.target.value) || 1 } : s,
                      )
                    }
                    className={sx.control}
                  />
                </SettingsField>
                <SettingsField
                  label="Action au plafond"
                  help="Quand le plafond sans réponse est atteint."
                  className="py-0"
                >
                  <select
                    value={settings.maxAttemptsAction}
                    onChange={(e) =>
                      setSettings((s) =>
                        s
                          ? {
                              ...s,
                              maxAttemptsAction:
                                e.target.value === 'cancel' ? 'cancel' : 'unreachable',
                            }
                          : s,
                      )
                    }
                    className={sx.control}
                  >
                    <option value="unreachable">Liste Injoignables</option>
                    <option value="cancel">Annuler — motif « injoignable »</option>
                  </select>
                </SettingsField>
                <SettingsField
                  label="Reports max (client demande de rappeler)"
                  help="Rappeler / Hésitant. Au plafond : Supervision « À revoir » ou annulation."
                  className="py-0"
                >
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={settings.maxRecalls ?? 5}
                    onChange={(e) =>
                      setSettings((s) =>
                        s ? { ...s, maxRecalls: Number(e.target.value) || 1 } : s,
                      )
                    }
                    className={sx.control}
                  />
                </SettingsField>
                <SettingsField
                  label="Action au plafond (reports)"
                  help="Trop de reports client."
                  className="py-0"
                >
                  <select
                    value={settings.maxRecallsAction ?? 'escalate'}
                    onChange={(e) =>
                      setSettings((s) =>
                        s
                          ? {
                              ...s,
                              maxRecallsAction:
                                e.target.value === 'cancel' ? 'cancel' : 'escalate',
                            }
                          : s,
                      )
                    }
                    className={sx.control}
                  >
                    <option value="escalate">Remettre au responsable (À revoir)</option>
                    <option value="cancel">Annuler — motif « trop de reports »</option>
                  </select>
                </SettingsField>
              </div>
            </div>

            <div>
              <p className={cn(sx.label, 'mb-1')}>Délais de rappel</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    {
                      key: 'delayNoAnswerMin' as const,
                      label: 'Ne répond pas',
                    },
                    { key: 'delayBusyMin' as const, label: 'Occupé' },
                    { key: 'delayHesitantMin' as const, label: 'Hésitant' },
                    { key: 'delayPhoneOffMin' as const, label: 'Tél. éteint' },
                  ] as const
                ).map((f) => (
                  <SettingsField key={f.key} label={f.label} className="py-0">
                    <div className="relative">
                      <input
                        type="number"
                        min={5}
                        max={1440}
                        value={settings[f.key]}
                        onChange={(e) =>
                          setSettings((s) =>
                            s
                              ? {
                                  ...s,
                                  [f.key]: Math.max(5, Number(e.target.value) || 5),
                                }
                              : s,
                          )
                        }
                        className={cn(sx.control, 'pr-10')}
                      />
                      <span className="pointer-events-none absolute inset-y-0 end-2.5 flex items-center text-[12px] text-neutral-500">
                        min
                      </span>
                    </div>
                  </SettingsField>
                ))}
              </div>
            </div>

            <div>
              <p className={cn(sx.label, 'mb-1')}>Horaires</p>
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
          title="Résultats d'appel"
          description="Chaque résultat choisit une étape, une relance, et s’il compte comme un appel sans réponse."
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
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="text-[12px] text-[var(--settings-body,#525252)]">
                <tr>
                  <th className="py-2 pr-3">Résultat</th>
                  <th className="py-2 pr-3">Étape cible</th>
                  <th className="py-2 pr-3">Relance</th>
                  <th className="py-2 pr-3">Tentatives</th>
                  <th className="py-2 pr-3">Délai</th>
                  <th className="py-2 pr-3">Étape si échec</th>
                  <th className="py-2 pr-3">Sans réponse</th>
                  <th className="py-2">Motif</th>
                </tr>
              </thead>
              <tbody>
                {(settings.callOutcomeRules ?? []).map((rule, index) => (
                  <tr key={rule.outcome} className="border-t border-[var(--settings-border,#e5e5e5)]">
                    <td className="py-2 pr-3">{rule.label}</td>
                    <td className="py-2 pr-3">
                      <select
                        className={cn(sx.control, 'min-w-[140px]')}
                        disabled={!canManage}
                        value={rule.targetStageId ?? ''}
                        onChange={(e) => {
                          const stage = stages.find((row) => row.id === e.target.value)
                          patchRule(index, {
                            targetStageId: stage?.id ?? null,
                            targetStatus: stage?.globalStatus ?? rule.targetStatus,
                          })
                        }}
                      >
                        <option value="">Étape actuelle</option>
                        {stages
                          .filter((stage) => !rule.targetStatus || stage.globalStatus === rule.targetStatus || stage.id === rule.targetStageId)
                          .map((stage) => (
                            <option key={stage.id} value={stage.id}>
                              {stage.name}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={rule.retryable}
                        disabled={!canManage}
                        onChange={(e) =>
                          setSettings((s) => {
                            if (!s?.callOutcomeRules) return s
                            const callOutcomeRules = s.callOutcomeRules.slice()
                            callOutcomeRules[index] = { ...rule, retryable: e.target.checked }
                            return { ...s, callOutcomeRules }
                          })
                        }
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="number"
                        min={1}
                        className={cn(sx.control, 'w-20')}
                        value={rule.maxAttempts}
                        disabled={!canManage || !rule.retryable}
                        onChange={(e) =>
                          setSettings((s) => {
                            if (!s?.callOutcomeRules) return s
                            const callOutcomeRules = s.callOutcomeRules.slice()
                            callOutcomeRules[index] = { ...rule, maxAttempts: Number(e.target.value) || 1 }
                            return { ...s, callOutcomeRules }
                          })
                        }
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <div className="flex gap-1">
                        <input
                          type="number"
                          min={0}
                          className={cn(sx.control, 'w-16')}
                          value={Math.floor(rule.delayMinutes / 60)}
                          disabled={!canManage || !rule.retryable}
                          aria-label="Heures"
                          onChange={(e) =>
                            patchRule(index, {
                              delayMinutes: Number(e.target.value || 0) * 60 + (rule.delayMinutes % 60),
                            })
                          }
                        />
                        <input
                          type="number"
                          min={0}
                          max={59}
                          className={cn(sx.control, 'w-16')}
                          value={rule.delayMinutes % 60}
                          disabled={!canManage || !rule.retryable}
                          aria-label="Minutes"
                          onChange={(e) =>
                            patchRule(index, {
                              delayMinutes:
                                Math.floor(rule.delayMinutes / 60) * 60 + Number(e.target.value || 0),
                            })
                          }
                        />
                      </div>
                    </td>
                    <td className="py-2 pr-3">
                      <select
                        className={cn(sx.control, 'min-w-[140px]')}
                        disabled={!canManage || !rule.retryable}
                        value={rule.failureStageId ?? ''}
                        onChange={(e) => {
                          const stage = stages.find((row) => row.id === e.target.value)
                          patchRule(index, {
                            failureStageId: stage?.id ?? null,
                            failureStatus: stage?.globalStatus ?? rule.failureStatus,
                          })
                        }}
                      >
                        <option value="">Statut d’échec</option>
                        {stages
                          .filter(
                            (stage) =>
                              !rule.failureStatus ||
                              stage.globalStatus === rule.failureStatus ||
                              stage.id === rule.failureStageId,
                          )
                          .map((stage) => (
                            <option key={stage.id} value={stage.id}>
                              {stage.name}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={rule.countsAsNoContact}
                        disabled={!canManage}
                        aria-label="Compte comme sans réponse"
                        onChange={(e) => patchRule(index, { countsAsNoContact: e.target.checked })}
                      />
                    </td>
                    <td className="py-2">
                      <input
                        type="checkbox"
                        checked={rule.requiresReason}
                        disabled={!canManage}
                        aria-label="Motif obligatoire"
                        onChange={(e) => patchRule(index, { requiresReason: e.target.checked })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SettingsSection>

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
                    {o.unreachableAt ? new Date(o.unreachableAt).toLocaleString() : '—'}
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

/** Saisie HH:mm en 24 h (évite am/pm du type=time navigateur). */
function Time24Input({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  const normalized = /^\d{1,2}:\d{2}/.test(value) ? value.slice(0, 5) : value
  return (
    <input
      type="text"
      inputMode="numeric"
      lang="fr"
      placeholder="09:00"
      pattern="([01]?[0-9]|2[0-3]):[0-5][0-9]"
      value={normalized}
      disabled={disabled}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d:]/g, '').slice(0, 5)
        onChange(raw)
      }}
      onBlur={() => {
        const m = /^(\d{1,2}):(\d{2})$/.exec(normalized)
        if (!m) {
          onChange(DEFAULT_RANGE_START)
          return
        }
        const h = Math.min(23, Math.max(0, Number(m[1])))
        const min = Math.min(59, Math.max(0, Number(m[2])))
        onChange(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`)
      }}
      className={sx.control}
    />
  )
}
