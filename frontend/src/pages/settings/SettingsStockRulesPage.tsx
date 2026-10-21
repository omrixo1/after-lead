import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Loader2, Plus } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Dialog } from '@/components/ui/dialog'
import {
  DropdownMenuItem,
  RowActions,
} from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { fetchInventorySettings, patchInventorySettings } from '@/lib/inventory-api'
import type { OrderStatusApi } from '@/lib/orders-api'
import {
  STOCK_BUCKETS,
  STOCK_BUCKET_LABEL,
  STOCK_RULE_ACTIONS,
  STOCK_RULE_ACTION_LABEL,
  createStockRule,
  deleteStockRule,
  fetchStockRules,
  stockRuleSentence,
  updateStockRule,
  type StockBucket,
  type StockRuleAction,
  type StockRuleView,
} from '@/lib/stock-rules-api'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { cn } from '@/lib/utils'
import {
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsToast,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'

type Draft = {
  id?: string
  trigger: string // "stage:<id>" | "status:<STATUS>"
  action: StockRuleAction
  fromBucket: StockBucket
  toBucket: StockBucket
  undoPrevious: boolean
}

const EMPTY_DRAFT: Draft = {
  trigger: 'status:CONFIRMED',
  action: 'RESERVE',
  fromBucket: 'DISPONIBLE',
  toBucket: 'ENGAGE',
  undoPrevious: false,
}

function BucketChip({ bucket }: { bucket: StockBucket }) {
  return (
    <span className="inline-flex items-center rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11.5px] font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
      {STOCK_BUCKET_LABEL[bucket]}
    </span>
  )
}

export function SettingsStockRulesPage() {
  const { token, user } = useAuth()
  const canManage = canManageApps(user)
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [rules, setRules] = useState<StockRuleView[]>([])
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [globals, setGlobals] = useState<Array<{ status: OrderStatusApi; label: string; color: string }>>([])
  const [reorderPoint, setReorderPoint] = useState('')
  const [savedReorderPoint, setSavedReorderPoint] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [savingDraft, setSavingDraft] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<StockRuleView | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  async function reload() {
    if (!token) return
    const [ruleData, workflow, settings] = await Promise.all([
      fetchStockRules(token),
      fetchWorkflow(token),
      fetchInventorySettings(token),
    ])
    setRules(ruleData.items)
    setStages(workflow.stages)
    setGlobals(workflow.globalStatuses)
    const rp = String(settings.defaultReorderPoint ?? 0)
    setReorderPoint(rp)
    setSavedReorderPoint(rp)
  }

  useEffect(() => {
    if (!token) return
    setLoading(true)
    reload()
      .catch((err) => setError(err instanceof Error ? err.message : 'Erreur'))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const stageById = useMemo(() => new Map(stages.map((s) => [s.id, s])), [stages])
  const globalByStatus = useMemo(() => new Map(globals.map((g) => [g.status, g])), [globals])

  function dotColor(rule: StockRuleView): string {
    if (rule.triggerStageId) return stageById.get(rule.triggerStageId)?.color ?? '#a3a3a3'
    if (rule.triggerStatus) return globalByStatus.get(rule.triggerStatus)?.color ?? '#a3a3a3'
    return '#a3a3a3'
  }

  function triggerLabelFor(value: string): string {
    if (value.startsWith('stage:')) {
      return stageById.get(value.slice(6))?.name ?? 'Étape'
    }
    const status = value.slice(7) as OrderStatusApi
    return globalByStatus.get(status)?.label ?? status
  }

  async function onToggle(rule: StockRuleView, enabled: boolean) {
    if (!token || !canManage) return
    setBusyId(rule.id)
    setError(null)
    try {
      await updateStockRule(token, rule.id, { enabled })
      setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled } : r)))
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur'
      setError(msg)
      showError(msg)
    } finally {
      setBusyId(null)
    }
  }

  function openCreate() {
    setDraft({ ...EMPTY_DRAFT })
    setDraftError(null)
  }

  function openEdit(rule: StockRuleView) {
    setDraft({
      id: rule.id,
      trigger: rule.triggerStageId ? `stage:${rule.triggerStageId}` : `status:${rule.triggerStatus ?? 'CONFIRMED'}`,
      action: rule.action,
      fromBucket: rule.fromBucket ?? 'DISPONIBLE',
      toBucket: rule.toBucket ?? 'ENGAGE',
      undoPrevious: rule.undoPrevious,
    })
    setDraftError(null)
  }

  async function saveDraft() {
    if (!token || !draft || !canManage) return
    setSavingDraft(true)
    setDraftError(null)
    const body = {
      triggerStageId: draft.trigger.startsWith('stage:') ? draft.trigger.slice(6) : null,
      triggerStatus: draft.trigger.startsWith('status:')
        ? (draft.trigger.slice(7) as OrderStatusApi)
        : null,
      action: draft.action,
      fromBucket: draft.action === 'CUSTOM' ? draft.fromBucket : null,
      toBucket: draft.action === 'CUSTOM' ? draft.toBucket : null,
      undoPrevious: draft.action === 'CUSTOM' ? draft.undoPrevious : false,
    }
    try {
      if (draft.id) await updateStockRule(token, draft.id, body)
      else await createStockRule(token, body)
      setDraft(null)
      await reload()
      showSuccess(draft.id ? 'Règle mise à jour' : 'Règle créée')
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setSavingDraft(false)
    }
  }

  async function confirmDelete() {
    if (!token || !pendingDelete) return
    try {
      await deleteStockRule(token, pendingDelete.id)
      setPendingDelete(null)
      await reload()
      showSuccess('Règle supprimée')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur'
      setPendingDelete(null)
      setError(msg)
      showError(msg)
    }
  }

  async function saveReorderPoint() {
    if (!token || !canManage) return
    const value = Math.max(0, Math.floor(Number(reorderPoint) || 0))
    try {
      await patchInventorySettings(token, { defaultReorderPoint: value })
      setReorderPoint(String(value))
      setSavedReorderPoint(String(value))
      showSuccess('Seuil d’alerte enregistré')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Erreur')
    }
  }

  if (loading) return <SettingsPageSkeleton variant="form" />

  return (
    <div>
      {!canManage ? <SettingsReadonlyBanner /> : null}
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : null}

      {/* Alerte stock bas par défaut */}
      <section className={cn(sx.card, 'mb-5')}>
        <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
          Alerte stock bas par défaut
        </h2>
        <p className="mt-1 text-[13px] text-neutral-600 dark:text-neutral-300">
          Quand le stock disponible d’un produit passe sous ce seuil, il est signalé comme bas.
          Mettez 0 pour désactiver. Chaque produit peut avoir son propre seuil dans l’Inventaire.
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className={sx.label}>Seuil par défaut</span>
            <span className="relative mt-1.5 block max-w-[200px]">
              <input
                type="number"
                min={0}
                disabled={!canManage}
                value={reorderPoint}
                onChange={(e) => setReorderPoint(e.target.value)}
                className={cn(sx.control, 'pe-16')}
              />
              <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-[12px] text-neutral-500">
                unités
              </span>
            </span>
          </label>
          <button
            type="button"
            className={sx.btnPrimary}
            disabled={!canManage || reorderPoint === savedReorderPoint}
            onClick={() => void saveReorderPoint()}
          >
            Enregistrer
          </button>
        </div>
      </section>

      {/* Tableau des règles */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">Règles</h2>
          <p className="mt-0.5 text-[13px] text-neutral-600 dark:text-neutral-300">
            Ce qui arrive au stock quand une commande change d’étape. Les modifications ne
            s’appliquent qu’aux prochaines transitions — jamais aux commandes déjà traitées.
          </p>
        </div>
        <button type="button" className={sx.btnPrimary} disabled={!canManage} onClick={openCreate}>
          <Plus className="size-4" />
          Nouvelle règle
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
        <table className="w-full min-w-[720px] text-[13px]">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-700">
              <th className="px-4 py-2.5 font-medium">Règle</th>
              <th className="px-3 py-2.5 font-medium">Mouvement</th>
              <th className="px-3 py-2.5 font-medium">Source</th>
              <th className="w-px whitespace-nowrap px-3 py-2.5 text-right font-medium">Activée</th>
              <th className="w-12 px-2 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {rules.map((rule) => (
              <tr
                key={rule.id}
                className="border-b border-neutral-100 last:border-0 dark:border-white/[0.06]"
              >
                <td className="px-4 py-3">
                  <div className="flex items-start gap-2.5">
                    <span
                      aria-hidden
                      className="mt-1.5 size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: dotColor(rule) }}
                    />
                    <div className="min-w-0">
                      <div className="font-medium text-neutral-900 dark:text-neutral-50">
                        {rule.triggerLabel}
                        <span className="font-normal text-neutral-400"> → </span>
                        {STOCK_RULE_ACTION_LABEL[rule.action]}
                      </div>
                      <p className="mt-0.5 text-[12.5px] leading-4 text-neutral-500 dark:text-neutral-400">
                        {rule.sentence}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3">
                  {rule.movement.kind === 'move' && rule.movement.from && rule.movement.to ? (
                    <span className="inline-flex items-center gap-1.5">
                      <BucketChip bucket={rule.movement.from} />
                      <ArrowRight className="size-3.5 text-neutral-400" />
                      <BucketChip bucket={rule.movement.to} />
                    </span>
                  ) : rule.movement.kind === 'undo' ? (
                    <span className="text-[12.5px] text-neutral-600 dark:text-neutral-300">
                      Annule les mouvements précédents
                    </span>
                  ) : (
                    <span className="text-[12.5px] text-neutral-400">Aucun</span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <span className="inline-flex rounded-full bg-neutral-100 px-2 py-0.5 text-[11.5px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                    {rule.isDefault ? 'Par défaut' : 'Personnalisée'}
                  </span>
                </td>
                <td className="px-3 py-3 text-right">
                  <Switch
                    size="sm"
                    checked={rule.enabled}
                    disabled={!canManage || busyId === rule.id}
                    onCheckedChange={(v) => void onToggle(rule, v)}
                    aria-label={`Activer la règle ${rule.triggerLabel}`}
                  />
                </td>
                <td className="w-12 px-2 py-3 text-right">
                  <RowActions label={`Actions pour ${rule.triggerLabel}`}>
                    <DropdownMenuItem disabled={!canManage} onSelect={() => openEdit(rule)}>
                      Modifier
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={!canManage}
                      onSelect={() => void onToggle(rule, !rule.enabled)}
                    >
                      {rule.enabled ? 'Désactiver' : 'Activer'}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={!canManage}
                      onSelect={() => setPendingDelete(rule)}
                    >
                      Supprimer
                    </DropdownMenuItem>
                  </RowActions>
                </td>
              </tr>
            ))}
            {rules.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[13px] text-neutral-500">
                  Aucune règle. Les commandes ne touchent pas au stock.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {/* Tiroir nouvelle règle / modification */}
      <Sheet open={Boolean(draft)} onOpenChange={(open) => { if (!open) setDraft(null) }}>
        <SheetContent className="w-full gap-0 overflow-y-auto p-0 max-sm:w-full! sm:max-w-[520px]">
          {draft ? (
            <div className="flex min-h-full flex-col">
              <SheetHeader className="border-b border-neutral-200 px-5 py-4 pe-12 dark:border-neutral-700">
                <SheetTitle className="text-[16px] font-semibold">
                  {draft.id ? 'Modifier la règle' : 'Nouvelle règle'}
                </SheetTitle>
                <SheetDescription className="text-[13px] text-neutral-500">
                  Définissez ce qui arrive au stock quand une commande arrive à une étape.
                </SheetDescription>
              </SheetHeader>
              <div className="flex-1 space-y-5 px-5 py-5">
                <label className="block">
                  <span className={sx.label}>Quand une commande arrive à</span>
                  <select
                    className={cn(sx.control, 'mt-1.5')}
                    value={draft.trigger}
                    onChange={(e) => setDraft({ ...draft, trigger: e.target.value })}
                  >
                    <optgroup label="Étapes">
                      {stages
                        .filter((s) => s.enabled)
                        .map((stage) => (
                          <option key={stage.id} value={`stage:${stage.id}`}>
                            {stage.name}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Statut (toutes ses étapes)">
                      {globals.map((g) => (
                        <option key={g.status} value={`status:${g.status}`}>
                          {g.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>

                <label className="block">
                  <span className={sx.label}>Ce qui se passe</span>
                  <select
                    className={cn(sx.control, 'mt-1.5')}
                    value={draft.action}
                    onChange={(e) => setDraft({ ...draft, action: e.target.value as StockRuleAction })}
                  >
                    {STOCK_RULE_ACTIONS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </label>

                <p className="rounded-lg bg-neutral-50 px-3.5 py-3 text-[13px] leading-5 text-neutral-700 dark:bg-white/[0.04] dark:text-neutral-200">
                  {stockRuleSentence(draft, triggerLabelFor(draft.trigger))}
                </p>

                {draft.action === 'CUSTOM' ? (
                  <fieldset className="space-y-4 rounded-xl border border-neutral-200 p-4 dark:border-neutral-700">
                    <legend className="px-1 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">
                      Avancé
                    </legend>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className={sx.label}>Sortir de</span>
                        <select
                          className={cn(sx.control, 'mt-1.5')}
                          value={draft.fromBucket}
                          onChange={(e) => setDraft({ ...draft, fromBucket: e.target.value as StockBucket })}
                        >
                          {STOCK_BUCKETS.map((b) => (
                            <option key={b} value={b}>
                              {STOCK_BUCKET_LABEL[b]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className={sx.label}>Mettre dans</span>
                        <select
                          className={cn(sx.control, 'mt-1.5')}
                          value={draft.toBucket}
                          onChange={(e) => setDraft({ ...draft, toBucket: e.target.value as StockBucket })}
                        >
                          {STOCK_BUCKETS.map((b) => (
                            <option key={b} value={b}>
                              {STOCK_BUCKET_LABEL[b]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className={sx.label}>Annuler d’abord les mouvements précédents</div>
                        <p className="mt-0.5 text-[12px] text-neutral-500">
                          Le stock de la commande est d’abord remis comme avant la commande.
                        </p>
                      </div>
                      <Switch
                        checked={draft.undoPrevious}
                        onCheckedChange={(v) => setDraft({ ...draft, undoPrevious: v })}
                      />
                    </div>
                  </fieldset>
                ) : null}

                {draftError ? (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                    {draftError}
                  </p>
                ) : null}
              </div>
              <div className="flex justify-end gap-2 border-t border-neutral-200 px-5 py-4 dark:border-neutral-700">
                <button type="button" className={sx.btnSecondary} onClick={() => setDraft(null)}>
                  Annuler
                </button>
                <button
                  type="button"
                  className={sx.btnPrimary}
                  disabled={savingDraft}
                  onClick={() => void saveDraft()}
                >
                  {savingDraft ? <Loader2 className="size-4 animate-spin" /> : null}
                  {draft.id ? 'Enregistrer' : 'Créer la règle'}
                </button>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Confirmation suppression */}
      <Dialog open={Boolean(pendingDelete)} onOpenChange={(o) => { if (!o) setPendingDelete(null) }}>
        <SettingsModalContent>
          <SettingsModalHeader
            title="Supprimer cette règle ?"
            description={
              pendingDelete
                ? `« ${pendingDelete.triggerLabel} → ${STOCK_RULE_ACTION_LABEL[pendingDelete.action]} » ne s’appliquera plus aux prochaines transitions. Les commandes déjà traitées ne changent pas.`
                : undefined
            }
          />
          <SettingsModalBody>
            <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
              Si la suppression rend le parcours du stock incohérent (par exemple une réserve qui ne
              serait jamais libérée), elle sera refusée avec une explication.
            </p>
          </SettingsModalBody>
          <SettingsModalFooter>
            <button type="button" className={sx.btnSecondary} onClick={() => setPendingDelete(null)}>
              Garder
            </button>
            <button
              type="button"
              className="inline-flex h-9 items-center justify-center rounded-lg bg-red-600 px-3.5 text-[13px] font-medium text-white hover:bg-red-700"
              onClick={() => void confirmDelete()}
            >
              Supprimer
            </button>
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
