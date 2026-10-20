import { useEffect, useMemo, useState } from 'react'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  GripVertical,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Users,
} from 'lucide-react'

import { ApiError } from '@/lib/api'
import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import type { OrderStatusApi } from '@/lib/orders-api'
import {
  applyWorkflow,
  createStage,
  deleteStage,
  fetchOutcomeRoutes,
  fetchWorkflow,
  fetchWorkTeams,
  proposeWorkflow,
  reorderStages,
  setOutcomeRoute,
  updateStage,
  type StageProposal,
  type WorkflowPhase,
  type WorkflowStage,
  type WorkTeam,
} from '@/lib/workflow-api'
import { cn } from '@/lib/utils'
import {
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsSection,
  sx,
} from '@/pages/settings/settings-ui'

const OUTCOMES: Array<{ id: string; label: string }> = [
  { id: 'confirmed', label: 'Confirmé' },
  { id: 'hesitant', label: 'Hésitant' },
  { id: 'recall', label: 'Rappeler' },
  { id: 'no_answer', label: 'Ne répond pas' },
  { id: 'cancelled', label: 'Annulé' },
  { id: 'unreachable', label: 'Injoignable' },
]

type GlobalRow = {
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
}

type Draft = {
  id?: string
  name: string
  description: string
  color: string
  globalStatus: OrderStatusApi
  isDefault: boolean
  allTeams: boolean
  teamIds: string[]
}

const emptyDraft = (color: string, status: OrderStatusApi): Draft => ({
  name: '',
  description: '',
  color,
  globalStatus: status,
  isDefault: false,
  allTeams: true,
  teamIds: [],
})

const AI_CHIPS = [
  'Je veux une étape pour les clients hésitants',
  'Ajouter une étape pour les clients injoignables',
  'Une étape pour les commandes en attente de stock',
]

