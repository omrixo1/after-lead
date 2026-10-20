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
  ChevronDown,
  Copy,
  GripVertical,
  Lock,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'

import { ApiError } from '@/lib/api'
import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import type { OrderStatusApi } from '@/lib/orders-api'
import {
  applyWorkflow,
  createStage,
  deleteStage,
  duplicateStage,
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
  systemOnly: boolean
}

const PHASES: Array<{ id: string; label: string; description: string; phases: WorkflowPhase[] }> = [
  {
    id: 'confirmation',
    label: 'Confirmation',
    description: 'Appels et décision du client, avant toute préparation.',
    phases: ['confirmation'],
  },
  {
    id: 'preparation',
    label: 'Préparation',
    description: 'Stock, emballage et remise au transporteur ou au fulfillment.',
    phases: ['preparation'],
  },
  {
    id: 'livraison',
    label: 'Livraison',
    description: 'Transport, retrait sur place et échecs à relancer.',
    phases: ['transit', 'exception'],
  },
  {
    id: 'retours',
    label: 'Retours',
    description: 'Retour demandé, en cours, contrôle qualité et échange.',
    phases: [],
  },
  {
    id: 'cloturees',
    label: 'Clôturées',
    description: 'Commandes terminées : livrées, payées, annulées ou remboursées.',
    phases: ['outcome'],
  },
]

const RETURN_STATUSES = new Set<OrderStatusApi>([
  'RETURN_IN_TRANSIT',
  'RETURN_REQUESTED',
  'EXCHANGE_REQUESTED',
  'RETURN_QC',
])

function phaseOf(global: GlobalRow): string {
  if (RETURN_STATUSES.has(global.status)) return 'retours'
  if (global.phase === 'exception') return 'livraison'
  return PHASES.find((phase) => phase.phases.includes(global.phase))?.id ?? 'livraison'
}

const CHIPS = [
  'Les clients injoignables vont dans une étape à part.',
  'On attend le stock avant de préparer.',
  'Le livreur récupère les colis prêts, expédition séparée.',
  'Les hésitants restent dans une étape Client hésitant.',
]

type Draft = {
  id?: string
  name: string
  description: string
  color: string
  globalStatus: OrderStatusApi
  allTeams: boolean
  teamIds: string[]
  isDefault: boolean
}

const emptyDraft = (color: string, status: OrderStatusApi): Draft => ({
  name: '',
  description: '',
  color,
  globalStatus: status,
  allTeams: true,
  teamIds: [],
  isDefault: false,
})

