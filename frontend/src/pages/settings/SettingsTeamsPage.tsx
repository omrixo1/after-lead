import { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  HelpCircle,
  Loader2,
  MoreHorizontal,
  Plus,
  Search,
  X,
} from 'lucide-react'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  deleteWorkTeam,
  fetchSettingsUsers,
  fetchWorkTeamsDetailed,
  saveWorkTeam,
  type SettingsUserRow,
  type WorkTeamDetailed,
} from '@/lib/team-api'
import { useMyAccess } from '@/lib/use-my-access'
import { ALL_PERMISSION_KEYS, PERMISSION_MODULES } from '@/lib/team-permissions'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { cn } from '@/lib/utils'
import {
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  sx,
} from '@/pages/settings/settings-ui'
import { Avatar } from '@/pages/settings/SettingsUsersPage'

type TeamDraft = {
  id?: string
  name: string
  memberUserIds: string[]
  permissions: string[]
  restrictStages: boolean
  stageAccess: Record<string, { canView: boolean; canManage: boolean }>
}

function draftFromTeam(team: WorkTeamDetailed): TeamDraft {
  return {
    id: team.id,
    name: team.name,
    memberUserIds: team.members.map((member) => member.id),
    permissions: [...team.permissions],
    restrictStages: team.restrictStages,
    stageAccess: Object.fromEntries(
      team.stageAccess.map((row) => [row.stageId, { canView: row.canView, canManage: row.canManage }]),
    ),
  }
}

const emptyDraft = (): TeamDraft => ({
  name: '',
  memberUserIds: [],
  permissions: [],
  restrictStages: false,
  stageAccess: {},
})

