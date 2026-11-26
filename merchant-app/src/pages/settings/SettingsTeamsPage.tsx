import { useEffect, useMemo, useState } from 'react'
import { Button, IconButton } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import {
  ChevronDown,
  HelpCircle,
  MoreHorizontal,
  Plus,
  Search,
  X,
} from 'lucide-react'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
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
import { useI18n } from '@/lib/i18n'
import { useStageLabel } from '@/lib/stage-label'
import { useMyAccess } from '@/lib/use-my-access'
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_MODULES,
  grantPermission,
  permissionDescKey,
  permissionLabelKey,
  permissionModuleLabelKey,
} from '@/lib/team-permissions'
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
  const { t } = useI18n()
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
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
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
        <SettingsPageHeader title={t('settings.teams.title')} tip={t('settings.teams.readonlyDesc')} />
        <SettingsReadonlyBanner />
      </div>
    )
  }
  if (loading) return <SettingsPageSkeleton variant="team" />

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('settings.teams.title')}
        tip={t('settings.teams.desc')}
        action={
          <Button variant="primary" type="button" onClick={() => setDraft(emptyDraft())}>
            <Plus className="size-4" />
            {t('settings.teams.create')}
          </Button>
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
          placeholder={t('settings.teams.searchPlaceholder')}
          aria-label={t('settings.teams.searchLabel')}
        />
      </div>

      {selected.size > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-surface-border bg-surface-2 shadow-card px-3 py-2">
          <span className="text-[13px] font-medium">{t('settings.teams.selectedCount', { count: selected.size })}</span>
          <span className="mx-1 h-4 w-px bg-neutral-200 dark:bg-neutral-700" />
          <Button
            variant="ghost"
            size="sm"
            className="text-red-700 hover:text-red-800 dark:text-red-300"
            onClick={async () => {
              if (!token) return
              if (!window.confirm(t('settings.teams.deleteSelectedConfirm', { count: selected.size }))) return
              for (const id of selected) await deleteWorkTeam(token, id)
              setSelected(new Set())
              await reload()
            }}
          >
            {t('common.delete')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="ms-auto text-neutral-500"
            onClick={() => setSelected(new Set())}
          >
            {t('settings.teams.deselectAll')}
          </Button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-700">
              <th className="w-10 px-3 py-2.5">
                <input
                  type="checkbox"
                  className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                  aria-label={t('settings.teams.selectAll')}
                  checked={filtered.length > 0 && filtered.every((team) => selected.has(team.id))}
                  onChange={(event) =>
                    setSelected(event.target.checked ? new Set(filtered.map((team) => team.id)) : new Set())
                  }
                />
              </th>
              <th className="px-3 py-2.5 font-medium">{t('settings.teams.col.name')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.teams.col.members')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.teams.col.permissions')}</th>
              <th className="w-12 px-2 py-2.5 text-right align-middle font-medium">{t('settings.teams.col.actions')}</th>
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
                      aria-label={t('settings.teams.selectTeam', { name: team.name })}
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
                          {t(permissionModuleLabelKey(module.id))}
                        </span>
                      ))}
                      {modules.length > 3 ? (
                        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500 dark:bg-neutral-800">
                          +{modules.length - 3}
                        </span>
                      ) : null}
                      {modules.length === 0 ? <span className="text-neutral-400">{t('settings.teams.none')}</span> : null}
                    </span>
                  </td>
                  <td className="w-12 px-2 py-2.5 text-right align-middle">
                    <DropdownMenu
                      open={menuFor === team.id}
                      onOpenChange={(next) => setMenuFor(next ? team.id : null)}
                    >
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('settings.teams.actionsFor', { name: team.name })}
                          className="text-neutral-500 hover:text-neutral-800"
                        >
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem
                          onSelect={() => {
                            setMenuFor(null)
                            setDraft(draftFromTeam(team))
                          }}
                        >
                          {t('common.edit')}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={async () => {
                            setMenuFor(null)
                            if (!token) return
                            if (!window.confirm(t('settings.teams.deleteConfirm', { name: team.name }))) return
                            await deleteWorkTeam(token, team.id)
                            await reload()
                          }}
                        >
                          {t('common.delete')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              )
            })}
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                  {t('settings.teams.empty')}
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
      <Button
        variant="ghost"
        className="flex h-auto w-full items-center justify-start gap-2 px-0 py-3 text-left active:scale-100"
        onClick={onToggle}
        aria-expanded={open}
      >
        <ChevronDown className={cn('size-4 text-neutral-400 transition-transform', !open && '-rotate-90')} />
        <span className="flex-1 text-[13px] font-semibold">{title}</span>
        {badge ? (
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500 dark:bg-neutral-800">
            {badge}
          </span>
        ) : null}
      </Button>
      <Collapsible open={open}>
        <CollapsibleContent>
          <div className="pb-4">{children}</div>
        </CollapsibleContent>
      </Collapsible>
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
  const { t } = useI18n()
  const stageLabel = useStageLabel()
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
      setFormError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={Boolean(draft)}
      onOpenChange={(open) => {
        if (open) return
        if (dirty && !window.confirm(t('settings.teams.closeConfirm'))) return
        onClose()
      }}
    >
      <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 max-sm:w-full! sm:max-w-[480px]">
        <SheetHeader className="shrink-0 border-b border-neutral-200 px-5 py-4 pe-12 dark:border-neutral-700">
          <SheetTitle className="text-[16px] font-semibold">
            {draft.id ? t('settings.teams.editTeam') : t('settings.teams.create')}
          </SheetTitle>
          <SheetDescription className="text-[13px] text-neutral-500">
            {t('settings.teams.drawerSubtitle')}
          </SheetDescription>
        </SheetHeader>

        <div className="flex shrink-0 items-center justify-between px-5 pt-3">
          <span className="text-[12px] text-neutral-400">{dirty ? t('settings.common.unsavedChanges') : ''}</span>
          <Button variant="link" size="sm" onClick={toggleAll}>
            {allOpen ? t('settings.teams.collapseAll') : t('settings.teams.expandAll')}
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2">
          <Section title={t('settings.teams.sectionName')} open={openSections.name} onToggle={() => setOpenSections({ ...openSections, name: !openSections.name })}>
            <input
              className={sx.control}
              value={draft.name}
              placeholder={t('settings.teams.namePlaceholder')}
              onChange={(event) => {
                onChange({ ...draft, name: event.target.value })
                setDirty(true)
              }}
            />
          </Section>

          <Section
            title={t('settings.teams.sectionMembers')}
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
                placeholder={t('settings.teams.addMemberPlaceholder')}
                aria-label={t('settings.teams.addMemberLabel')}
              />
            </div>
            {memberQuery.trim() ? (
              <div className="mb-2 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700">
                {users
                  .filter(
                    (member) =>
                      !draft.memberUserIds.includes(member.user.id) &&
                      (member.user.fullName ?? '').toLowerCase().includes(memberQuery.toLowerCase()) ||
                      (member.user.email ?? '').toLowerCase().includes(memberQuery.toLowerCase()) ||
                      (member.user.phone ?? '').includes(memberQuery.trim()),
                  )
                  .filter((member) => !draft.memberUserIds.includes(member.user.id))
                  .slice(0, 6)
                  .map((member) => (
                    <Button
                      key={member.id}
                      variant="ghost"
                      className="flex h-auto w-full items-center justify-start gap-2 whitespace-normal px-3 py-2 text-left font-normal active:scale-100"
                      onClick={() => {
                        onChange({ ...draft, memberUserIds: [...draft.memberUserIds, member.user.id] })
                        setDirty(true)
                        setMemberQuery('')
                      }}
                    >
                      <Avatar size="sm" name={member.user.fullName || member.user.phone || ''} />
                      <span className="min-w-0 flex-1 truncate text-[13px]">{member.user.fullName || member.user.phone || ''}</span>
                      <Plus className="size-3.5 text-neutral-400" />
                    </Button>
                  ))}
              </div>
            ) : null}
            <div className="space-y-1">
              {draft.memberUserIds.map((userId) => {
                const member = users.find((row) => row.user.id === userId)
                if (!member) return null
                return (
                  <div key={userId} className="flex items-center gap-2 rounded-lg px-1.5 py-1.5">
                    <Avatar size="sm" name={member.user.fullName || member.user.phone || ''} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{member.user.fullName || member.user.phone || ''}</span>
                      <span className="block truncate text-[11px] text-neutral-400">{member.user.email ?? member.user.phone ?? ''}</span>
                    </span>
                    <IconButton
                      icon={<X className="size-3.5" />}
                      label={t('settings.teams.removeMember')}
                      variant="ghost"
                      size="icon-sm"
                      className="size-6 text-neutral-400 hover:text-neutral-700"
                      onClick={() => {
                        onChange({ ...draft, memberUserIds: draft.memberUserIds.filter((id) => id !== userId) })
                        setDirty(true)
                      }}
                    />
                  </div>
                )
              })}
              {draft.memberUserIds.length === 0 ? (
                <p className="text-[12px] text-neutral-400">{t('settings.teams.noMemberYet')}</p>
              ) : null}
            </div>
          </Section>

          <Section
            title={t('settings.teams.sectionPermissions')}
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
              {t('settings.teams.selectAllPerms')}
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
                      <span className="flex-1 text-[13px] font-semibold">{t(permissionModuleLabelKey(module.id))}</span>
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
                                ? grantPermission(draft.permissions, permission.key)
                                : draft.permissions.filter((key) => key !== permission.key)
                              onChange({ ...draft, permissions: next })
                              setDirty(true)
                            }}
                          />
                          <span className="min-w-0">
                            <span className="block text-[13px]">{t(permissionLabelKey(permission.key))}</span>
                            <span className="block text-[11px] leading-4 text-neutral-400">{t(permissionDescKey(permission.key))}</span>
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
            title={t('settings.teams.sectionStages')}
            badge={draft.restrictStages ? `${grantedView}/${stages.length}` : t('settings.teams.allStages')}
            open={openSections.stages}
            onToggle={() => setOpenSections({ ...openSections, stages: !openSections.stages })}
          >
            <div className="flex items-center justify-between gap-4">
              <p className="flex items-center gap-1.5 text-[13px] font-medium">
                {t('settings.teams.restrict')}
                <span title={t('settings.teams.restrictTitle')}>
                  <HelpCircle className="size-3.5 text-neutral-400" />
                </span>
              </p>
              <Switch
                checked={draft.restrictStages}
                onCheckedChange={(checked) => {
                  onChange({ ...draft, restrictStages: checked })
                  setDirty(true)
                }}
                aria-label={t('settings.teams.restrict')}
              />
            </div>
            {!draft.restrictStages ? (
              <p className="mt-2 text-[12px] leading-5 text-neutral-500">{t('settings.teams.seesAll')}</p>
            ) : (
              <>
                <p className="mt-2 text-[12px] leading-5 text-neutral-500">
                  {t('settings.teams.chooseStages')}
                </p>
                <div className="mt-3 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-neutral-100 text-left text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-800">
                        <th className="px-3 py-2 font-medium">{t('settings.teams.col.stage')}</th>
                        <th className="w-16 px-2 py-2 text-center font-medium">{t('settings.teams.col.view')}</th>
                        <th className="w-16 px-2 py-2 text-center font-medium">{t('settings.teams.col.manage')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-neutral-100 bg-neutral-50/60 dark:border-neutral-800 dark:bg-neutral-800/40">
                        <td className="px-3 py-2 font-medium">{t('settings.teams.allStagesRow')}</td>
                        <td className="px-2 py-2 text-center">
                          <Switch
                            checked={stages.length > 0 && stages.every((stage) => draft.stageAccess[stage.id]?.canView || draft.stageAccess[stage.id]?.canManage)}
                            onCheckedChange={(checked) => setAllStages(checked, stages.every((stage) => draft.stageAccess[stage.id]?.canManage) && checked)}
                            aria-label={t('settings.teams.viewAll')}
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <Switch
                            checked={stages.length > 0 && stages.every((stage) => draft.stageAccess[stage.id]?.canManage)}
                            onCheckedChange={(checked) => setAllStages(checked || stages.every((stage) => draft.stageAccess[stage.id]?.canView), checked)}
                            aria-label={t('settings.teams.manageAll')}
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
                                <span className="truncate">{stageLabel(stage)}</span>
                              </span>
                            </td>
                            <td className="px-2 py-2 text-center">
                              <Switch size="sm" checked={row.canView || row.canManage} onCheckedChange={(checked) => setStage(stage.id, { canView: checked })} aria-label={t('settings.teams.viewStage', { name: stageLabel(stage) })} />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <Switch size="sm" checked={row.canManage} onCheckedChange={(checked) => setStage(stage.id, { canManage: checked })} aria-label={t('settings.teams.manageStage', { name: stageLabel(stage) })} />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                {grantedView === 0 ? (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                    {t('settings.teams.noStageYet')}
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
          <Button variant="secondary" type="button"
            onClick={() => {
              if (dirty && !window.confirm(t('settings.teams.closeConfirm'))) return
              onClose()
            }}
          >
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="button" disabled={busy || !draft.name.trim()} onClick={() => void save()} loading={busy}>
            {t('common.save')}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