export function WorkflowPage() {
  const { token } = useAuth()
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [palette, setPalette] = useState<string[]>([])
  const [globals, setGlobals] = useState<GlobalRow[]>([])
  const [query, setQuery] = useState('')
  const [openPhases, setOpenPhases] = useState<Set<string>>(new Set(PHASES.map((phase) => phase.id)))
  const [teams, setTeams] = useState<WorkTeam[]>([])
  const [routes, setRoutes] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [menuId, setMenuId] = useState<string | null>(null)
  const [reassign, setReassign] = useState<{ id: string; mode: 'disable' | 'delete'; count?: number } | null>(null)
  const [reassignTo, setReassignTo] = useState('')
  const [prompt, setPrompt] = useState('')
  const [proposal, setProposal] = useState<StageProposal[] | null>(null)
  const [diff, setDiff] = useState<{ added: string[]; renamed: string[]; disabled: string[] } | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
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

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return globals
      .map((global) => ({
        ...global,
        stages: stages
          .filter((stage) => stage.globalStatus === global.status)
          .filter(
            (stage) =>
              !needle ||
              stage.name.toLowerCase().includes(needle) ||
              global.label.toLowerCase().includes(needle),
          )
          .sort((a, b) => a.position - b.position),
      }))
      .filter((group) => group.stages.length > 0)
  }, [globals, stages, query])

  const phases = useMemo(
    () =>
      PHASES.map((phase) => ({
        ...phase,
        groups: groups.filter((group) => phaseOf(group) === phase.id),
      })).filter((phase) => phase.groups.length > 0),
    [groups],
  )

  const anyRestricted = useMemo(() => stages.some((stage) => !stage.allTeams), [stages])

  function openCreate(status?: OrderStatusApi) {
    const target = globals.find((global) => global.status === status) ?? globals[0]
    setDraft(emptyDraft(target?.color ?? palette[0] ?? '#334155', status ?? target?.status ?? 'PENDING'))
    setDirty(false)
  }

  function openEdit(stage: WorkflowStage) {
    setDraft({
      id: stage.id,
      name: stage.name,
      description: stage.description,
      color: stage.color,
      globalStatus: stage.globalStatus,
      allTeams: stage.allTeams,
      teamIds: stage.teams.map((team) => team.id),
      isDefault: stage.isDefault,
    })
    setDirty(false)
    setMenuId(null)
  }

  async function saveDraft() {
    if (!token || !draft) return
    setSaving(true)
    setError(null)
    try {
      const body = {
        name: draft.name,
        description: draft.description,
        color: draft.color,
        globalStatus: draft.globalStatus,
        allTeams: draft.allTeams,
        teamIds: draft.teamIds,
        isDefault: draft.isDefault,
      }
      if (draft.id) await updateStage(token, draft.id, body)
      else await createStage(token, body)
      setDraft(null)
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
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
      if (err instanceof ApiError && err.status === 409) {
        setReassign({ id: stage.id, mode: 'disable' })
        return
      }
      setError(err instanceof Error ? err.message : 'Erreur')
    }
  }

  async function confirmReassign() {
    if (!token || !reassign || !reassignTo) return
    if (reassign.mode === 'delete') await deleteStage(token, reassign.id, reassignTo)
    else await updateStage(token, reassign.id, { enabled: false, reassignToStageId: reassignTo })
    setReassign(null)
    setReassignTo('')
    await reload()
  }

  async function onDragEnd(groupStatus: OrderStatusApi, event: DragEndEvent) {
    if (!token || !event.over || event.active.id === event.over.id) return
    const group = groups.find((row) => row.status === groupStatus)
    if (!group) return
    const ids = group.stages.map((stage) => stage.id)
    const from = ids.indexOf(String(event.active.id))
    const to = ids.indexOf(String(event.over.id))
    if (from < 0 || to < 0) return
    const nextGroup = arrayMove(ids, from, to)
    const flat = groups.flatMap((row) => (row.status === groupStatus ? nextGroup : row.stages.map((stage) => stage.id)))
    setStages((prev) => {
      const rank = new Map(flat.map((id, index) => [id, (index + 1) * 10]))
      return prev.map((stage) => ({ ...stage, position: rank.get(stage.id) ?? stage.position }))
    })
    await reorderStages(token, flat)
  }

  async function runProposal() {
    if (!token) return
    setAiBusy(true)
    setError(null)
    try {
      const res = await proposeWorkflow(token, prompt)
      setProposal(res.proposal)
      setDiff(res.diff)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setAiBusy(false)
    }
  }

  if (loading) return <SettingsPageSkeleton variant="form" />

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title="Workflow des commandes"
        description="Personnalisez les étapes affichées dans Commandes. Le statut système reste géré par After Lead."
        action={
          <div className="flex gap-2">
            <button
              type="button"
              className={sx.btnSecondary}
              onClick={() => document.getElementById('workflow-ai')?.scrollIntoView({ behavior: 'smooth' })}
            >
              <Sparkles className="size-4" />
              Construire avec l’IA
            </button>
            <button type="button" className={sx.btnPrimary} onClick={() => openCreate()}>
              <Plus className="size-4" />
              Nouvelle étape
            </button>
          </div>
        }
      />
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">{error}</p>
      ) : null}

      <div className="relative mb-5 max-w-sm">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
        <input
          className={cn(sx.control, 'ps-9')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Rechercher une étape…"
          aria-label="Rechercher une étape"
        />
      </div>

      <div className="flex flex-col gap-6">
        {phases.map((phase) => {
          const open = openPhases.has(phase.id)
          return (
            <section key={phase.id}>
              <button
                type="button"
                className="flex w-full items-center gap-2 text-start"
                aria-expanded={open}
                onClick={() =>
                  setOpenPhases((prev) => {
                    const next = new Set(prev)
                    if (next.has(phase.id)) next.delete(phase.id)
                    else next.add(phase.id)
                    return next
                  })
                }
              >
                <ChevronDown className={cn('size-4 text-neutral-500 transition-transform', !open && '-rotate-90')} />
                <span className={sx.sectionTitle}>{phase.label}</span>
                <span className="text-[13px] text-neutral-500">{phase.description}</span>
              </button>
              {open ? (
                <div className="mt-3 flex flex-col gap-3">
                  {phase.groups.map((group) => (
                    <StatusBlock
                      key={group.status}
                      group={group}
                      sensors={sensors}
                      menuId={menuId}
                      anyRestricted={anyRestricted}
                      onMenu={(id) => setMenuId(menuId === id ? null : id)}
                      onAdd={() => openCreate(group.status)}
                      onEdit={openEdit}
                      onDuplicate={(stage) => token && void duplicateStage(token, stage.id).then(() => reload())}
                      onMakeDefault={(stage) =>
                        token && void updateStage(token, stage.id, { isDefault: true }).then(() => reload())
                      }
                      onDelete={(stage) => {
                        setMenuId(null)
                        setReassign({ id: stage.id, mode: 'delete' })
                      }}
                      onToggle={(stage, enabled) => void onToggle(stage, enabled)}
                      onDragEnd={(event) => void onDragEnd(group.status, event)}
                    />
                  ))}
                </div>
              ) : null}
            </section>
          )
        })}
        {phases.length === 0 ? (
          <p className="text-[13px] text-neutral-500">Aucune étape ne correspond à « {query} ».</p>
        ) : null}
      </div>

      <div className="mt-8">
        <SettingsSection title="Issues d’appel" description="Optionnel. Sinon la commande va dans l’étape par défaut du nouveau statut.">
          <div className="grid gap-3 sm:grid-cols-2">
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
                  <option value="">Étape par défaut</option>
                  {stages
                    .filter((stage) => stage.enabled)
                    .map((stage) => (
                      <option key={stage.id} value={stage.id}>
                        {stage.name} · {stage.globalLabel}
                      </option>
                    ))}
                </select>
              </label>
            ))}
          </div>
        </SettingsSection>
      </div>

      <div id="workflow-ai" className="mt-8 rounded-xl border border-neutral-200 p-4 dark:border-neutral-700">
        <div className="mb-2 flex items-center gap-2 text-[15px] font-semibold">
          <Sparkles className="size-4" />
          Construire avec l’IA
        </div>
        <p className="mb-3 text-[13px] text-neutral-600">Décrivez le flux. Rien n’est enregistré avant Appliquer.</p>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              className="rounded-full border border-neutral-200 px-2.5 py-1 text-[12px] hover:bg-neutral-50 dark:border-neutral-600"
              onClick={() => setPrompt((prev) => (prev ? `${prev} ${chip}` : chip))}
            >
              {chip}
            </button>
          ))}
        </div>
        <textarea
          className={cn(sx.control, 'h-24 py-2')}
          value={prompt}
          placeholder="On appelle, on emballe, le livreur récupère…"
          onChange={(event) => setPrompt(event.target.value)}
        />
        <button type="button" className={cn(sx.btnSecondary, 'mt-2')} disabled={aiBusy} onClick={() => void runProposal()}>
          {aiBusy ? 'Proposition…' : 'Proposer'}
        </button>
        {diff && proposal ? (
          <div className="mt-3 rounded-lg bg-neutral-50 p-3 text-[13px] dark:bg-neutral-900">
            <p>Ajoutées : {diff.added.join(', ') || '—'}</p>
            <p>Renommées : {diff.renamed.join(', ') || '—'}</p>
            <p>Désactivées : {diff.disabled.join(', ') || '—'}</p>
            <button
              type="button"
              className={cn(sx.btnPrimary, 'mt-3')}
              onClick={() => {
                if (!token) return
                void applyWorkflow(token, proposal).then((catalog) => {
                  setStages(catalog.stages)
                  setProposal(null)
                  setDiff(null)
                })
              }}
            >
              Appliquer
            </button>
          </div>
        ) : null}
      </div>

      <Sheet open={Boolean(draft)} onOpenChange={(open) => { if (!open) setDraft(null) }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {draft ? (
            <div className="flex h-full flex-col gap-4 p-1">
              <SheetHeader>
                <SheetTitle>{draft.id ? 'Modifier l’étape' : 'Nouvelle étape'}</SheetTitle>
              </SheetHeader>
              <label className="flex flex-col gap-1">
                <span className={sx.label}>Nom</span>
                <input className={sx.control} value={draft.name} onChange={(event) => { setDraft({ ...draft, name: event.target.value }); setDirty(true) }} />
              </label>
              <label className="flex flex-col gap-1">
                <span className={sx.label}>Description</span>
                <textarea className={cn(sx.control, 'h-20 py-2')} value={draft.description} onChange={(event) => { setDraft({ ...draft, description: event.target.value }); setDirty(true) }} />
              </label>
              <div>
                <p className={sx.label}>Couleur</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {palette.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={color}
                      className={cn('size-7 rounded-full ring-offset-2', draft.color === color && 'ring-2 ring-neutral-900')}
                      style={{ background: color }}
                      onClick={() => { setDraft({ ...draft, color }); setDirty(true) }}
                    />
                  ))}
                </div>
              </div>
              <label className="flex flex-col gap-1">
                <span className={sx.label}>Étape globale</span>
                <select
                  className={sx.control}
                  value={draft.globalStatus}
                  onChange={(event) => { setDraft({ ...draft, globalStatus: event.target.value as OrderStatusApi }); setDirty(true) }}
                >
                  {globals.map((global) => (
                    <option key={global.status} value={global.status}>{global.label}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center justify-between gap-3">
                <span className={sx.label}>Toutes les équipes</span>
                <Switch checked={draft.allTeams} onCheckedChange={(checked) => { setDraft({ ...draft, allTeams: checked }); setDirty(true) }} />
              </label>
              {!draft.allTeams ? (
                <div className="flex flex-col gap-1">
                  {teams.map((team) => (
                    <label key={team.id} className="flex items-center gap-2 text-[13px]">
                      <input
                        type="checkbox"
                        checked={draft.teamIds.includes(team.id)}
                        onChange={(event) => {
                          const teamIds = event.target.checked
                            ? [...draft.teamIds, team.id]
                            : draft.teamIds.filter((id) => id !== team.id)
                          setDraft({ ...draft, teamIds })
                          setDirty(true)
                        }}
                      />
                      {team.name}
                    </label>
                  ))}
                  {teams.length === 0 ? <p className="text-[12px] text-neutral-500">Créez d’abord une équipe dans Équipe.</p> : null}
                </div>
              ) : null}
              <label className="flex items-center justify-between gap-3">
                <span className={sx.label}>Par défaut pour cette étape globale</span>
                <Switch checked={draft.isDefault} onCheckedChange={(checked) => { setDraft({ ...draft, isDefault: checked }); setDirty(true) }} />
              </label>
              <div className="mt-auto flex justify-end gap-2">
                <button type="button" className={sx.btnSecondary} onClick={() => setDraft(null)}>Abandonner</button>
                <button type="button" className={sx.btnPrimary} disabled={!dirty || !draft.name.trim() || saving} onClick={() => void saveDraft()}>
                  Enregistrer
                </button>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      {reassign ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-4 shadow-xl dark:bg-neutral-900">
            <p className="text-[14px] font-medium">Déplacer les commandes</p>
            <p className="mt-1 text-[13px] text-neutral-600">Choisissez une autre étape du même statut global.</p>
            <select className={cn(sx.control, 'mt-3')} value={reassignTo} onChange={(event) => setReassignTo(event.target.value)}>
              <option value="">Choisir…</option>
              {stages
                .filter((stage) => {
                  const source = stages.find((row) => row.id === reassign.id)
                  return source && stage.id !== source.id && stage.globalStatus === source.globalStatus && stage.enabled
                })
                .map((stage) => (
                  <option key={stage.id} value={stage.id}>{stage.name}</option>
                ))}
            </select>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" className={sx.btnSecondary} onClick={() => setReassign(null)}>Annuler</button>
              <button type="button" className={sx.btnPrimary} disabled={!reassignTo} onClick={() => void confirmReassign()}>Déplacer</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

type StageCallbacks = {
  menuOpen: boolean
  onMenu: () => void
  onEdit: () => void
  onDuplicate: () => void
  onMakeDefault: () => void
  onDelete: () => void
  onToggle: (enabled: boolean) => void
}

function RowMenu({
  menuOpen,
  onMenu,
  onEdit,
  onDuplicate,
  onMakeDefault,
  onDelete,
}: {
  menuOpen: boolean
  onMenu: () => void
  onEdit: () => void
  onDuplicate: () => void
  onMakeDefault?: () => void
  onDelete: () => void
}) {
  return (
    <div className="relative">
      <button type="button" aria-label="Actions" onClick={onMenu}>
        <MoreHorizontal className="size-4" />
      </button>
      {menuOpen ? (
        <div className="absolute end-0 z-10 mt-1 w-44 rounded-lg border border-neutral-200 bg-white py-1 text-[13px] shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
          <button type="button" className="block w-full px-3 py-1.5 text-start hover:bg-neutral-50 dark:hover:bg-neutral-800" onClick={onEdit}>
            Modifier
          </button>
          <button type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-start hover:bg-neutral-50 dark:hover:bg-neutral-800" onClick={onDuplicate}>
            <Copy className="size-3.5" /> Dupliquer
          </button>
          {onMakeDefault ? (
            <button type="button" className="block w-full px-3 py-1.5 text-start hover:bg-neutral-50 dark:hover:bg-neutral-800" onClick={onMakeDefault}>
              Définir par défaut
            </button>
          ) : null}
          <button type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-start text-red-700 hover:bg-neutral-50 dark:hover:bg-neutral-800" onClick={onDelete}>
            <Trash2 className="size-3.5" /> Supprimer
          </button>
        </div>
      ) : null}
    </div>
  )
}

function TeamLine({ stage, anyRestricted }: { stage: WorkflowStage; anyRestricted: boolean }) {
  if (stage.allTeams) {
    return anyRestricted ? <p className="text-[12px] text-neutral-400">Toutes les équipes</p> : null
  }
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {stage.teams.map((team) => (
        <span
          key={team.id}
          className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
        >
          {team.name}
        </span>
      ))}
    </div>
  )
}

function StageRow({
  stage,
  showDefaultBadge,
  anyRestricted,
  systemOnly,
  ...callbacks
}: {
  stage: WorkflowStage
  showDefaultBadge: boolean
  anyRestricted: boolean
  systemOnly: boolean
} & StageCallbacks) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: stage.id })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex items-center gap-2 border-b border-neutral-100 px-4 py-2.5 last:border-b-0 dark:border-neutral-800',
        !stage.enabled && 'opacity-50',
      )}
    >
      <button
        type="button"
        className="cursor-grab text-neutral-400 hover:text-neutral-700"
        aria-label="Déplacer"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: stage.color }} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-medium">{stage.name}</span>
          {stage.isDefault && showDefaultBadge ? (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
              Par défaut
            </span>
          ) : null}
          {systemOnly ? (
            <span title="Déplacement automatique uniquement" aria-label="Déplacement automatique uniquement">
              <Lock className="size-3.5 text-neutral-400" />
            </span>
          ) : null}
        </div>
        {stage.description ? <p className="truncate text-[12px] text-neutral-500">{stage.description}</p> : null}
        <TeamLine stage={stage} anyRestricted={anyRestricted} />
      </div>
      <Switch checked={stage.enabled} onCheckedChange={callbacks.onToggle} aria-label="Étape activée" />
      <RowMenu
        menuOpen={callbacks.menuOpen}
        onMenu={callbacks.onMenu}
        onEdit={callbacks.onEdit}
        onDuplicate={callbacks.onDuplicate}
        onMakeDefault={stage.isDefault ? undefined : callbacks.onMakeDefault}
        onDelete={callbacks.onDelete}
      />
    </div>
  )
}