export function SettingsTeamsPage() {
  const { token, user } = useAuth()
  const { can: canPerm } = useMyAccess(token)
  const manage = canManageTeam(user) || canPerm('users.manage')
  const [teams, setTeams] = useState<WorkTeamDetailed[]>([])
  const [users, setUsers] = useState<SettingsUserRow[]>([])
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [draft, setDraft] = useState<TeamDraft | null>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)

  async function reload() {
    if (!token) return
    const [teamsRes, usersRes, catalog] = await Promise.all([
      fetchWorkTeamsDetailed(token),
      fetchSettingsUsers(token).catch(() => null),
      fetchWorkflow(token).catch(() => null),
    ])
    setTeams(teamsRes.teams)
    if (usersRes) setUsers(usersRes.members.filter((member) => !member.disabledAt))
    if (catalog) setStages(catalog.stages)
  }

  useEffect(() => {
    if (!token) return
    setLoading(true)
    reload()
      .catch((err) => setError(err instanceof Error ? err.message : 'Erreur'))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const filtered = useMemo(
    () => teams.filter((team) => team.name.toLowerCase().includes(query.trim().toLowerCase())),
    [teams, query],
  )

  if (!manage) {
    return (
      <div className={sx.page}>
        <SettingsPageHeader title="Gestion des équipes" description="Équipes, membres, permissions et accès aux étapes." />
        <SettingsReadonlyBanner />
      </div>
    )
  }
  if (loading) return <SettingsPageSkeleton variant="team" />

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title="Gestion des équipes"
        description="Les permissions effectives d’un membre sont l’union de ses équipes."
        action={
          <button type="button" className={sx.btnPrimary} onClick={() => setDraft(emptyDraft())}>
            <Plus className="size-4" />
            Créer une équipe
          </button>
        }
      />
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">{error}</p>
      ) : null}

      <div className="relative mb-4 max-w-sm">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
        <input
          className={cn(sx.control, 'ps-9')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Rechercher une équipe…"
          aria-label="Rechercher une équipe"
        />
      </div>

      {selected.size > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900">
          <span className="text-[13px] font-medium">{selected.size} sélectionnée{selected.size > 1 ? 's' : ''}</span>
          <span className="mx-1 h-4 w-px bg-neutral-200 dark:bg-neutral-700" />
          <button
            type="button"
            className="text-[13px] font-medium text-red-700 hover:underline"
            onClick={async () => {
              if (!token) return
              if (!window.confirm(`Supprimer ${selected.size} équipe(s) ?`)) return
              for (const id of selected) await deleteWorkTeam(token, id)
              setSelected(new Set())
              await reload()
            }}
          >
            Supprimer
          </button>
          <button type="button" className="ms-auto text-[13px] text-neutral-500 hover:underline" onClick={() => setSelected(new Set())}>
            Tout désélectionner
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-700">
              <th className="w-10 px-3 py-2.5">
                <input
                  type="checkbox"
                  className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                  aria-label="Tout sélectionner"
                  checked={filtered.length > 0 && filtered.every((team) => selected.has(team.id))}
                  onChange={(event) =>
                    setSelected(event.target.checked ? new Set(filtered.map((team) => team.id)) : new Set())
                  }
                />
              </th>
              <th className="px-3 py-2.5 font-medium">Nom de l’équipe</th>
              <th className="px-3 py-2.5 font-medium">Membres</th>
              <th className="px-3 py-2.5 font-medium">Permissions</th>
              <th className="px-3 py-2.5 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((team) => {
              const modules = PERMISSION_MODULES.filter((module) =>
                module.permissions.some((permission) => team.permissions.includes(permission.key)),
              )
              return (
                <tr key={team.id} className="border-b border-neutral-100 last:border-b-0 dark:border-neutral-800">
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                      aria-label={`Sélectionner ${team.name}`}
                      checked={selected.has(team.id)}
                      onChange={(event) =>
                        setSelected((prev) => {
                          const next = new Set(prev)
                          if (event.target.checked) next.add(team.id)
                          else next.delete(team.id)
                          return next
                        })
                      }
                    />
                  </td>
                  <td className="px-3 py-2.5 font-medium">{team.name}</td>
                  <td className="px-3 py-2.5">
                    <span className="flex -space-x-1.5">
                      {team.members.slice(0, 6).map((member) => (
                        <Avatar key={member.id} size="sm" name={member.fullName ?? member.email} email={member.email} />
                      ))}
                      {team.members.length > 6 ? (
                        <span className="flex size-6 items-center justify-center rounded-full bg-neutral-100 text-[9px] font-semibold text-neutral-500 dark:bg-neutral-800">
                          +{team.members.length - 6}
                        </span>
                      ) : null}
                      {team.members.length === 0 ? <span className="text-neutral-400">—</span> : null}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex flex-wrap gap-1">
                      {modules.slice(0, 3).map((module) => (
                        <span key={module.id} className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium dark:bg-neutral-800">
                          {module.label}
                        </span>
                      ))}
                      {modules.length > 3 ? (
                        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500 dark:bg-neutral-800">
                          +{modules.length - 3}
                        </span>
                      ) : null}
                      {modules.length === 0 ? <span className="text-neutral-400">Aucune</span> : null}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span className="relative inline-block">
                      <button
                        type="button"
                        className="flex size-7 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                        aria-label={`Actions ${team.name}`}
                        onClick={() => setMenuFor(menuFor === team.id ? null : team.id)}
                      >
                        <MoreHorizontal className="size-4" />
                      </button>
                      {menuFor === team.id ? (
                        <>
                          <span className="fixed inset-0 z-10" onClick={() => setMenuFor(null)} />
                          <span className="absolute end-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 text-left shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
                            <button
                              type="button"
                              className="block w-full px-3 py-2 text-[13px] hover:bg-neutral-50 dark:hover:bg-neutral-800"
                              onClick={() => {
                                setMenuFor(null)
                                setDraft(draftFromTeam(team))
                              }}
                            >
                              Modifier
                            </button>
                            <button
                              type="button"
                              className="block w-full px-3 py-2 text-[13px] text-red-600 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                              onClick={async () => {
                                setMenuFor(null)
                                if (!token) return
                                if (!window.confirm(`Supprimer l’équipe « ${team.name} » ?`)) return
                                await deleteWorkTeam(token, team.id)
                                await reload()
                              }}
                            >
                              Supprimer
                            </button>
                          </span>
                        </>
                      ) : null}
                    </span>
                  </td>
                </tr>
              )
            })}
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                  Aucune équipe ne correspond.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <TeamDrawer
        draft={draft}
        users={users}
        stages={stages}
        onClose={() => setDraft(null)}
        onChange={setDraft}
        onSaved={async () => {
          setDraft(null)
          await reload()
        }}
      />
    </div>
  )
}

function Section({
  title,
  badge,
  open,
  onToggle,
  children,
}: {
  title: string
  badge?: string
  open: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <div className="border-b border-neutral-100 last:border-b-0 dark:border-neutral-800">
      <button type="button" className="flex w-full items-center gap-2 py-3 text-left" onClick={onToggle} aria-expanded={open}>
        <ChevronDown className={cn('size-4 text-neutral-400 transition-transform', !open && '-rotate-90')} />
        <span className="flex-1 text-[13px] font-semibold">{title}</span>
        {badge ? (
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500 dark:bg-neutral-800">
            {badge}
          </span>
        ) : null}
      </button>
      {open ? <div className="pb-4">{children}</div> : null}
    </div>
  )
}

