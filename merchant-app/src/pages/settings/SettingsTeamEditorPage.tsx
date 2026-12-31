import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  BarChart3,
  Boxes,
  Calendar,
  ChevronDown,
  Home,
  Package,
  Pencil,
  Phone,
  Search,
  Settings,
  Sparkles,
  Store,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { Button, SegmentedControl, useConfirm } from '@afterlead/ui'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  PERMISSION_MODULES,
  PERMISSION_PRESETS,
  applyPermissionToggle,
  permissionLabelKey,
  permissionModuleLabelKey,
  permissionPageLabelKey,
  permissionPresetLabelKey,
  persistPermissionKeys,
  type PermissionPresetId,
} from '@/lib/team-permissions'
import {
  applyModuleLevel,
  dangerousKeys,
  matchingPreset,
  moduleActionCounts,
  moduleAddsDanger,
  moduleLevel,
  permissionDiff,
  sidebarPreview,
  teamWarnings,
  visibleModules,
} from '@/lib/team-editor'
import {
  fetchSettingsUsers,
  fetchWorkTeamsDetailed,
  saveWorkTeam,
  type SettingsUserRow,
  type WorkTeamDetailed,
} from '@/lib/team-api'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import { Avatar } from '@/pages/settings/SettingsUsersPage'
import { SettingsTeamEditorSkeleton } from '@/pages/settings/settings-page-skeleton'
import { SettingsReadonlyBanner, sx, useUnsavedGuard } from '@/pages/settings/settings-ui'
import { Switch } from '@/components/ui/switch'

const PRESET_IDS = Object.keys(PERMISSION_PRESETS) as PermissionPresetId[]
const DANGEROUS = dangerousKeys()
const LIST = '/app/settings/equipe?tab=teams'

const MODULE_ICON: Record<string, typeof Home> = {
  home: Home,
  calendar: Calendar,
  orders: Package,
  confirmation: Phone,
  warehouse: Boxes,
  shipping: Truck,
  products: Boxes,
  finance: Wallet,
  hr: Users,
  analytics: BarChart3,
  pos: Store,
  ai: Sparkles,
  settings: Settings,
}

type Draft = {
  id?: string
  name: string
  memberUserIds: string[]
  permissions: string[]
  restrictStages: boolean
  stageAccess: Record<string, { canView: boolean; canManage: boolean }>
}