type Group = GlobalRow & { stages: WorkflowStage[] }

function StatusBlock({
  group,
  sensors,
  menuId,
  anyRestricted,
  onMenu,
  onAdd,
  onEdit,
  onDuplicate,
  onMakeDefault,
  onDelete,
  onToggle,
  onDragEnd,
}: {
  group: Group
  sensors: ReturnType<typeof useSensors>
  menuId: string | null
  anyRestricted: boolean
  onMenu: (id: string) => void
  onAdd: () => void
  onEdit: (stage: WorkflowStage) => void
  onDuplicate: (stage: WorkflowStage) => void
  onMakeDefault: (stage: WorkflowStage) => void
  onDelete: (stage: WorkflowStage) => void
  onToggle: (stage: WorkflowStage, enabled: boolean) => void
  onDragEnd: (event: DragEndEvent) => void
}) {
  const only = group.stages.length === 1 ? group.stages[0] : null
  const callbacks = (stage: WorkflowStage): StageCallbacks => ({
    menuOpen: menuId === stage.id,
    onMenu: () => onMenu(stage.id),
    onEdit: () => onEdit(stage),
    onDuplicate: () => onDuplicate(stage),
    onMakeDefault: () => onMakeDefault(stage),
    onDelete: () => onDelete(stage),
    onToggle: (enabled: boolean) => onToggle(stage, enabled),
  })

  if (only && only.name === group.label) {
    return (
      <div className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
        <div className={cn('flex items-center gap-2 px-4 py-2.5', !only.enabled && 'opacity-50')}>
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: group.color }} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-[14px] font-semibold">{group.label}</span>
              <span className="truncate text-[12px] text-neutral-500">{group.meaning}</span>
              {group.systemOnly ? (
                <span title="Déplacement automatique uniquement" aria-label="Déplacement automatique uniquement">
                  <Lock className="size-3.5 text-neutral-400" />
                </span>
              ) : null}
            </div>
            {only.description ? <p className="truncate text-[12px] text-neutral-500">{only.description}</p> : null}
            <TeamLine stage={only} anyRestricted={anyRestricted} />
          </div>
          <button
            type="button"
            className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-primary hover:underline"
            onClick={onAdd}
          >
            <Plus className="size-3.5" />
            Ajouter une étape
          </button>
          <Switch checked={only.enabled} onCheckedChange={callbacks(only).onToggle} aria-label="Étape activée" />
          <RowMenu
            menuOpen={menuId === only.id}
            onMenu={() => onMenu(only.id)}
            onEdit={() => onEdit(only)}
            onDuplicate={() => onDuplicate(only)}
            onMakeDefault={only.isDefault ? undefined : () => onMakeDefault(only)}
            onDelete={() => onDelete(only)}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-neutral-100 px-4 py-2.5 dark:border-neutral-800">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: group.color }} />
        <span className="text-[14px] font-semibold">{group.label}</span>
        <span className="truncate text-[12px] text-neutral-500">{group.meaning}</span>
        {group.systemOnly ? (
          <span title="Déplacement automatique uniquement" aria-label="Déplacement automatique uniquement">
            <Lock className="size-3.5 text-neutral-400" />
          </span>
        ) : null}
        {group.stages.length > 1 ? (
          <span className="text-[12px] text-neutral-400">{group.stages.length} étapes</span>
        ) : null}
        <button
          type="button"
          className="ms-auto inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-primary hover:underline"
          onClick={onAdd}
        >
          <Plus className="size-3.5" />
          Ajouter une étape
        </button>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={group.stages.map((stage) => stage.id)} strategy={verticalListSortingStrategy}>
          {group.stages.map((stage) => (
            <StageRow
              key={stage.id}
              stage={stage}
              showDefaultBadge={group.stages.length > 1}
              anyRestricted={anyRestricted}
              systemOnly={group.systemOnly}
              {...callbacks(stage)}
            />
          ))}
        </SortableContext>
      </DndContext>
    </div>
  )
}