function TeamDrawer({
  draft,
  users,
  stages,
  onClose,
  onChange,
  onSaved,
}: {
  draft: TeamDraft | null
  users: SettingsUserRow[]
  stages: WorkflowStage[]
  onClose: () => void
  onChange: (draft: TeamDraft | null) => void
  onSaved: () => Promise<void>
}) {
  const { token } = useAuth()
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({ name: true, members: true, permissions: true, stages: true })
  const [memberQuery, setMemberQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (draft) {
      setDirty(false)
      setMemberQuery('')
      setFormError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id])

  if (!draft) {
    return (
      <Sheet open={false} onOpenChange={() => undefined}>
        <SheetContent className="w-full sm:max-w-[480px]" />
      </Sheet>
    )
  }

  const allOpen = Object.values(openSections).every(Boolean)
  const toggleAll = () => {
    const next = !allOpen
    setOpenSections({ name: next, members: next, permissions: next, stages: next })
  }

  const grantedView = stages.filter((stage) => {
    const row = draft.stageAccess[stage.id]
    return row?.canView || row?.canManage
  }).length

  function setStage(stageId: string, patch: Partial<{ canView: boolean; canManage: boolean }>) {
    const current = draft!.stageAccess[stageId] ?? { canView: false, canManage: false }
    const next = { ...current, ...patch }
    if (next.canManage) next.canView = true
    if (!next.canView) next.canManage = false
    onChange({ ...draft!, stageAccess: { ...draft!.stageAccess, [stageId]: next } })
    setDirty(true)
  }

  function setAllStages(canView: boolean, canManage: boolean) {
    onChange({
      ...draft!,
      stageAccess: Object.fromEntries(stages.map((stage) => [stage.id, { canView, canManage }])),
    })
    setDirty(true)
  }

  async function save() {
    if (!token || !draft) return
    setBusy(true)
    setFormError(null)
    try {
      await saveWorkTeam(token, {
        id: draft.id,
        name: draft.name.trim(),
        memberUserIds: draft.memberUserIds,
        permissions: draft.permissions,
        restrictStages: draft.restrictStages,
        stageAccess: Object.entries(draft.stageAccess).map(([stageId, row]) => ({ stageId, ...row })),
      })
      await onSaved()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={Boolean(draft)}
      onOpenChange={(open) => {
        if (open) return
        if (dirty && !window.confirm('Modifications non enregistrées. Fermer sans enregistrer ?')) return
        onClose()
      }}
    >
      <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 max-sm:w-full! sm:max-w-[480px]">
        <SheetHeader className="shrink-0 border-b border-neutral-200 px-5 py-4 pe-12 dark:border-neutral-700">
          <SheetTitle className="text-[16px] font-semibold">
            {draft.id ? 'Modifier l’équipe' : 'Créer une équipe'}
          </SheetTitle>
          <SheetDescription className="text-[13px] text-neutral-500">
            Membres, permissions et accès aux étapes de cette équipe.
          </SheetDescription>
        </SheetHeader>

        <div className="flex shrink-0 items-center justify-between px-5 pt-3">
          <span className="text-[12px] text-neutral-400">{dirty ? 'Modifications non enregistrées' : ''}</span>
          <button type="button" className="text-[12px] font-medium text-primary hover:underline" onClick={toggleAll}>
            {allOpen ? 'Tout replier' : 'Tout déplier'}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2">
          <Section title="Nom de l’équipe" open={openSections.name} onToggle={() => setOpenSections({ ...openSections, name: !openSections.name })}>
            <input
              className={sx.control}
              value={draft.name}
              placeholder="Ex. Confirmation"
              onChange={(event) => {
                onChange({ ...draft, name: event.target.value })
                setDirty(true)
              }}
            />
          </Section>

          <Section
            title="Membres"
            badge={String(draft.memberUserIds.length)}
            open={openSections.members}
            onToggle={() => setOpenSections({ ...openSections, members: !openSections.members })}
          >
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
              <input
                className={cn(sx.control, 'ps-9')}
                value={memberQuery}
                onChange={(event) => setMemberQuery(event.target.value)}
                placeholder="Ajouter un membre…"
                aria-label="Ajouter un membre"
              />
            </div>
            {memberQuery.trim() ? (
              <div className="mb-2 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700">
                {users
                  .filter(
                    (member) =>
                      !draft.memberUserIds.includes(member.user.id) &&
                      (member.user.fullName ?? '').toLowerCase().includes(memberQuery.toLowerCase()) ||
                      member.user.email.toLowerCase().includes(memberQuery.toLowerCase()),
                  )
                  .filter((member) => !draft.memberUserIds.includes(member.user.id))
                  .slice(0, 6)
                  .map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800"
                      onClick={() => {
                        onChange({ ...draft, memberUserIds: [...draft.memberUserIds, member.user.id] })
                        setDirty(true)
                        setMemberQuery('')
                      }}
                    >
                      <Avatar size="sm" name={member.user.fullName ?? member.user.email} email={member.user.email} />
                      <span className="min-w-0 flex-1 truncate text-[13px]">{member.user.fullName || member.user.email}</span>
                      <Plus className="size-3.5 text-neutral-400" />
                    </button>
                  ))}
              </div>
            ) : null}
            <div className="space-y-1">
              {draft.memberUserIds.map((userId) => {
                const member = users.find((row) => row.user.id === userId)
                if (!member) return null
                return (
                  <div key={userId} className="flex items-center gap-2 rounded-lg px-1.5 py-1.5">
                    <Avatar size="sm" name={member.user.fullName ?? member.user.email} email={member.user.email} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{member.user.fullName || member.user.email}</span>
                      <span className="block truncate text-[11px] text-neutral-400">{member.user.email}</span>
                    </span>
                    <button
                      type="button"
                      className="flex size-6 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800"
                      aria-label="Retirer le membre"
                      onClick={() => {
                        onChange({ ...draft, memberUserIds: draft.memberUserIds.filter((id) => id !== userId) })
                        setDirty(true)
                      }}
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                )
              })}
              {draft.memberUserIds.length === 0 ? (
                <p className="text-[12px] text-neutral-400">Aucun membre pour le moment.</p>
              ) : null}
            </div>
          </Section>

          <Section
            title="Permissions"
            badge={`${draft.permissions.length}/${ALL_PERMISSION_KEYS.length}`}
            open={openSections.permissions}
            onToggle={() => setOpenSections({ ...openSections, permissions: !openSections.permissions })}
          >
            <label className="mb-2 flex cursor-pointer items-center gap-2 text-[13px] font-medium">
              <input
                type="checkbox"
                className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                checked={draft.permissions.length === ALL_PERMISSION_KEYS.length}
                onChange={(event) => {
                  onChange({ ...draft, permissions: event.target.checked ? [...ALL_PERMISSION_KEYS] : [] })
                  setDirty(true)
                }}
              />
              Tout sélectionner
            </label>
            <div className="space-y-3">
              {PERMISSION_MODULES.map((module) => {
                const keys = module.permissions.map((permission) => permission.key)
                const granted = keys.filter((key) => draft.permissions.includes(key)).length
                const state = granted === 0 ? 'none' : granted === keys.length ? 'all' : 'some'
                return (
                  <div key={module.id} className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-700">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                        checked={state === 'all'}
                        ref={(el) => {
                          if (el) el.indeterminate = state === 'some'
                        }}
                        onChange={(event) => {
                          const next = event.target.checked
                            ? [...new Set([...draft.permissions, ...keys])]
                            : draft.permissions.filter((key) => !keys.includes(key))
                          onChange({ ...draft, permissions: next })
                          setDirty(true)
                        }}
                      />
                      <span className="flex-1 text-[13px] font-semibold">{module.label}</span>
                      <span className="text-[11px] text-neutral-400">
                        {granted}/{keys.length}
                      </span>
                    </label>
                    <div className="mt-2 space-y-1.5 ps-5">
                      {module.permissions.map((permission) => (
                        <label key={permission.key} className="flex cursor-pointer items-start gap-2">
                          <input
                            type="checkbox"
                            className="mt-0.5 size-3.5 accent-neutral-900 dark:accent-neutral-100"
                            checked={draft.permissions.includes(permission.key)}
                            onChange={(event) => {
                              const next = event.target.checked
                                ? [...draft.permissions, permission.key]
                                : draft.permissions.filter((key) => key !== permission.key)
                              onChange({ ...draft, permissions: next })
                              setDirty(true)
                            }}
                          />
                          <span className="min-w-0">
                            <span className="block text-[13px]">{permission.label}</span>
                            <span className="block text-[11px] leading-4 text-neutral-400">{permission.description}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </Section>

          <Section
            title="Étapes"
            badge={draft.restrictStages ? `${grantedView}/${stages.length}` : 'Toutes'}
            open={openSections.stages}
            onToggle={() => setOpenSections({ ...openSections, stages: !openSections.stages })}
          >
            <div className="flex items-center justify-between gap-4">
              <p className="flex items-center gap-1.5 text-[13px] font-medium">
                Restreindre l’accès aux étapes
                <span title="Par défaut, l’équipe voit toutes les étapes du workflow. Activez pour ne lui donner que certaines étapes, en lecture (Voir) ou en gestion (Gérer).">
                  <HelpCircle className="size-3.5 text-neutral-400" />
                </span>
              </p>
              <Switch
                checked={draft.restrictStages}
                onCheckedChange={(checked) => {
                  onChange({ ...draft, restrictStages: checked })
                  setDirty(true)
                }}
                aria-label="Restreindre l’accès aux étapes"
              />
            </div>
            {!draft.restrictStages ? (
              <p className="mt-2 text-[12px] leading-5 text-neutral-500">Cette équipe voit toutes les étapes.</p>
            ) : (
              <>
                <p className="mt-2 text-[12px] leading-5 text-neutral-500">
                  Choisissez les étapes que cette équipe peut voir et gérer, et vers lesquelles ses membres
                  peuvent déplacer les commandes.
                </p>
                <div className="mt-3 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-neutral-100 text-left text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-800">
                        <th className="px-3 py-2 font-medium">Étape</th>
                        <th className="w-16 px-2 py-2 text-center font-medium">Voir</th>
                        <th className="w-16 px-2 py-2 text-center font-medium">Gérer</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-neutral-100 bg-neutral-50/60 dark:border-neutral-800 dark:bg-neutral-800/40">
                        <td className="px-3 py-2 font-medium">Toutes les étapes</td>
                        <td className="px-2 py-2 text-center">
                          <Switch
                            checked={stages.length > 0 && stages.every((stage) => draft.stageAccess[stage.id]?.canView || draft.stageAccess[stage.id]?.canManage)}
                            onCheckedChange={(checked) => setAllStages(checked, stages.every((stage) => draft.stageAccess[stage.id]?.canManage) && checked)}
                            aria-label="Toutes les étapes — Voir"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <Switch
                            checked={stages.length > 0 && stages.every((stage) => draft.stageAccess[stage.id]?.canManage)}
                            onCheckedChange={(checked) => setAllStages(checked || stages.every((stage) => draft.stageAccess[stage.id]?.canView), checked)}
                            aria-label="Toutes les étapes — Gérer"
                          />
                        </td>
                      </tr>
                      {stages.map((stage) => {
                        const row = draft.stageAccess[stage.id] ?? { canView: false, canManage: false }
                        return (
                          <tr key={stage.id} className="border-b border-neutral-50 last:border-b-0 dark:border-neutral-800/60">
                            <td className="px-3 py-2">
                              <span className="flex items-center gap-2">
                                <span className="size-2.5 shrink-0 rounded-full" style={{ background: stage.color }} />
                                <span className="truncate">{stage.name}</span>
                              </span>
                            </td>
                            <td className="px-2 py-2 text-center">
                              <Switch checked={row.canView || row.canManage} onCheckedChange={(checked) => setStage(stage.id, { canView: checked })} aria-label={`Voir ${stage.name}`} />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <Switch checked={row.canManage} onCheckedChange={(checked) => setStage(stage.id, { canManage: checked })} aria-label={`Gérer ${stage.name}`} />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                {grantedView === 0 ? (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                    Cette équipe ne voit encore aucune étape.
                  </p>
                ) : null}
              </>
            )}
          </Section>

          {formError ? (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">{formError}</p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-neutral-200 px-5 py-4 dark:border-neutral-700">
          <button
            type="button"
            className={sx.btnSecondary}
            onClick={() => {
              if (dirty && !window.confirm('Modifications non enregistrées. Fermer sans enregistrer ?')) return
              onClose()
            }}
          >
            Annuler
          </button>
          <button type="button" className={sx.btnPrimary} disabled={busy || !draft.name.trim()} onClick={() => void save()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            Enregistrer
          </button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