export function WorkflowPage() {
  const { token } = useAuth()
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [palette, setPalette] = useState<string[]>([])
  const [globals, setGlobals] = useState<GlobalRow[]>([])
  const [query, setQuery] = useState('')
  const [teams, setTeams] = useState<WorkTeam[]>([])
  const [routes, setRoutes] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [moveOrders, setMoveOrders] = useState<{ targetId: string } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reassign, setReassign] = useState<{ ids: string[]; count: number } | null>(null)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiProposal, setAiProposal] = useState<StageProposal[] | null>(null)
  const [aiDiff, setAiDiff] = useState<{ added: string[]; renamed: string[]; disabled: string[] } | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [reassignTo, setReassignTo] = useState('')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  async function reload() {
    if (!token) return
    const [catalog, teamRes, outcomeRes] = await Promise.all([
      fetchWorkflow(token),
      fetchWorkTeams(token),
      fetchOutcomeRoutes(token),
    ])
    setStages(catalog.stages)
    setPalette(catalog.palette)
    setGlobals(catalog.globalStatuses)
    setTeams(teamRes.teams)
    setRoutes(outcomeRes.routes)
  }

  useEffect(() => {
    if (!token) return
    setLoading(true)
    reload()
      .catch((err) => setError(err instanceof Error ? err.message : 'Erreur'))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])


  const filteredStages = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return stages
    return stages.filter(
      (stage) =>
        stage.name.toLowerCase().includes(needle) || stage.globalLabel.toLowerCase().includes(needle),
    )
  }, [stages, query])


  function openCreate(status?: OrderStatusApi) {
    const target = globals.find((global) => global.status === status) ?? globals[0]
    setDraft(emptyDraft(target?.color ?? palette[0] ?? '#334155', status ?? target?.status ?? 'PENDING'))
    setDirty(false)
    setSaveError(null)
  }

  function openEdit(stage: WorkflowStage) {
    setDraft({
      id: stage.id,
      name: stage.name,
      description: stage.description,
      color: stage.color,
      globalStatus: stage.globalStatus,
      isDefault: stage.isDefault,
      allTeams: stage.allTeams,
      teamIds: stage.teams.map((team) => team.id),
    })
    setDirty(false)
    setSaveError(null)
    setMenuId(null)
  }

  async function saveDraft() {
    if (!token || !draft) return
    const original = draft.id ? stages.find((stage) => stage.id === draft.id) : undefined
    if (original && draft.globalStatus !== original.globalStatus && original.orderCount > 0) {
      setMoveOrders({ targetId: '' })
      return
    }
    await persistDraft()
  }

  async function persistDraft(reassignToStageId?: string) {
    if (!token || !draft) return
    setSaving(true)
    setSaveError(null)
    try {
      const body = {
        name: draft.name,
        description: draft.description,
        color: draft.color,
        globalStatus: draft.globalStatus,
        isDefault: draft.isDefault,
        allTeams: draft.allTeams,
        teamIds: draft.teamIds,
        ...(reassignToStageId ? { reassignToStageId } : {}),
      }
      if (draft.id) await updateStage(token, draft.id, body)
      else await createStage(token, body)
      setDraft(null)
      setMoveOrders(null)
      await reload()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && draft.id && !reassignToStageId) {
        setMoveOrders({ targetId: '' })
        return
      }
      setSaveError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setSaving(false)
    }
  }

  async function onToggle(stage: WorkflowStage, enabled: boolean) {
    if (!token) return
    try {
      await updateStage(token, stage.id, { enabled })
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    }
  }

  async function runPropose() {
    if (!token || aiPrompt.trim().length < 8) return
    setAiBusy(true)
    setAiError(null)
    try {
      const result = await proposeWorkflow(token, aiPrompt.trim())
      setAiProposal(result.proposal)
      setAiDiff(result.diff)
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setAiBusy(false)
    }
  }

  async function runApply() {
    if (!token || !aiProposal) return
    setAiBusy(true)
    setAiError(null)
    try {
      const catalog = await applyWorkflow(token, aiProposal)
      setStages(catalog.stages)
      setGlobals(catalog.globalStatuses)
      setAiOpen(false)
      setAiProposal(null)
      setAiDiff(null)
      setAiPrompt('')
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setAiBusy(false)
    }
  }

  async function confirmReassign() {
    if (!token || !reassign || !reassignTo) return
    const [id, ...rest] = reassign.ids
    if (reassignTo === '__system__') await deleteStage(token, id, undefined, true)
    else await deleteStage(token, id, reassignTo)
    setReassignTo('')
    if (rest.length) {
      const next = stages.find((stage) => stage.id === rest[0])
      setReassign({ ids: rest, count: next?.orderCount ?? 0 })
      return
    }
    setReassign(null)
    setSelectedIds(new Set())
    await reload()
  }

  async function onDragEnd(event: DragEndEvent) {
    if (!token || !event.over || event.active.id === event.over.id) return
    const ids = filteredStages.map((stage) => stage.id)
    const from = ids.indexOf(String(event.active.id))
    const to = ids.indexOf(String(event.over.id))
    if (from < 0 || to < 0) return
    const nextVisible = arrayMove(ids, from, to)
    const visibleSet = new Set(ids)
    let cursor = 0
    const flat = stages.map((stage) => {
      if (!visibleSet.has(stage.id)) return stage.id
      const id = nextVisible[cursor]
      cursor += 1
      return id
    })
    setStages((prev) => {
      const rank = new Map(flat.map((id, index) => [id, (index + 1) * 10]))
      const byId = new Map(prev.map((stage) => [stage.id, stage]))
      return flat.map((id) => ({ ...byId.get(id)!, position: rank.get(id)! }))
    })
    await reorderStages(token, flat)
  }

  async function bulkSetEnabled(enabled: boolean) {
    if (!token || selectedIds.size === 0) return
    setError(null)
    try {
      for (const id of selectedIds) {
        const stage = stages.find((row) => row.id === id)
        if (stage && stage.enabled !== enabled) await updateStage(token, id, { enabled })
      }
      setSelectedIds(new Set())
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
      await reload()
    }
  }

  async function bulkDelete() {
    if (!token || selectedIds.size === 0) return
    setError(null)
    const chosen = stages.filter((stage) => selectedIds.has(stage.id))
    const withOrders = chosen.filter((stage) => stage.orderCount > 0)
    try {
      for (const stage of chosen.filter((row) => row.orderCount === 0)) await deleteStage(token, stage.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
      await reload()
      return
    }
    if (withOrders.length) {
      // Dialogue de déplacement, étape par étape (repli système proposé).
      setReassign({ ids: withOrders.map((stage) => stage.id), count: withOrders[0].orderCount })
      setReassignTo('')
      await reload()
      return
    }
    setSelectedIds(new Set())
    await reload()
  }

  if (loading) return <SettingsPageSkeleton variant="form" />

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title="Workflow des commandes"
        description="Personnalisez les étapes affichées dans Commandes. Le statut système reste géré par After Lead."
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
          <input
            className={cn(sx.control, 'ps-9')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher une étape…"
            aria-label="Rechercher une étape"
          />
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button type="button" className={sx.btnSecondary} onClick={() => setAiOpen(true)}>
            <Sparkles className="size-4" />
            Construire avec l’IA
          </button>
          <button type="button" className={sx.btnPrimary} onClick={() => openCreate()}>
            <Plus className="size-4" />
            Nouvelle étape
          </button>
        </div>
      </div>
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">{error}</p>
      ) : null}

      {selectedIds.size > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900">
          <span className="text-[13px] font-medium">
            {selectedIds.size} étape{selectedIds.size > 1 ? 's' : ''} sélectionnée{selectedIds.size > 1 ? 's' : ''}
          </span>
          <span className="mx-1 h-4 w-px bg-neutral-200 dark:bg-neutral-700" />
          <button type="button" className="text-[13px] font-medium text-neutral-700 hover:underline dark:text-neutral-200" onClick={() => void bulkSetEnabled(true)}>
            Afficher
          </button>
          <button type="button" className="text-[13px] font-medium text-neutral-700 hover:underline dark:text-neutral-200" onClick={() => void bulkSetEnabled(false)}>
            Masquer
          </button>
          <button type="button" className="text-[13px] font-medium text-red-700 hover:underline" onClick={() => void bulkDelete()}>
            Supprimer
          </button>
          <button type="button" className="ms-auto text-[13px] text-neutral-500 hover:underline" onClick={() => setSelectedIds(new Set())}>
            Tout désélectionner
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void onDragEnd(event)}>
          <table className="w-full min-w-[620px] text-[13px]">
            <thead>
              <tr className="border-b border-neutral-200 text-left text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-700">
                <th className="w-8 px-2 py-2.5" />
                <th className="w-8 px-2 py-2.5">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                    aria-label="Tout sélectionner"
                    checked={filteredStages.length > 0 && filteredStages.every((stage) => selectedIds.has(stage.id))}
                    onChange={(event) =>
                      setSelectedIds(event.target.checked ? new Set(filteredStages.map((stage) => stage.id)) : new Set())
                    }
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">Étape</th>
                <th className="px-3 py-2.5 font-medium">Statut système</th>
                <th className="w-px whitespace-nowrap px-3 py-2.5 text-right font-medium">Équipes</th>
                <th className="w-px whitespace-nowrap px-3 py-2.5 text-right font-medium">Affichée</th>
              </tr>
            </thead>
            <SortableContext items={filteredStages.map((stage) => stage.id)} strategy={verticalListSortingStrategy}>
              <tbody>
                {filteredStages.map((stage) => (
                  <FlatStageRow
                    key={stage.id}
                    stage={stage}
                    checked={selectedIds.has(stage.id)}
                    onCheck={(checked) =>
                      setSelectedIds((prev) => {
                        const next = new Set(prev)
                        if (checked) next.add(stage.id)
                        else next.delete(stage.id)
                        return next
                      })
                    }
                    statusColor={globals.find((global) => global.status === stage.globalStatus)?.color ?? stage.color}
                    onOpen={() => openEdit(stage)}
                    onToggle={(enabled) => void onToggle(stage, enabled)}
                  />
                ))}
              </tbody>
            </SortableContext>
          </table>
        </DndContext>
        {filteredStages.length === 0 ? (
          <p className="px-3 py-6 text-center text-[13px] text-neutral-500">Aucune étape ne correspond à « {query} ».</p>
        ) : null}
      </div>

      <div className="mt-8">
        <SettingsSection title="Issues d’appel" description="Optionnel. Sinon la commande va dans l’étape par défaut du nouveau statut.">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {OUTCOMES.map((outcome) => (
              <label key={outcome.id} className="flex flex-col gap-1 text-[13px]">
                <span className={sx.label}>{outcome.label}</span>
                <select
                  className={sx.control}
                  value={routes[outcome.id] ?? ''}
                  onChange={(event) => {
                    const stageId = event.target.value || null
                    setRoutes((prev) => {
                      const next = { ...prev }
                      if (stageId) next[outcome.id] = stageId
                      else delete next[outcome.id]
                      return next
                    })
                    if (token) void setOutcomeRoute(token, outcome.id, stageId)
                  }}
                >
                  <option value="">Étape par défaut du statut</option>
                  {globals.map((global) => {
                    const group = stages.filter((stage) => stage.enabled && stage.globalStatus === global.status)
                    if (!group.length) return null
                    return (
                      <optgroup key={global.status} label={global.label}>
                        {group.map((stage) => (
                          <option key={stage.id} value={stage.id}>
                            {stage.name}
                          </option>
                        ))}
                      </optgroup>
                    )
                  })}
                </select>
              </label>
            ))}
          </div>
        </SettingsSection>
      </div>

      <Sheet open={Boolean(draft)} onOpenChange={(open) => { if (!open) setDraft(null) }}>
        <SheetContent className="w-full gap-0 overflow-hidden p-0 sm:max-w-[520px]">
          {draft ? (
            <form
              className="flex h-full min-h-0 flex-col"
              onSubmit={(event) => {
                event.preventDefault()
                if (dirty && draft.name.trim() && !saving) void saveDraft()
              }}
            >
              <SheetHeader className="shrink-0 border-b border-neutral-200 px-5 py-4 pe-12 dark:border-neutral-700">
                <SheetTitle className="text-[16px] font-semibold">
                  {draft.id ? 'Modifier l’étape' : 'Nouvelle étape'}
                </SheetTitle>
                <SheetDescription className="text-[13px] text-neutral-500">
                  Cette étape s’affiche dans Commandes. Le statut système, lui, reste géré par After Lead.
                </SheetDescription>
              </SheetHeader>

              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
                <label className="block">
                  <span className={sx.label}>
                    Nom <span className="text-red-600">*</span>
                  </span>
                  <input
                    className={cn(sx.control, 'mt-1.5')}
                    value={draft.name}
                    autoFocus
                    maxLength={60}
                    placeholder="Ex. Client hésitant"
                    onChange={(event) => { setDraft({ ...draft, name: event.target.value }); setDirty(true) }}
                  />
                </label>

                <label className="block">
                  <span className={sx.label}>Description</span>
                  <textarea
                    className={cn(sx.control, 'mt-1.5 h-20 py-2')}
                    value={draft.description}
                    maxLength={160}
                    placeholder="À quoi sert cette étape, pour l’équipe…"
                    onChange={(event) => { setDraft({ ...draft, description: event.target.value }); setDirty(true) }}
                  />
                  <span className={sx.help}>Optionnel, interne à l’équipe.</span>
                </label>

                <div className="block">
                  <span className={sx.label}>Statut système</span>
                  <StatusSelect
                    value={draft.globalStatus}
                    globals={globals}
                    onChange={(status) => {
                      const global = globals.find((row) => row.status === status)
                      setDraft({ ...draft, globalStatus: status, color: global?.color ?? draft.color })
                      setDirty(true)
                    }}
                  />
                  <span className={sx.help}>
                    After Lead suit la commande avec ce statut ; l’étape ne fait que l’afficher autrement.
                    {draft.id && stages.find((stage) => stage.id === draft.id)?.orderCount
                      ? ' Si l’étape a des commandes, on vous demandera où les déplacer.'
                      : ''}
                  </span>
                </div>

                <ToggleCard
                  label="Par défaut pour ce statut"
                  help="Les nouvelles commandes de ce statut système arrivent dans cette étape."
                  checked={draft.isDefault}
                  onCheckedChange={(checked) => { setDraft({ ...draft, isDefault: checked }); setDirty(true) }}
                />

                <div>
                  <span className={sx.label}>Accès équipes</span>
                  <div className="mt-1.5">
                    <ToggleCard
                      label="Toutes les équipes"
                      help="L’étape est visible par tout le monde."
                      checked={draft.allTeams}
                      onCheckedChange={(checked) => { setDraft({ ...draft, allTeams: checked }); setDirty(true) }}
                    />
                  </div>
                  {!draft.allTeams ? (
                    <div className="mt-2 space-y-2">
                      {teams.map((team) => {
                        const selected = draft.teamIds.includes(team.id)
                        return (
                          <button
                            key={team.id}
                            type="button"
                            aria-pressed={selected}
                            className={cn(
                              'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-colors',
                              selected
                                ? 'border-primary/40 bg-primary/5'
                                : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900',
                            )}
                            onClick={() => {
                              const teamIds = selected
                                ? draft.teamIds.filter((id) => id !== team.id)
                                : [...draft.teamIds, team.id]
                              setDraft({ ...draft, teamIds })
                              setDirty(true)
                            }}
                          >
                            <span
                              className={cn(
                                'flex size-5 shrink-0 items-center justify-center rounded-md border',
                                selected ? 'border-primary bg-primary text-primary-foreground' : 'border-neutral-300 dark:border-neutral-600',
                              )}
                            >
                              {selected ? <Check className="size-3.5" /> : null}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-medium">{team.name}</span>
                              <span className="block text-[12px] text-neutral-500">
                                {team.members.length} membre{team.members.length > 1 ? 's' : ''}
                              </span>
                            </span>
                            <Users className="size-4 shrink-0 text-neutral-400" />
                          </button>
                        )
                      })}
                      {teams.length === 0 ? (
                        <p className="rounded-lg bg-neutral-50 px-3 py-2 text-[12px] text-neutral-500 dark:bg-neutral-900">
                          Aucune équipe pour le moment. Créez-en une dans Réglages → Équipe.
                        </p>
                      ) : null}
                      {teams.length > 0 && draft.teamIds.length === 0 ? (
                        <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-5 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                          Sans équipe sélectionnée, aucun agent ne verra cette étape.
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="shrink-0 border-t border-neutral-200 px-5 py-4 dark:border-neutral-700">
                {saveError ? (
                  <p className="mb-3 flex gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] leading-5 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    {saveError}
                  </p>
                ) : null}
                <div className="flex items-center gap-3">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[12px] text-neutral-500">
                    {dirty ? (
                      <>
                        <span className="size-1.5 shrink-0 rounded-full bg-amber-500" />
                        Modifications non enregistrées
                      </>
                    ) : draft.id ? (
                      'Aucune modification'
                    ) : (
                      'Prête à créer'
                    )}
                  </span>
                  <button type="button" className={sx.btnSecondary} onClick={() => setDraft(null)}>
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className={sx.btnPrimary}
                    disabled={!dirty || !draft.name.trim() || saving || (!draft.allTeams && draft.teamIds.length === 0)}
                  >
                    {saving ? <Loader2 className="size-4 animate-spin" /> : null}
                    {saving ? 'Enregistrement…' : draft.id ? 'Enregistrer' : 'Créer l’étape'}
                  </button>
                </div>
                {!draft.name.trim() ? (
                  <p className="mt-2 text-end text-[12px] text-neutral-400">Donnez un nom à l’étape pour l’enregistrer.</p>
                ) : null}
              </div>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>

      <Sheet open={aiOpen} onOpenChange={(open) => setAiOpen(open)}>
        <SheetContent className="w-full gap-0 overflow-hidden p-0 sm:max-w-[520px]">
          <div className="flex h-full min-h-0 flex-col">
            <SheetHeader className="shrink-0 border-b border-neutral-200 px-5 py-4 pe-12 dark:border-neutral-700">
              <SheetTitle className="flex items-center gap-2 text-[16px] font-semibold">
                <Sparkles className="size-4" />
                Construire avec l’IA
              </SheetTitle>
              <SheetDescription className="text-[13px] text-neutral-500">
                Décrivez votre flux en une phrase. L’assistant propose des étapes — rien n’est appliqué sans votre accord.
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5">
              <div className="flex flex-wrap gap-1.5">
                {AI_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    className="rounded-full border border-neutral-200 px-2.5 py-1 text-[12px] text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    onClick={() => setAiPrompt(chip)}
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <textarea
                className={cn(sx.control, 'h-24 py-2')}
                value={aiPrompt}
                maxLength={600}
                placeholder="Ex. Je veux séparer les clients hésitants des reportés…"
                onChange={(event) => setAiPrompt(event.target.value)}
              />
              <button
                type="button"
                className={sx.btnPrimary}
                disabled={aiBusy || aiPrompt.trim().length < 8}
                onClick={() => void runPropose()}
              >
                {aiBusy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                Proposer
              </button>
              {aiError ? (
                <p className="flex gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] leading-5 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  {aiError}
                </p>
              ) : null}
              {aiDiff ? (
                <div className="space-y-3 rounded-xl border border-neutral-200 px-3.5 py-3 dark:border-neutral-700">
                  <p className="text-[13px] font-medium">Proposition</p>
                  {aiDiff.added.length ? (
                    <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
                      <span className="font-medium text-emerald-700 dark:text-emerald-300">Ajoutées :</span>{' '}
                      {aiDiff.added.join(', ')}
                    </p>
                  ) : null}
                  {aiDiff.renamed.length ? (
                    <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
                      <span className="font-medium">Renommées :</span> {aiDiff.renamed.join(', ')}
                    </p>
                  ) : null}
                  {aiDiff.disabled.length ? (
                    <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
                      <span className="font-medium text-amber-700 dark:text-amber-300">Masquées :</span>{' '}
                      {aiDiff.disabled.join(', ')}
                    </p>
                  ) : null}
                  {!aiDiff.added.length && !aiDiff.renamed.length && !aiDiff.disabled.length ? (
                    <p className="text-[13px] text-neutral-500">Aucun changement proposé.</p>
                  ) : null}
                  <div className="flex justify-end gap-2 pt-1">
                    <button type="button" className={sx.btnSecondary} onClick={() => { setAiProposal(null); setAiDiff(null) }}>
                      Ignorer
                    </button>
                    <button type="button" className={sx.btnPrimary} disabled={aiBusy} onClick={() => void runApply()}>
                      {aiBusy ? <Loader2 className="size-4 animate-spin" /> : null}
                      Appliquer
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {moveOrders && draft?.id ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                <AlertTriangle className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold">Déplacer d’abord les commandes</p>
                <p className="mt-1 text-[13px] leading-5 text-neutral-500">
                  « {stages.find((stage) => stage.id === draft.id)?.name} » contient{' '}
                  {stages.find((stage) => stage.id === draft.id)?.orderCount ?? 0} commande(s) du statut «{' '}
                  {stages.find((stage) => stage.id === draft.id)?.globalLabel} ». Choisissez l’étape de ce même
                  statut qui les recevra, ensuite le changement de statut s’appliquera.
                </p>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              {stages
                .filter((stage) => {
                  const source = stages.find((row) => row.id === draft.id)
                  return source && stage.id !== source.id && stage.globalStatus === source.globalStatus && stage.enabled
                })
                .map((stage) => {
                  const selected = moveOrders.targetId === stage.id
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      aria-pressed={selected}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-start transition-colors',
                        selected
                          ? 'border-primary/40 bg-primary/5'
                          : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800',
                      )}
                      onClick={() => setMoveOrders({ targetId: stage.id })}
                    >
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: stage.color }} />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{stage.name}</span>
                      {selected ? <Check className="size-4 shrink-0 text-primary" /> : null}
                    </button>
                  )
                })}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={sx.btnSecondary} onClick={() => setMoveOrders(null)}>
                Retour
              </button>
              <button
                type="button"
                className={sx.btnPrimary}
                disabled={!moveOrders.targetId || saving}
                onClick={() => void persistDraft(moveOrders.targetId)}
              >
                Déplacer et enregistrer
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {reassign ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                <AlertTriangle className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold">Supprimer cette étape ?</p>
                <p className="mt-1 text-[13px] leading-5 text-neutral-500">
                  « {stages.find((stage) => stage.id === reassign.ids[0])?.name} » contient {reassign.count}{' '}
                  commande(s) du statut « {stages.find((stage) => stage.id === reassign.ids[0])?.globalLabel} ».
                  Choisissez où les déplacer — l’historique est conservé.
                  {reassign.ids.length > 1 ? ` Encore ${reassign.ids.length - 1} étape(s) ensuite.` : ''}
                </p>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              {stages
                .filter((stage) => {
                  const source = stages.find((row) => row.id === reassign.ids[0])
                  return source && stage.id !== source.id && stage.globalStatus === source.globalStatus && stage.enabled
                })
                .map((stage) => {
                  const selected = reassignTo === stage.id
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      aria-pressed={selected}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-start transition-colors',
                        selected
                          ? 'border-primary/40 bg-primary/5'
                          : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800',
                      )}
                      onClick={() => setReassignTo(stage.id)}
                    >
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: stage.color }} />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{stage.name}</span>
                      {selected ? <Check className="size-4 shrink-0 text-primary" /> : null}
                    </button>
                  )
                })}
              <button
                type="button"
                aria-pressed={reassignTo === '__system__'}
                className={cn(
                  'flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-start transition-colors',
                  reassignTo === '__system__'
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800',
                )}
                onClick={() => setReassignTo('__system__')}
              >
                <span className="size-2.5 shrink-0 rounded-full bg-neutral-400" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">Repli système</span>
                  <span className="block text-[12px] text-neutral-500">Visible seulement dans l’onglet « Toutes ».</span>
                </span>
                {reassignTo === '__system__' ? <Check className="size-4 shrink-0 text-primary" /> : null}
              </button>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={sx.btnSecondary} onClick={() => { setReassign(null); setReassignTo(''); void reload() }}>
                Annuler
              </button>
              <button type="button" className={sx.btnPrimary} disabled={!reassignTo} onClick={() => void confirmReassign()}>
                Déplacer et supprimer
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function ToggleCard({
  label,
  help,
  checked,
  onCheckedChange,
}: {
  label: string
  help: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-neutral-200 px-3.5 py-3 dark:border-neutral-700">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">{label}</p>
        <p className="mt-0.5 text-[12px] leading-5 text-neutral-500">{help}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={label} />
    </div>
  )
}

function StatusSelect({
  value,
  globals,
  onChange,
}: {
  value: OrderStatusApi
  globals: GlobalRow[]
  onChange: (status: OrderStatusApi) => void
}) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const selected = globals.find((global) => global.status === value)
  const rows = globals.filter(
    (global) =>
      global.label.toLowerCase().includes(filter.trim().toLowerCase()) ||
      global.meaning.toLowerCase().includes(filter.trim().toLowerCase()),
  )
  return (
    <div className="relative mt-1.5">
      <button
        type="button"
        className={cn(sx.control, 'flex items-center gap-2 text-start')}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: selected?.color ?? '#94a3b8' }} />
        <span className="min-w-0 flex-1 truncate">{selected?.label ?? value}</span>
        <ChevronDown className="size-4 shrink-0 text-neutral-400" />
      </button>
      {open ? (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
            <div className="relative border-b border-neutral-100 dark:border-neutral-800">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" />
              <input
                className="w-full bg-transparent py-2 pe-3 ps-8 text-[13px] outline-none"
                placeholder="Rechercher un statut…"
                value={filter}
                autoFocus
                onChange={(event) => setFilter(event.target.value)}
              />
            </div>
            <div className="max-h-64 overflow-y-auto py-1">
              {rows.map((global) => (
                <button
                  key={global.status}
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-2 text-start hover:bg-neutral-50 dark:hover:bg-neutral-800"
                  onClick={() => {
                    onChange(global.status)
                    setOpen(false)
                    setFilter('')
                  }}
                >
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: global.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{global.label}</span>
                    <span className="block truncate text-[12px] text-neutral-400">{global.meaning}</span>
                  </span>
                  {global.status === value ? <Check className="size-4 shrink-0 text-primary" /> : null}
                </button>
              ))}
              {rows.length === 0 ? (
                <p className="px-3 py-3 text-[13px] text-neutral-500">Aucun statut ne correspond.</p>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}

function FlatStageRow({
  stage,
  statusColor,
  checked,
  onCheck,
  onOpen,
  onToggle,
}: {
  stage: WorkflowStage
  statusColor: string
  checked: boolean
  onCheck: (checked: boolean) => void
  onOpen: () => void
  onToggle: (enabled: boolean) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: stage.id })
  return (
    <tr
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'cursor-pointer border-b border-neutral-100 transition-colors last:border-b-0 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/50',
        !stage.enabled && 'opacity-50',
        checked && 'bg-neutral-50 dark:bg-neutral-800/50',
      )}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('button, input, a, label')) return
        onOpen()
      }}
    >
      <td className="px-2 py-2">
        <button
          type="button"
          className="cursor-grab text-neutral-300 hover:text-neutral-500 dark:text-neutral-600"
          aria-label="Déplacer"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" />
        </button>
      </td>
      <td className="px-2 py-2">
        <input
          type="checkbox"
          className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
          aria-label={`Sélectionner ${stage.name}`}
          checked={checked}
          onChange={(event) => onCheck(event.target.checked)}
        />
      </td>
      <td className="px-3 py-2">
        <span className="flex items-center gap-2">
          <span className="truncate text-[13px] font-medium">{stage.name}</span>
          {stage.isDefault ? (
            <span className="shrink-0 rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
              Défaut
            </span>
          ) : null}
        </span>
        {stage.description ? (
          <span className="mt-0.5 block max-w-[320px] truncate text-[12px] text-neutral-400">{stage.description}</span>
        ) : null}
      </td>
      <td className="px-3 py-2 text-neutral-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: statusColor }} />
          {stage.globalLabel}
        </span>
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right">
        {stage.allTeams ? (
          <span className="text-neutral-500">Toutes</span>
        ) : (
          <span className="flex flex-wrap justify-end gap-1">
            {stage.teams.map((team) => (
              <span
                key={team.id}
                className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
              >
                {team.name}
              </span>
            ))}
          </span>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right">
        <Switch
          checked={stage.enabled}
          onCheckedChange={onToggle}
          aria-label={`Afficher « ${stage.name} » comme onglet`}
          className="data-[state=checked]:bg-neutral-900 dark:data-[state=checked]:bg-neutral-100"
        />
      </td>
    </tr>
  )
}