function draftFromTeam(team: WorkTeamDetailed): Draft {
  return {
    id: team.id,
    name: team.name,
    memberUserIds: team.members.map((member) => member.id),
    permissions: persistPermissionKeys(team.permissions),
    restrictStages: team.restrictStages,
    stageAccess: Object.fromEntries(
      team.stageAccess.map((row) => [row.stageId, { canView: row.canView, canManage: row.canManage }]),
    ),
  }
}

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim()
  if (!q) return <>{text}</>
  const i = text.toLowerCase().indexOf(q.toLowerCase())
  if (i < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-[var(--warning-bg,#fef3c7)] text-inherit">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  )
}

export function SettingsTeamEditorPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { token, user } = useAuth()
  const { t } = useI18n()
  const { can: canPerm } = useMyAccess(token)
  const manage = canManageTeam(user) || canPerm('settings.users')
  const confirm = useConfirm()
  const isNew = id === 'new'

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [users, setUsers] = useState<SettingsUserRow[]>([])
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [saved, setSaved] = useState<Draft | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [query, setQuery] = useState('')
  const [openModules, setOpenModules] = useState<Record<string, boolean>>({})
  const [membersOpen, setMembersOpen] = useState(false)
  const [memberQuery, setMemberQuery] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!token) return
    setLoading(true)
    Promise.all([
      fetchWorkTeamsDetailed(token),
      fetchSettingsUsers(token).catch(() => null),
      fetchWorkflow(token).catch(() => null),
    ])
      .then(([teamsRes, usersRes, catalog]) => {
        if (usersRes) setUsers(usersRes.members.filter((member) => !member.disabledAt))
        if (catalog) setStages(catalog.stages)
        if (isNew) {
          const empty: Draft = {
            name: t('settings.teams.editor.newName'),
            memberUserIds: [],
            permissions: [],
            restrictStages: false,
            stageAccess: {},
          }
          setSaved(empty)
          setDraft(empty)
          return
        }
        const team = teamsRes.teams.find((row) => row.id === id)
        if (!team) {
          setError(t('settings.teams.editor.notFound'))
          return
        }
        const next = draftFromTeam(team)
        setSaved(next)
        setDraft(next)
      })
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, id])

  const granted = useMemo(() => new Set(persistPermissionKeys(draft?.permissions ?? [])), [draft?.permissions])
  const dirty = Boolean(
    draft &&
      saved &&
      (draft.name !== saved.name ||
        draft.memberUserIds.join() !== saved.memberUserIds.join() ||
        permissionDiff(saved.permissions, draft.permissions).added.length +
          permissionDiff(saved.permissions, draft.permissions).removed.length >
          0 ||
        draft.restrictStages !== saved.restrictStages ||
        JSON.stringify(draft.stageAccess) !== JSON.stringify(saved.stageAccess)),
  )
  useUnsavedGuard(dirty)

  const preset = matchingPreset(draft?.permissions ?? [])
  const diff = permissionDiff(saved?.permissions ?? [], draft?.permissions ?? [])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return PERMISSION_MODULES
    return PERMISSION_MODULES.map((module) => ({
      ...module,
      pages: module.pages.filter((page) => {
        const pageLabel = t(permissionPageLabelKey(module.id, page.id.split('.').slice(1).join('.'))).toLowerCase()
        const moduleLabel = t(permissionModuleLabelKey(module.id)).toLowerCase()
        const keys = [page.viewKey, ...page.actions]
        return (
          moduleLabel.includes(q) ||
          pageLabel.includes(q) ||
          keys.some((key) => t(permissionLabelKey(key)).toLowerCase().includes(q) || key.includes(q))
        )
      }),
    })).filter((module) => module.pages.length > 0)
  }, [query, t])

  async function toggle(key: string, on: boolean) {
    if (!draft) return
    if (on && DANGEROUS.has(key)) {
      const ok = await confirm({
        title: t(permissionLabelKey(key)),
        description: t('settings.teams.dangerConfirm'),
        tone: 'danger',
        confirmLabel: t('settings.teams.dangerConfirmAction'),
        cancelLabel: t('common.cancel'),
      })
      if (!ok) return
    }
    setDraft({ ...draft, permissions: applyPermissionToggle([...granted], key, on) })
  }

  async function applyPreset(presetId: PermissionPresetId) {
    if (!draft) return
    const ok = await confirm({
      title: t('settings.teams.editor.replaceConfirm'),
      confirmLabel: t('settings.teams.editor.replaceAction'),
      cancelLabel: t('common.cancel'),
    })
    if (!ok) return
    setDraft({ ...draft, permissions: [...PERMISSION_PRESETS[presetId]] })
  }

  async function save() {
    if (!token || !draft || !draft.name.trim()) return
    setBusy(true)
    setError(null)
    try {
      const res = await saveWorkTeam(token, {
        id: draft.id,
        name: draft.name.trim(),
        memberUserIds: draft.memberUserIds,
        permissions: draft.permissions,
        restrictStages: draft.restrictStages,
        stageAccess: Object.entries(draft.stageAccess).map(([stageId, row]) => ({ stageId, ...row })),
      })
      navigate(`/app/settings/equipe/teams/${res.id}`, { replace: true })
      const next = { ...draft, id: res.id, name: draft.name.trim() }
      setSaved(next)
      setDraft(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  if (!manage) {
    return (
      <div className={sx.page}>
        <SettingsReadonlyBanner />
      </div>
    )
  }

  if (loading) return <SettingsTeamEditorSkeleton />

  if (!draft) {
    return (
      <div className={sx.page}>
        <p className="mb-4 text-body-sm text-neutral-500">
          <Link to={LIST} className="hover:text-neutral-800">
            {t('settings.nav.teams')}
          </Link>
        </p>
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-800">
          {error ?? t('settings.teams.editor.notFound')}
        </p>
      </div>
    )
  }

  const members = draft.memberUserIds
    .map((userId) => users.find((row) => row.user.id === userId))
    .filter((row): row is SettingsUserRow => Boolean(row))
  const seen = visibleModules(granted)
  const hidden = PERMISSION_MODULES.map((module) => module.id).filter((moduleId) => !seen.includes(moduleId))
  const warnings = teamWarnings(granted)
  const summary: string[] = []
  if (seen.length === 0) summary.push(t('settings.teams.editor.summaryEmpty'))
  else {
    summary.push(t('settings.teams.editor.summarySee', { pages: seen.map((id) => t(permissionModuleLabelKey(id))).join(', ') }))
    if (hidden.length) {
      summary.push(
        t('settings.teams.editor.summaryHide', { pages: hidden.slice(0, 4).map((id) => t(permissionModuleLabelKey(id))).join(', ') }),
      )
    }
    const actions = [...granted].filter((key) => !key.endsWith('.view') && !key.endsWith('.view_assigned')).slice(0, 4)
    if (actions.length) {
      summary.push(t('settings.teams.editor.summaryAct', { actions: actions.map((key) => t(permissionLabelKey(key))).join(', ') }))
    }
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col pb-24">
      <p className="mb-4 text-body-sm text-neutral-500">
        <Link to="/app/settings/equipe" className="hover:text-neutral-800">
          {t('settings.nav.usersTeamsGroup')}
        </Link>
        {' › '}
        <Link to={LIST} className="hover:text-neutral-800">
          {t('settings.nav.teams')}
        </Link>
        {' › '}
        <span className="font-medium text-neutral-900 dark:text-neutral-50">{draft.name}</span>
      </p>

      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-800">{error}</p>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <div className={cn(sx.section, 'flex flex-wrap items-center gap-4 p-5')}>
            <span className="grid size-11 place-items-center rounded-xl bg-orange-50 text-orange-600">
              <Users className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <input
                  className="min-w-0 flex-1 bg-transparent text-heading-lg font-semibold outline-none"
                  value={draft.name}
                  aria-label={t('settings.teams.editor.editName')}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
                <Pencil className="size-3.5 shrink-0 text-neutral-400" aria-hidden />
              </div>
              <p className="mt-0.5 text-body-sm text-neutral-500">
                {preset ? t(`settings.teams.presetLine.${preset}` as MessageKey) : t('settings.teams.editor.descCustom')}
              </p>
            </div>
            <div className="ms-auto flex items-center gap-3">
              <button type="button" className="flex items-center gap-2" onClick={() => setMembersOpen((open) => !open)}>
                <span className="flex -space-x-2">
                  {members.slice(0, 4).map((member) => (
                    <Avatar key={member.user.id} size="sm" name={member.user.fullName || member.user.email || ''} />
                  ))}
                </span>
                <span className="text-body-sm text-neutral-500">
                  {members.length === 1
                    ? t('settings.teams.editor.membersOne')
                    : t('settings.teams.editor.members', { count: members.length })}
                </span>
              </button>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="secondary" size="sm">
                    {t('settings.teams.editor.add')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 p-2">
                  <input
                    className={sx.control}
                    value={memberQuery}
                    onChange={(event) => setMemberQuery(event.target.value)}
                    placeholder={t('settings.teams.editor.searchMember')}
                    aria-label={t('settings.teams.editor.searchMember')}
                  />
                  <div className="mt-2 max-h-56 overflow-auto">
                    {users
                      .filter((member) => !draft.memberUserIds.includes(member.user.id))
                      .filter((member) => {
                        const q = memberQuery.trim().toLowerCase()
                        if (!q) return true
                        return (
                          (member.user.fullName ?? '').toLowerCase().includes(q) ||
                          (member.user.email ?? '').toLowerCase().includes(q)
                        )
                      })
                      .slice(0, 8)
                      .map((member) => (
                        <button
                          key={member.user.id}
                          type="button"
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-neutral-50"
                          onClick={() => {
                            setDraft({ ...draft, memberUserIds: [...draft.memberUserIds, member.user.id] })
                            setMemberQuery('')
                          }}
                        >
                          <Avatar size="sm" name={member.user.fullName || member.user.email || ''} />
                          <span className="truncate text-body-sm">{member.user.fullName || member.user.email}</span>
                        </button>
                      ))}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {membersOpen ? (
            <div className={cn(sx.section, 'divide-y divide-neutral-100')}>
              {members.map((member) => (
                <div key={member.user.id} className="flex items-center gap-2 px-4 py-2">
                  <Avatar size="sm" name={member.user.fullName || member.user.email || ''} />
                  <span className="min-w-0 flex-1 truncate text-body-sm">{member.user.fullName || member.user.email}</span>
                  <button
                    type="button"
                    className="text-neutral-400 hover:text-neutral-700"
                    aria-label={t('settings.teams.removeMember')}
                    onClick={() =>
                      setDraft({ ...draft, memberUserIds: draft.memberUserIds.filter((userId) => userId !== member.user.id) })
                    }
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          <div>
            <p className="mb-2 text-label uppercase tracking-wide text-neutral-400">{t('settings.teams.editor.startFrom')}</p>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {PRESET_IDS.map((presetId) => (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => void applyPreset(presetId)}
                  className={cn(
                    sx.section,
                    'p-3 text-left',
                    preset === presetId && 'border-neutral-900 shadow-[0_0_0_1px_#18181b]',
                  )}
                >
                  <span className="block font-semibold">{t(permissionPresetLabelKey(presetId))}</span>
                  <span className="mt-0.5 block text-body-xs text-neutral-500">
                    {t(`settings.teams.presetLine.${presetId}` as MessageKey)}
                  </span>
                </button>
              ))}
              {!preset ? (
                <div className={cn(sx.section, 'border-neutral-900 p-3 shadow-[0_0_0_1px_#18181b]')}>
                  <span className="block font-semibold">{t('settings.teams.editor.custom')}</span>
                  <span className="mt-0.5 block text-body-xs text-neutral-500">{t('settings.teams.editor.descCustom')}</span>
                </div>
              ) : null}
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              className={cn(sx.control, 'ps-9')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('settings.teams.editor.search')}
              aria-label={t('settings.teams.editor.search')}
            />
          </div>

          <p className="text-label uppercase tracking-wide text-neutral-400">{t('settings.teams.editor.byPage')}</p>

          {visible.map((module) => {
            const level = moduleLevel(module.id, granted)
            const counts = moduleActionCounts(module.id, granted)
            const expanded = openModules[module.id] ?? (level === 'custom' || Boolean(query.trim()))
            const Icon = MODULE_ICON[module.id] ?? Package
            const segValue = level === 'custom' ? 'custom' : level
            return (
              <section key={module.id} className={sx.section}>
                <div className="flex items-center gap-3 px-4 py-3">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    onClick={() => setOpenModules({ ...openModules, [module.id]: !expanded })}
                  >
                    <span className="grid size-7 place-items-center rounded-lg bg-neutral-100">
                      <Icon className="size-4" />
                    </span>
                    <span className="font-semibold">
                      <Highlight text={t(permissionModuleLabelKey(module.id))} query={query} />
                    </span>
                    {level === 'custom' ? (
                      <span className="text-body-xs text-neutral-500">
                        {t('settings.teams.editor.actionsCount', { on: counts.on, total: counts.total })}
                      </span>
                    ) : null}
                    <ChevronDown className={cn('ms-auto size-4 text-neutral-400', !expanded && '-rotate-90')} />
                  </button>
                  <SegmentedControl
                    ariaLabel={t(permissionModuleLabelKey(module.id))}
                    value={segValue}
                    onChange={(next) => {
                      if (next === 'custom') {
                        setOpenModules({ ...openModules, [module.id]: true })
                        return
                      }
                      void (async () => {
                        const levelNext = next as 'none' | 'view' | 'full'
                        const danger = moduleAddsDanger(draft.permissions, module.id, levelNext)
                        if (danger.length) {
                          const ok = await confirm({
                            title: t(permissionModuleLabelKey(module.id)),
                            description: t('settings.teams.dangerConfirm'),
                            tone: 'danger',
                            confirmLabel: t('settings.teams.dangerConfirmAction'),
                            cancelLabel: t('common.cancel'),
                          })
                          if (!ok) return
                        }
                        setDraft({
                          ...draft,
                          permissions: applyModuleLevel(draft.permissions, module.id, levelNext),
                        })
                      })()
                    }}
                    items={
                      level === 'custom'
                        ? [
                            { id: 'none', label: t('settings.teams.editor.none') },
                            { id: 'custom', label: t('settings.teams.editor.partial') },
                            { id: 'full', label: t('settings.teams.editor.full') },
                          ]
                        : [
                            { id: 'none', label: t('settings.teams.editor.none') },
                            { id: 'view', label: t('settings.teams.editor.view') },
                            { id: 'full', label: t('settings.teams.editor.full') },
                          ]
                    }
                  />
                </div>
                {expanded
                  ? module.pages.map((page) => (
                      <div key={page.id} className="flex flex-wrap items-start gap-3 border-t border-neutral-100 px-4 py-3 ps-14">
                        <span className="w-36 shrink-0 pt-1 text-body-sm font-medium">
                          <Highlight
                            text={t(permissionPageLabelKey(module.id, page.id.split('.').slice(1).join('.')))}
                            query={query}
                          />
                        </span>
                        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                          {[page.viewKey, ...page.actions].filter(Boolean).map((key) => {
                            const on = granted.has(key)
                            const danger = DANGEROUS.has(key)
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => void toggle(key, !on)}
                                className={cn(
                                  'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-body-xs',
                                  on && !danger && 'border-emerald-200 bg-emerald-50 text-emerald-800',
                                  !on && !danger && 'border-neutral-200 text-neutral-600',
                                  danger && !on && 'border-dashed border-red-300 text-red-700',
                                  danger && on && 'border-red-300 bg-red-50 text-red-800',
                                )}
                              >
                                {danger ? '⚠' : null}
                                {on ? '✓' : null}
                                <Highlight text={t(permissionLabelKey(key))} query={query} />
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ))
                  : null}
              </section>
            )
          })}

          <section className={sx.section}>
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <p className="font-semibold">{t('settings.teams.sectionStages')}</p>
              <Switch
                checked={draft.restrictStages}
                onCheckedChange={(checked) => setDraft({ ...draft, restrictStages: checked })}
                aria-label={t('settings.teams.restrict')}
              />
            </div>
            {draft.restrictStages
              ? stages.map((stage) => (
                  <div key={stage.id} className="flex items-center gap-3 border-t border-neutral-100 px-4 py-2">
                    <span className="min-w-0 flex-1 truncate text-body-sm">{stage.name}</span>
                    <label className="flex items-center gap-1 text-body-xs">
                      {t('settings.teams.col.view')}
                      <Switch
                        size="sm"
                        checked={Boolean(draft.stageAccess[stage.id]?.canView || draft.stageAccess[stage.id]?.canManage)}
                        onCheckedChange={(checked) =>
                          setDraft({
                            ...draft,
                            stageAccess: {
                              ...draft.stageAccess,
                              [stage.id]: { canView: checked, canManage: checked ? Boolean(draft.stageAccess[stage.id]?.canManage) : false },
                            },
                          })
                        }
                      />
                    </label>
                    <label className="flex items-center gap-1 text-body-xs">
                      {t('settings.teams.col.manage')}
                      <Switch
                        size="sm"
                        checked={Boolean(draft.stageAccess[stage.id]?.canManage)}
                        onCheckedChange={(checked) =>
                          setDraft({
                            ...draft,
                            stageAccess: {
                              ...draft.stageAccess,
                              [stage.id]: { canView: checked || Boolean(draft.stageAccess[stage.id]?.canView), canManage: checked },
                            },
                          })
                        }
                      />
                    </label>
                  </div>
                ))
              : (
                <p className="border-t border-neutral-100 px-4 py-3 text-body-sm text-neutral-500">{t('settings.teams.seesAll')}</p>
              )}
          </section>
        </div>

        <aside className="space-y-3 xl:sticky xl:top-4">
          <div className={sx.card}>
            <h3 className="mb-2 text-label">{t('settings.teams.editor.whatTheySee')}</h3>
            <div className="rounded-xl bg-neutral-950 p-2 text-body-xs">
              {sidebarPreview(granted).map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    'flex h-7 items-center rounded-md px-2',
                    item.on ? 'bg-white/10 text-white' : 'text-neutral-600 line-through',
                  )}
                >
                  {t(item.labelKey as MessageKey)}
                </div>
              ))}
            </div>
          </div>
          <div className={sx.card}>
            <h3 className="mb-2 text-label">{t('settings.teams.editor.summary')}</h3>
            <ul className="list-disc space-y-1.5 ps-4 text-body-sm text-neutral-600">
              {summary.slice(0, 5).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          {warnings.length ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-900">
              <p className="font-semibold">{t('settings.teams.editor.check')}</p>
              <ul className="mt-1 space-y-1">
                {warnings.includes('settings') ? <li>{t('settings.teams.editor.warnSettings')}</li> : null}
                {warnings.includes('cancel') ? <li>{t('settings.teams.editor.warnCancel')}</li> : null}
                {warnings.includes('costs') ? <li>{t('settings.teams.editor.warnCosts')}</li> : null}
                {warnings.includes('salaries') ? <li>{t('settings.teams.editor.warnSalaries')}</li> : null}
              </ul>
            </div>
          ) : null}
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-200 bg-white/90 px-7 py-3 backdrop-blur xl:start-[var(--settings-nav,0px)]">
        <div className="flex items-center gap-3">
          <span
            className="text-body-sm text-neutral-500"
            title={[
              ...diff.added.map((key) => `+ ${t(permissionLabelKey(key))}`),
              ...diff.removed.map((key) => `− ${t(permissionLabelKey(key))}`),
            ].join('\n')}
          >
            {diff.added.length === 0 && diff.removed.length === 0
              ? t('settings.teams.editor.diffNone')
              : [
                  diff.added.length === 1
                    ? t('settings.teams.editor.diffAddedOne')
                    : diff.added.length
                      ? t('settings.teams.editor.diffAdded', { count: diff.added.length })
                      : null,
                  diff.removed.length === 1
                    ? t('settings.teams.editor.diffRemovedOne')
                    : diff.removed.length
                      ? t('settings.teams.editor.diffRemoved', { count: diff.removed.length })
                      : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </span>
          <span className="ms-auto flex gap-2">
            <Button variant="secondary" onClick={() => navigate(LIST)}>
              {t('common.cancel')}
            </Button>
            <Button disabled={busy || !draft.name.trim() || !dirty} onClick={() => void save()}>
              {t('common.save')}
            </Button>
          </span>
        </div>
      </div>
    </div>
  )
}
