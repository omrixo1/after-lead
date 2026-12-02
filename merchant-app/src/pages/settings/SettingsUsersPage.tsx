import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Crown, MoreHorizontal, Plus, Search } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import {
  getAiAccessConfig,
  getAiTeamUsage,
  updateAiAccessConfig,
  type AiAccessConfig,
  type AiTeamUsage,
} from '@/lib/ask-ai-api'
import {
  resolveEffectiveAccess,
  resolveRoleTeamAccess,
  setUserAccessChoice,
  userAccessChoice,
  type AiAccessChoice,
  type AiAccessFlag,
} from '@/lib/ai-access-resolve'
import { Switch } from '@/components/ui/switch'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  createWorkTeamQuick,
  createEmployee,
  disableTeamMember,
  enableTeamMember,
  fetchSettingsUsers,
  fetchWorkTeamsDetailed,
  revokeTeamInvitation,
  setMemberAvailability,
  setMemberBackups,
  setMemberStores,
  updateEmployeeMember,
  updateTeamRole,
  type SettingsInvitationRow,
  type EmployeeUpdate,
  type SettingsUserRow,
  type WorkTeamDetailed,
} from '@/lib/team-api'
import { fetchAgentScores, pinAgentTier, type AgentScoreRow } from '@/lib/confirmation-api'
import {
  useChannelOptionsQuery,
  useInvalidateConfig,
  useInventorySettingsQuery,
} from '@/lib/config-queries'
import { StoreBadge } from '@/components/layout/StoreSwitcher'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  sx,
} from '@/pages/settings/settings-ui'
import { canManageTeam } from '@/auth/access'
import { AgentTierBadge } from '@/components/shared/AgentTierBadge'
import { UnassignedStaffBanner } from '@/components/wms/UnassignedStaffBanner'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ConfirmDialog, useRetainedValue, FilterSelect, FilterSelectItem } from '@afterlead/ui'
import {
  GrantAccessDialog,
  MustChangeToggle,
  PasswordField,
  ResetPasswordDialog,
} from '@/pages/settings/employee-access'

const PAGE_SIZE = 10

type StatusFilter = 'all' | 'active' | 'invited' | 'deactivated'

type Row =
  | { kind: 'member'; member: SettingsUserRow }
  | { kind: 'invite'; invitation: SettingsInvitationRow }

function memberLabel(member: SettingsUserRow): string {
  return member.user.fullName || member.user.phone || member.user.email || ''
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase()
}

export function Avatar({
  name,
  email,
  isAdmin,
  presence,
  size = 'md',
}: {
  name: string
  email?: string
  isAdmin?: boolean
  presence?: 'ONLINE' | 'PAUSE' | 'OFFLINE'
  size?: 'sm' | 'md'
}) {
  const label = name || email || '?'
  return (
    <span className={cn('relative inline-flex shrink-0', size === 'sm' ? 'size-6' : 'size-8')}>
      <span
        className={cn(
          'flex size-full items-center justify-center rounded-full bg-neutral-200 font-semibold text-neutral-700 dark:bg-neutral-700 dark:text-neutral-100',
          size === 'sm' ? 'text-[9px]' : 'text-[11px]',
        )}
      >
        {initials(label)}
      </span>
      {isAdmin ? (
        <Crown className="absolute -end-1 -top-1 size-3 text-amber-500" fill="currentColor" />
      ) : null}
      {presence ? <PresenceDot presence={presence} /> : null}
    </span>
  )
}

function PresenceDot({ presence }: { presence: 'ONLINE' | 'PAUSE' | 'OFFLINE' }) {
  const { t } = useI18n()
  return (
    <span
      className={cn(
        'absolute -bottom-0.5 -end-0.5 size-2.5 rounded-full border-2 border-white dark:border-neutral-900',
        presence === 'ONLINE' ? 'bg-emerald-500' : presence === 'PAUSE' ? 'bg-amber-500' : 'bg-neutral-300',
      )}
      title={
        presence === 'ONLINE'
          ? t('settings.users.presence.online')
          : presence === 'PAUSE'
            ? t('settings.users.presence.pause')
            : t('settings.users.presence.offline')
      }
    />
  )
}

type EmployeeRole = 'AGENT' | 'PREPARATEUR' | 'COURIER' | 'TENANT_ADMIN'

const EMPLOYEE_ROLE_OPTIONS: Array<{ value: EmployeeRole; label: MessageKey }> = [
  { value: 'AGENT', label: 'settings.employee.role.agent' },
  { value: 'PREPARATEUR', label: 'settings.employee.role.preparateur' },
  { value: 'COURIER', label: 'settings.employee.role.courier' },
  { value: 'TENANT_ADMIN', label: 'settings.employee.role.admin' },
]

type DrawerState =
  | { mode: 'add' }
  | { mode: 'edit'; member: SettingsUserRow }
  | null

function aiFlagLabel(t: (k: MessageKey, v?: Record<string, string | number>) => string, flag: AiAccessFlag) {
  return t(flag === 'allowed' ? 'assistant.access.enabled' : 'assistant.access.hidden')
}

export function SettingsUsersPage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const scope = useQueryScope()
  const invalidateConfig = useInvalidateConfig()
  const { can: canPerm } = useMyAccess(token)
  const manage = canManageTeam(user) || canPerm('users.manage')
  const [members, setMembers] = useState<SettingsUserRow[]>([])
  const [scores, setScores] = useState<Map<string, AgentScoreRow>>(new Map())
  const [invitations, setInvitations] = useState<SettingsInvitationRow[]>([])
  // The e-mail invitation flow is retired (kept server-side behind TEAM_INVITATIONS_ENABLED): hidden unless the server says it is on.
  const [invitationsEnabled, setInvitationsEnabled] = useState(false)
  const [teamsDetailed, setTeamsDetailed] = useState<WorkTeamDetailed[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [drawer, setDrawer] = useState<DrawerState>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [backupsFor, setBackupsFor] = useState<string | null>(null)
  const [resetFor, setResetFor] = useState<SettingsUserRow | null>(null)
  const [grantFor, setGrantFor] = useState<SettingsUserRow | null>(null)
  const [confirmDeactivate, setConfirmDeactivate] = useState<SettingsUserRow | null>(null)
  const [inviteToRevoke, setInviteToRevoke] = useState<{ id: string; email: string } | null>(null)
  const [revokeBusy, setRevokeBusy] = useState(false)
  const confirmDeactivateShown = useRetainedValue(confirmDeactivate)
  const [teamAiUsage, setTeamAiUsage] = useState<AiTeamUsage | null>(null)
  const [aiConfig, setAiConfig] = useState<AiAccessConfig | null>(null)
  const [aiBusyId, setAiBusyId] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const isOwner =
    user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
  const storeOptions = useChannelOptionsQuery(token, scope).data?.boutiques ?? []

  async function reload() {
    if (!token) return
    const [usersRes, teamsRes, scoresRes] = await Promise.all([
      fetchSettingsUsers(token),
      fetchWorkTeamsDetailed(token).catch(() => ({ teams: [] as WorkTeamDetailed[] })),
      fetchAgentScores(token).catch(() => null),
    ])
    setMembers(usersRes.members)
    setInvitations(usersRes.invitations ?? [])
    setInvitationsEnabled(usersRes.invitationsEnabled === true)
    setTeamsDetailed(teamsRes.teams)
    if (scoresRes) {
      setScores(new Map(scoresRes.scores.map((row) => [row.userId, row])))
    }
  }

  async function pinTier(userId: string, tier: 'A' | 'B' | 'C' | null) {
    if (!token) return
    const row = await pinAgentTier(token, userId, tier)
    setScores((prev) => new Map(prev).set(row.userId, row))
  }

  useEffect(() => {
    if (!token) return
    setLoading(true)
    reload()
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => {
    if (!token || !isOwner) return
    getAiTeamUsage(token)
      .then(setTeamAiUsage)
      .catch(() => setTeamAiUsage(null))
    getAiAccessConfig(token)
      .then((res) => setAiConfig(res.config))
      .catch(() => setAiConfig(null))
  }, [token, isOwner])

  async function saveMemberAiAccess(member: SettingsUserRow, choice: AiAccessChoice) {
    if (!token || !aiConfig) return
    setAiBusyId(member.user.id)
    try {
      const next = setUserAccessChoice(aiConfig, member.user.id, choice)
      const res = await updateAiAccessConfig(token, next)
      setAiConfig(res.config)
      if (scope) await invalidateConfig(scope)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setAiBusyId(null)
    }
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, select, [contenteditable]')) return
      if (event.key === '/' || event.key.toLowerCase() === 's') {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const rows = useMemo<Row[]>(() => {
    const needle = query.trim().toLowerCase()
    const match = (name: string, email: string, phone = '') =>
      !needle || name.toLowerCase().includes(needle) || email.toLowerCase().includes(needle) || phone.replace(/\s/g, '').includes(needle.replace(/\s/g, ''))
    const out: Row[] = []
    for (const member of members) {
      const deactivated = Boolean(member.disabledAt)
      if (statusFilter === 'active' && deactivated) continue
      if (statusFilter === 'deactivated' && !deactivated) continue
      if (statusFilter === 'invited') continue
      if (!match(member.user.fullName ?? '', member.user.email ?? '', member.user.phone ?? '')) continue
      out.push({ kind: 'member', member })
    }
    if (invitationsEnabled && (statusFilter === 'all' || statusFilter === 'invited')) {
      for (const invitation of invitations) {
        if (!match('', invitation.email)) continue
        out.push({ kind: 'invite', invitation })
      }
    }
    return out
  }, [members, invitations, invitationsEnabled, query, statusFilter])

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  if (!manage) {
    return (
      <div className={sx.page}>
        <SettingsPageHeader title={t('settings.users.title')} tip={t('settings.users.readonlyDesc')} />
        <SettingsReadonlyBanner />
      </div>
    )
  }
  if (loading) return <SettingsPageSkeleton variant="team" />

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('settings.users.title')}
        tip={t('settings.users.desc')}
        action={
          <Button variant="primary" type="button" onClick={() => setDrawer({ mode: 'add' })}>
            <Plus className="size-4" />
            {t('settings.employee.add')}
          </Button>
        }
      />

      <div className="mb-4 empty:hidden">
        <UnassignedStaffBanner inline />
      </div>

      {isOwner && teamAiUsage ? (
        <section className="mb-4 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
          <h3 className="text-sm font-semibold">{t('assistant.teamUsage')}</h3>
          <p className="mt-0.5 text-[12px] text-neutral-500">{t('assistant.teamUsageHint')}</p>
          <ul className="mt-3 divide-y divide-neutral-100 dark:divide-neutral-800">
            {teamAiUsage.users.map((u) => (
              <li
                key={u.userId}
                className="flex items-center justify-between gap-3 py-2 text-[13px]"
              >
                <span className="min-w-0 truncate">
                  {u.fullName || u.email}
                  <span className="ms-1 text-[11px] text-neutral-500">{u.role}</span>
                </span>
                <span
                  className={cn(
                    'shrink-0 tabular-nums',
                    u.alertLevel === 'exceeded'
                      ? 'text-red-600'
                      : u.alertLevel === 'warn'
                        ? 'text-amber-600'
                        : 'text-neutral-600 dark:text-neutral-300',
                  )}
                >
                  {u.dailyPercent} %
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">{error}</p>
      ) : null}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <FilterSelect
          className={cn(sx.control, 'sm:w-44')}
          value={statusFilter}
          onValueChange={(next) => {
            setStatusFilter(next as StatusFilter)
            setPage(1)
          }}
          aria-label={t('settings.users.filterStatus')}
        >
          <FilterSelectItem value="all">{t('settings.users.status.all')}</FilterSelectItem>
          <FilterSelectItem value="active">{t('settings.users.status.active')}</FilterSelectItem>
          {invitationsEnabled ? (
            <FilterSelectItem value="invited">{t('settings.users.status.invited')}</FilterSelectItem>
          ) : null}
          <FilterSelectItem value="deactivated">{t('settings.users.status.deactivated')}</FilterSelectItem>
        </FilterSelect>
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
          <input
            ref={searchRef}
            className={cn(sx.control, 'ps-9')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setPage(1)
            }}
            placeholder={t('settings.users.searchPlaceholder')}
            aria-label={t('settings.users.searchLabel')}
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-700">
              <th className="px-3 py-2.5 font-medium">{t('settings.users.col.user')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.users.col.email')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.users.col.phone')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.users.col.tier')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.users.col.teams')}</th>
              <th className="px-3 py-2.5 font-medium">{t('team.stores.col')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.users.col.presence')}</th>
              <th className="px-3 py-2.5 font-medium">{t('settings.users.col.backups')}</th>
              {isOwner ? (
                <th className="px-3 py-2.5 font-medium">{t('settings.users.col.aiAccess')}</th>
              ) : null}
              <th className="w-12 px-2 py-2.5 text-right align-middle font-medium">{t('settings.users.col.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) =>
              row.kind === 'invite' ? (
                <tr key={`inv-${row.invitation.id}`} className="border-b border-neutral-100 last:border-b-0 dark:border-neutral-800">
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-2.5">
                      <Avatar name={row.invitation.email} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-medium">{row.invitation.email}</span>
                          <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                            {t('settings.users.pending')}
                          </span>
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className="max-w-48 truncate px-3 py-2.5 text-neutral-500" title={row.invitation.email}>
                    {row.invitation.email}
                  </td>
                  <td className="px-3 py-2.5 text-neutral-400">—</td>
                  <td className="px-3 py-2.5 text-neutral-400">—</td>
                  <td className="px-3 py-2.5">
                    <span className="flex max-w-[220px] flex-wrap gap-1">
                      {row.invitation.teams.length ? (
                        row.invitation.teams.map((team) => (
                          <span key={team.id} className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium dark:bg-neutral-800">
                            {team.name}
                          </span>
                        ))
                      ) : (
                        <span className="text-neutral-400">—</span>
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-neutral-400">—</td>
                  <td className="px-3 py-2.5 text-neutral-400">—</td>
                  <td className="px-3 py-2.5 text-neutral-400">—</td>
                  {isOwner ? <td className="px-3 py-2.5 text-neutral-400">—</td> : null}
                  <td className="w-12 px-2 py-2.5 text-right align-middle">
                    <RowMenu
                      open={menuFor === `inv-${row.invitation.id}`}
                      onToggle={() => setMenuFor(menuFor === `inv-${row.invitation.id}` ? null : `inv-${row.invitation.id}`)}
                      items={[
                        {
                          label: t('settings.employee.deleteInvite'),
                          danger: true,
                          onClick: () => setInviteToRevoke({ id: row.invitation.id, email: row.invitation.email }),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ) : (
                <tr key={row.member.id} className={cn('border-b border-neutral-100 last:border-b-0 dark:border-neutral-800', row.member.disabledAt && 'opacity-50')}>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-2.5">
                      <Avatar
                        name={row.member.user.fullName ?? row.member.user.phone ?? ''}
                        email={row.member.user.email ?? undefined}
                        isAdmin={row.member.role === 'OWNER' || row.member.role === 'TENANT_ADMIN'}
                        presence={row.member.presence}
                      />
                      <span className="truncate font-medium">{memberLabel(row.member)}</span>
                      {row.member.disabledAt ? (
                        <span className="shrink-0 rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                          {t('settings.employee.deactivatedBadge')}
                        </span>
                      ) : null}
                      {!row.member.user.hasAppAccess ? (
                        <span className="shrink-0 rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                          {t('settings.employee.noAppAccess')}
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td className="max-w-48 truncate px-3 py-2.5 text-neutral-500" title={row.member.user.email || undefined}>
                    {row.member.user.email || '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-neutral-500">{row.member.user.phone || '—'}</td>
                  <td className="px-3 py-2.5">
                    {(() => {
                      const score = scores.get(row.member.user.id)
                      if (!score) return <span className="text-neutral-400">—</span>
                      return (
                        <AgentTierBadge
                          tier={score.effectiveTier}
                          score={score.score}
                          confirmRate={score.confirmRate}
                          deliveryRate={score.deliveryRate}
                          handled={score.handled}
                          pinned={score.pinnedTier != null}
                          showScore
                        />
                      )
                    })()}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex max-w-[220px] flex-wrap gap-1">
                      {row.member.teams.length ? (
                        row.member.teams.map((team) => (
                          <span key={team.id} className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium dark:bg-neutral-800">
                            {team.name}
                          </span>
                        ))
                      ) : (
                        <span className="text-neutral-400">—</span>
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    {row.member.role === 'OWNER' || row.member.role === 'TENANT_ADMIN' || !row.member.restrictStores ? (
                      <span className="text-neutral-600 dark:text-neutral-300">{t('team.stores.all')}</span>
                    ) : (
                      <span className="flex max-w-[220px] flex-wrap gap-1">
                        {row.member.storeBoutiqueIds.length ? (
                          row.member.storeBoutiqueIds.map((id) => {
                            const store = storeOptions.find((b) => b.id === id)
                            return store ? (
                              <StoreBadge key={id} boutique={store} className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium dark:bg-neutral-800" />
                            ) : (
                              <span key={id} className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] dark:bg-neutral-800">
                                {id.slice(0, 6)}
                              </span>
                            )
                          })
                        ) : (
                          <span className="text-neutral-400">—</span>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <Switch
                      size="sm"
                      checked={row.member.available}
                      disabled={Boolean(row.member.disabledAt)}
                      disabledReason={t('settings.users.presenceDisabled')}
                      onCheckedChange={async (available) => {
                        if (!token) return
                        await setMemberAvailability(token, row.member.id, available)
                        await reload()
                      }}
                      aria-label={t('settings.users.presenceOf', { name: memberLabel(row.member) })}
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="relative flex items-center">
                      <span className="flex -space-x-1.5">
                        {row.member.backupUserIds.slice(0, 4).map((backupId) => {
                          const backup = members.find((m) => m.user.id === backupId)
                          if (!backup) return null
                          return (
                            <Avatar key={backupId} size="sm" name={memberLabel(backup)} />
                          )
                        })}
                      </span>
                      <Popover
                        open={backupsFor === row.member.id}
                        onOpenChange={(next) => setBackupsFor(next ? row.member.id : null)}
                      >
                        <PopoverTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="ms-1.5 size-6 rounded-full border border-dashed border-neutral-300 text-neutral-500 hover:bg-neutral-50 dark:border-neutral-600 dark:hover:bg-neutral-800"
                            aria-label={t('settings.users.chooseBackups')}
                          >
                            <Plus className="size-3.5" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-64 p-2">
                          <BackupsPopover
                            member={row.member}
                            candidates={members.filter((m) => m.id !== row.member.id && !m.disabledAt)}
                            onClose={() => setBackupsFor(null)}
                            onSave={async (ids) => {
                              if (!token) return
                              await setMemberBackups(token, row.member.id, ids)
                              setBackupsFor(null)
                              await reload()
                            }}
                          />
                        </PopoverContent>
                      </Popover>
                    </span>
                  </td>
                  {isOwner ? (
                    <td className="px-3 py-2.5">
                      {aiConfig && row.member.user.hasAppAccess ? (
                        <select
                          className={cn(sx.control, 'min-w-[11rem] text-[12px]')}
                          disabled={aiBusyId === row.member.user.id || Boolean(row.member.disabledAt)}
                          value={userAccessChoice(aiConfig, row.member.user.id)}
                          aria-label={t('settings.users.col.aiAccess')}
                          onChange={(e) =>
                            void saveMemberAiAccess(row.member, e.target.value as AiAccessChoice)
                          }
                        >
                          <option value="inherit">
                            {t('assistant.access.inheritTo', {
                              result: aiFlagLabel(
                                t,
                                resolveRoleTeamAccess(
                                  aiConfig,
                                  row.member.role,
                                  row.member.teams.map((x) => x.id),
                                ),
                              ),
                            })}
                          </option>
                          <option value="allowed">{t('assistant.access.enabled')}</option>
                          <option value="denied">{t('assistant.access.hidden')}</option>
                        </select>
                      ) : (
                        <span className="text-neutral-400">—</span>
                      )}
                      {aiConfig && row.member.user.hasAppAccess ? (
                        <span className="mt-1 block text-[11px] text-neutral-500">
                          {aiFlagLabel(
                            t,
                            resolveEffectiveAccess(
                              aiConfig,
                              row.member.role,
                              row.member.teams.map((x) => x.id),
                              row.member.user.id,
                            ),
                          )}
                        </span>
                      ) : null}
                    </td>
                  ) : null}
                  <td className="w-12 px-2 py-2.5 text-right align-middle">
                    <RowMenu
                      open={menuFor === row.member.id}
                      onToggle={() => setMenuFor(menuFor === row.member.id ? null : row.member.id)}
                      items={[
                        {
                          label: t('settings.users.editRoles'),
                          onClick: () => setDrawer({ mode: 'edit', member: row.member }),
                        },
                        {
                          label: t('settings.users.pin.a'),
                          onClick: () => pinTier(row.member.user.id, 'A'),
                        },
                        {
                          label: t('settings.users.pin.b'),
                          onClick: () => pinTier(row.member.user.id, 'B'),
                        },
                        {
                          label: t('settings.users.pin.c'),
                          onClick: () => pinTier(row.member.user.id, 'C'),
                        },
                        ...(scores.get(row.member.user.id)?.pinnedTier != null
                          ? [
                              {
                                label: t('settings.users.pin.auto'),
                                onClick: () => pinTier(row.member.user.id, null),
                              },
                            ]
                          : []),
                        row.member.user.hasAppAccess
                          ? {
                              label: t('settings.users.resetPassword'),
                              onClick: () => setResetFor(row.member),
                            }
                          : {
                              label: t('settings.employee.grantAccess'),
                              onClick: () => setGrantFor(row.member),
                            },
                        row.member.disabledAt
                          ? {
                              label: t('settings.employee.reactivate'),
                              onClick: async () => {
                                if (!token) return
                                try {
                                  await enableTeamMember(token, row.member.id)
                                  await reload()
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : t('common.error'))
                                }
                              },
                            }
                          : {
                              label: t('settings.employee.deactivate'),
                              danger: true,
                              onClick: () => setConfirmDeactivate(row.member),
                            },
                      ]}
                    />
                  </td>
                </tr>
              ),
            )}
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={isOwner ? 10 : 9} className="px-3 py-8 text-center text-neutral-500">
                  {t('settings.users.empty')}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center justify-between text-[13px] text-neutral-500">
        <span>{t('settings.users.count', { count: rows.length, page, pageCount })}</span>
        <span className="flex gap-2">
          <Button variant="secondary" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t('common.previous')}
          </Button>
          <Button variant="secondary" type="button" disabled={page>= pageCount} onClick={() => setPage(page + 1)}>
            {t('common.next')}
          </Button>
        </span>
      </div>

      <UserDrawer
        state={drawer}
        teams={teamsDetailed}
        aiConfig={aiConfig}
        onAiConfigChange={setAiConfig}
        onTeamsChanged={async () => {
          await reload()
        }}
        onClose={() => setDrawer(null)}
        onSaved={async () => {
          setDrawer(null)
          await reload()
          if (token && isOwner) {
            getAiAccessConfig(token)
              .then((res) => setAiConfig(res.config))
              .catch(() => undefined)
          }
          if (scope) await invalidateConfig(scope)
        }}
        onResetPassword={(member) => {
          setDrawer(null)
          setResetFor(member)
        }}
        onGrantAccess={(member) => {
          setDrawer(null)
          setGrantFor(member)
        }}
      />

      <ResetPasswordDialog member={resetFor} onClose={() => setResetFor(null)} onDone={() => void reload()} />
      <GrantAccessDialog member={grantFor} onClose={() => setGrantFor(null)} onDone={() => void reload()} />

      <ConfirmDialog
        open={inviteToRevoke != null}
        onOpenChange={(open) => !open && setInviteToRevoke(null)}
        title={t('settings.employee.deleteInviteTitle')}
        description={t('settings.employee.deleteInviteDesc', { email: inviteToRevoke?.email ?? '' })}
        confirmLabel={t('settings.employee.deleteInvite')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={revokeBusy}
        onConfirm={() => {
          if (!token || !inviteToRevoke) return
          setRevokeBusy(true)
          void revokeTeamInvitation(token, inviteToRevoke.id)
            .then(() => reload())
            .finally(() => {
              setRevokeBusy(false)
              setInviteToRevoke(null)
            })
        }}
      />
      <Dialog open={Boolean(confirmDeactivate)} onOpenChange={(open) => !open && setConfirmDeactivate(null)}>
        <DialogContent className="max-w-md bg-surface-2">
          {confirmDeactivateShown ? (
            <div className="min-h-0 overflow-y-auto p-5">
              <DialogTitle className="text-[15px] font-semibold">{t('settings.employee.deactivateTitle')}</DialogTitle>
              <DialogDescription className="mt-1 text-[13px] leading-5 text-neutral-500">
                {t('settings.employee.deactivateBody', { name: memberLabel(confirmDeactivateShown) })}
              </DialogDescription>
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="secondary" type="button" onClick={() => setConfirmDeactivate(null)}>
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="destructive"
                  onClick={async () => {
                    if (!token) return
                    try {
                      await disableTeamMember(token, confirmDeactivateShown.id)
                      setConfirmDeactivate(null)
                      await reload()
                    } catch (err) {
                      setError(err instanceof Error ? err.message : t('common.error'))
                      setConfirmDeactivate(null)
                    }
                  }}
                >
                  {t('settings.employee.deactivate')}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

    </div>
  )
}

function RowMenu({
  open,
  onToggle,
  items,
}: {
  open: boolean
  onToggle: () => void
  items: Array<{ label: string; danger?: boolean; onClick: () => void | Promise<void> }>
}) {
  const { t } = useI18n()
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        if (next !== open) onToggle()
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-neutral-500 hover:text-neutral-800"
          aria-label={t('settings.users.actions')}
          aria-expanded={open}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {items.map((item) => (
          <DropdownMenuItem
            key={item.label}
            variant={item.danger ? 'destructive' : 'default'}
            onSelect={() => {
              void item.onClick()
            }}
          >
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function BackupsPopover({
  member,
  candidates,
  onClose,
  onSave,
}: {
  member: SettingsUserRow
  candidates: SettingsUserRow[]
  onClose: () => void
  onSave: (ids: string[]) => Promise<void>
}) {
  const { t } = useI18n()
  const [selected, setSelected] = useState<string[]>(member.backupUserIds)
  return (
    <span className="block">
        <span className="block px-1 pb-1 text-[12px] font-medium text-neutral-500">
          {t('settings.users.backupsOf', { name: memberLabel(member) })}
        </span>
        <span className="block max-h-48 overflow-y-auto">
          {candidates.map((candidate) => {
            const checked = selected.includes(candidate.user.id)
            return (
              <label key={candidate.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-800">
                <input
                  type="checkbox"
                  className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                  checked={checked}
                  onChange={(event) =>
                    setSelected(
                      event.target.checked
                        ? [...selected, candidate.user.id]
                        : selected.filter((id) => id !== candidate.user.id),
                    )
                  }
                />
                <Avatar size="sm" name={memberLabel(candidate)} />
                <span className="min-w-0 flex-1 truncate text-[13px]">{memberLabel(candidate)}</span>
              </label>
            )
          })}
          {candidates.length === 0 ? (
            <span className="block px-1.5 py-2 text-[12px] text-neutral-400">{t('settings.users.noOtherUser')}</span>
          ) : null}
        </span>
        <span className="mt-1 flex justify-end gap-2 border-t border-neutral-100 pt-2 dark:border-neutral-800">
          <Button variant="secondary" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="button" onClick={() => void onSave(selected)}>
            {t('common.save')}
          </Button>
        </span>
    </span>
  )
}

function UserDrawer({
  state,
  teams,
  aiConfig,
  onAiConfigChange,
  onTeamsChanged,
  onClose,
  onSaved,
  onResetPassword,
  onGrantAccess,
}: {
  state: DrawerState
  teams: WorkTeamDetailed[]
  aiConfig: AiAccessConfig | null
  onAiConfigChange: (c: AiAccessConfig) => void
  onTeamsChanged: () => Promise<void>
  onClose: () => void
  onSaved: () => Promise<void>
  onResetPassword: (member: SettingsUserRow) => void
  onGrantAccess: (member: SettingsUserRow) => void
}) {
  const { token } = useAuth()
  const { t } = useI18n()
  const scope = useQueryScope()
  const queryClient = useQueryClient()
  const wmsEnabled = useInventorySettingsQuery(token, scope).data?.wmsEnabled === true
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mustChange, setMustChange] = useState(true)
  const [newRole, setNewRole] = useState<EmployeeRole>('AGENT')
  const [isAdmin, setIsAdmin] = useState(false)
  const [teamIds, setTeamIds] = useState<string[]>([])
  const [newTeamName, setNewTeamName] = useState('')
  const [showNewTeam, setShowNewTeam] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([])
  const [staffWhIds, setStaffWhIds] = useState<string[]>([])
  const [staffLoadedFor, setStaffLoadedFor] = useState<string | null>(null)
  const storeOptions = useChannelOptionsQuery(token, scope).data?.boutiques ?? []
  const [restrictStores, setRestrictStores] = useState(false)
  const [allowedStoreIds, setAllowedStoreIds] = useState<string[]>([])
  const [aiChoice, setAiChoice] = useState<AiAccessChoice>('inherit')

  const member = state?.mode === 'edit' ? state.member : null

  useEffect(() => {
    if (!state) return
    setFormError(null)
    setShowNewTeam(false)
    setNewTeamName('')
    if (state.mode === 'add') {
      setFullName('')
      setPhone('')
      setEmail('')
      setPassword('')
      setMustChange(true)
      setNewRole('AGENT')
      setIsAdmin(false)
      setTeamIds([])
      setStaffWhIds([])
      setRestrictStores(false)
      setAllowedStoreIds([])
      setAiChoice('inherit')
    } else {
      setFullName(state.member.user.fullName ?? '')
      setPhone(state.member.user.phone ?? '')
      setEmail(state.member.user.email ?? '')
      setIsAdmin(state.member.role === 'OWNER' || state.member.role === 'TENANT_ADMIN')
      setTeamIds(state.member.teams.map((team) => team.id))
      setRestrictStores(state.member.restrictStores === true)
      setAllowedStoreIds(state.member.storeBoutiqueIds ?? [])
      setStaffWhIds([])
      setStaffLoadedFor(null)
      setAiChoice(aiConfig ? userAccessChoice(aiConfig, state.member.user.id) : 'inherit')
      if (token) {
        void import('@/lib/inventory-api').then(({ fetchWarehouses, fetchWmsStaff }) =>
          Promise.all([
            fetchWarehouses(token),
            fetchWmsStaff(token, state.member.user.id),
          ]).then(([whs, staff]) => {
            setWarehouses(
              whs
                .filter((w) => !w.archivedAt && w.kind !== 'EXTERNAL_FULFILLMENT')
                .map((w) => ({ id: w.id, name: w.name })),
            )
            setStaffWhIds(staff.items.map((i) => i.warehouseId))
            setStaffLoadedFor(state.member.user.id)
          }),
        )
      }
    }
  }, [state, token])

  useEffect(() => {
    if (!state || state.mode !== 'edit' || !aiConfig) return
    setAiChoice(userAccessChoice(aiConfig, state.member.user.id))
  }, [aiConfig, state])

  const stageHelp = useMemo(() => {
    if (!member) return null
    const chosen = teams.filter((team) => teamIds.includes(team.id))
    if (chosen.some((team) => !team.restrictStages)) {
      return t('settings.users.stageHelpUnlimited')
    }
    const viewable = new Set<string>()
    for (const team of chosen) {
      for (const row of team.stageAccess) if (row.canView || row.canManage) viewable.add(row.stageId)
    }
    return t('settings.users.stageHelpRestricted', { count: viewable.size })
  }, [member, teams, teamIds, t])

  async function save() {
    if (!token || !state) return
    setBusy(true)
    setFormError(null)
    try {
      if (state.mode === 'add') {
        if (teamIds.length === 0) {
          setFormError(t('settings.employee.teamsRequired'))
          setBusy(false)
          return
        }
        if (storeOptions.length > 1 && restrictStores && allowedStoreIds.length === 0) {
          setFormError(t('team.stores.pickOne'))
          setBusy(false)
          return
        }
        const created = await createEmployee(token, {
          fullName: fullName.trim(),
          phone: phone.trim(),
          ...(email.trim() ? { email: email.trim() } : {}),
          password,
          teamIds,
          role: newRole,
          mustChangePassword: mustChange,
        })
        if (storeOptions.length > 1 && newRole !== 'TENANT_ADMIN') {
          await setMemberStores(token, created.membershipId, {
            restrictStores,
            boutiqueIds: restrictStores ? allowedStoreIds : [],
          })
        }
        if (aiChoice !== 'inherit' && aiConfig) {
          const next = setUserAccessChoice(aiConfig, created.userId, aiChoice)
          const res = await updateAiAccessConfig(token, next)
          onAiConfigChange(res.config)
        }
      } else {
        const target = state.member
        if (!fullName.trim()) {
          setFormError(t('settings.employee.nameRequired'))
          setBusy(false)
          return
        }
        // Identity + teams in one call; only the fields that changed (a shared account's login is not editable).
        const patch: EmployeeUpdate = {}
        if (fullName.trim() !== (target.user.fullName ?? '')) patch.fullName = fullName.trim()
        if (phone.trim() !== (target.user.phone ?? '')) patch.phone = phone.trim()
        if (email.trim() !== (target.user.email ?? '')) patch.email = email.trim()
        const currentTeamIds = target.teams.map((team) => team.id)
        if (teamIds.length !== currentTeamIds.length || teamIds.some((id) => !currentTeamIds.includes(id))) {
          patch.teamIds = teamIds
        }
        if (Object.keys(patch).length) await updateEmployeeMember(token, target.id, patch)
        const wasAdmin = target.role === 'OWNER' || target.role === 'TENANT_ADMIN'
        const role: MembershipRole = isAdmin
          ? target.role === 'OWNER'
            ? 'OWNER'
            : 'TENANT_ADMIN'
          : wasAdmin
            ? 'AGENT'
            : target.role
        if (role !== target.role) await updateTeamRole(token, target.id, role)
        if (!isAdmin && storeOptions.length > 1) {
          const sameIds =
            allowedStoreIds.length === (target.storeBoutiqueIds ?? []).length &&
            allowedStoreIds.every((id) => (target.storeBoutiqueIds ?? []).includes(id))
          if (restrictStores !== (target.restrictStores === true) || (restrictStores && !sameIds)) {
            if (restrictStores && allowedStoreIds.length === 0) {
              setFormError(t('team.stores.pickOne'))
              setBusy(false)
              return
            }
            await setMemberStores(token, target.id, { restrictStores, boutiqueIds: allowedStoreIds })
          }
        }
        if (staffLoadedFor === target.user.id) {
          const { setWmsStaff } = await import('@/lib/inventory-api')
          await setWmsStaff(token, target.user.id, staffWhIds)
          if (scope) void queryClient.invalidateQueries({ queryKey: queryKeys.wms.all(scope) })
        }
        if (aiConfig && target.user.hasAppAccess) {
          const current = userAccessChoice(aiConfig, target.user.id)
          if (current !== aiChoice) {
            const next = setUserAccessChoice(aiConfig, target.user.id, aiChoice)
            const res = await updateAiAccessConfig(token, next)
            onAiConfigChange(res.config)
          }
        }
      }
      await onSaved()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={Boolean(state)} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 max-sm:w-full! sm:max-w-[480px]">
        {state ? (
          <>
            <SheetHeader className="shrink-0 border-b border-neutral-200 px-5 py-4 pe-12 dark:border-neutral-700">
              <SheetTitle className="text-[16px] font-semibold">
                {state.mode === 'add' ? t('settings.employee.add') : t('settings.users.drawerEditTitle')}
              </SheetTitle>
              <SheetDescription className="text-[13px] text-neutral-500">
                {state.mode === 'add' ? t('settings.employee.drawerDesc') : t('settings.users.drawerEditDesc')}
              </SheetDescription>
            </SheetHeader>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
              {member ? (
                <div className="flex items-center gap-3 rounded-xl border border-neutral-200 px-3.5 py-3 dark:border-neutral-700">
                  <Avatar
                    name={memberLabel(member)}
                    isAdmin={member.role === 'OWNER' || member.role === 'TENANT_ADMIN'}
                    presence={member.presence}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-medium">{memberLabel(member)}</span>
                    <span className="block truncate text-[12px] text-neutral-500">
                      {member.user.hasAppAccess
                        ? [member.user.phone, member.user.email].filter(Boolean).join(' · ') || '—'
                        : t('settings.employee.noAppAccess')}
                    </span>
                  </span>
                </div>
              ) : null}
              {
                <div className="space-y-4">
                  <label className="block">
                    <span className={sx.label}>
                      {t('settings.employee.name')} <span className="text-red-600">*</span>
                    </span>
                    <input
                      className={cn(sx.control, 'mt-1.5')}
                      value={fullName}
                      autoFocus
                      autoComplete="off"
                      maxLength={120}
                      onChange={(event) => setFullName(event.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className={sx.label}>
                      {t('settings.employee.phone')}{!member || !email.trim() ? <span className="text-red-600"> *</span> : null}
                    </span>
                    <input
                      className={cn(sx.control, 'mt-1.5')}
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      value={phone}
                      placeholder={t('settings.employee.phonePlaceholder')}
                      onChange={(event) => setPhone(event.target.value)}
                    />
                    <span className="mt-1 block text-[12px] text-neutral-500">{t('settings.employee.phoneHelp')}</span>
                  </label>
                  <label className="block">
                    <span className={sx.label}>{t('settings.employee.email')}</span>
                    <input
                      type="email"
                      className={cn(sx.control, 'mt-1.5')}
                      value={email}
                      autoComplete="off"
                      placeholder={t('settings.users.emailPlaceholder')}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  </label>
                  {member ? null : (
                  <>
                  <div>
                    <span className={sx.label}>
                      {t('settings.employee.password')} <span className="text-red-600">*</span>
                    </span>
                    <PasswordField value={password} onChange={setPassword} />
                  </div>
                  <MustChangeToggle checked={mustChange} onChange={setMustChange} />
                  <label className="block">
                    <span className={sx.label}>{t('settings.employee.role')}</span>
                    <select
                      className={cn(sx.control, 'mt-1.5')}
                      value={newRole}
                      onChange={(event) => setNewRole(event.target.value as EmployeeRole)}
                    >
                      {EMPLOYEE_ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {t(opt.label)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {aiConfig ? (
                    <label className="block">
                      <span className={sx.label}>{t('settings.employee.aiAccess')}</span>
                      <select
                        className={cn(sx.control, 'mt-1.5')}
                        value={aiChoice}
                        onChange={(event) => setAiChoice(event.target.value as AiAccessChoice)}
                      >
                        <option value="inherit">
                          {t('assistant.access.inheritTo', {
                            result: aiFlagLabel(
                              t,
                              resolveRoleTeamAccess(aiConfig, newRole, teamIds),
                            ),
                          })}
                        </option>
                        <option value="allowed">{t('assistant.access.enabled')}</option>
                        <option value="denied">{t('assistant.access.hidden')}</option>
                      </select>
                    </label>
                  ) : null}
                  </>
                  )}
                </div>
              }

              {member ? (
                <div className="flex items-center justify-between gap-4 rounded-xl border border-neutral-200 px-3.5 py-3 dark:border-neutral-700">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">{t('settings.users.admin')}</p>
                    <p className="mt-0.5 text-[12px] leading-5 text-neutral-500">{t('settings.users.adminHelp')}</p>
                  </div>
                  <Switch checked={isAdmin} onCheckedChange={setIsAdmin} aria-label={t('settings.users.admin')} />
                </div>
              ) : null}

              {member && member.user.hasAppAccess && aiConfig ? (
                <label className="block">
                  <span className={sx.label}>{t('settings.employee.aiAccess')}</span>
                  <select
                    className={cn(sx.control, 'mt-1.5')}
                    value={aiChoice}
                    onChange={(event) => setAiChoice(event.target.value as AiAccessChoice)}
                  >
                    <option value="inherit">
                      {t('assistant.access.inheritTo', {
                        result: aiFlagLabel(
                          t,
                          resolveRoleTeamAccess(
                            aiConfig,
                            isAdmin ? 'TENANT_ADMIN' : member.role,
                            teamIds,
                          ),
                        ),
                      })}
                    </option>
                    <option value="allowed">{t('assistant.access.enabled')}</option>
                    <option value="denied">{t('assistant.access.hidden')}</option>
                  </select>
                </label>
              ) : null}

              {member ? (
                <div>
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => (member.user.hasAppAccess ? onResetPassword(member) : onGrantAccess(member))}
                  >
                    {member.user.hasAppAccess ? t('settings.users.resetPassword') : t('settings.employee.grantAccess')}
                  </Button>
                </div>
              ) : null}

              <div>
                <div className="flex items-center justify-between">
                  <span className={sx.label}>
                    {t('settings.users.teams')} <span className="font-normal text-neutral-400">{teamIds.length}/{teams.length}</span>
                  </span>
                  <Button variant="link" size="sm" onClick={() => setShowNewTeam(!showNewTeam)}>
                    <Plus className="size-3.5" />
                    {t('settings.users.createTeam')}
                  </Button>
                </div>
                {showNewTeam ? (
                  <div className="mt-2 flex gap-2">
                    <input
                      className={cn(sx.control, 'flex-1')}
                      value={newTeamName}
                      placeholder={t('settings.users.teamNamePlaceholder')}
                      onChange={(event) => setNewTeamName(event.target.value)}
                    />
                    <Button variant="primary" type="button"
                      disabled={!newTeamName.trim() || busy}
                      onClick={async () => {
                        if (!token || !newTeamName.trim()) return
                        const created = await createWorkTeamQuick(token, newTeamName.trim())
                        setNewTeamName('')
                        setShowNewTeam(false)
                        setTeamIds((prev) => [...prev, created.id])
                        await onTeamsChanged()
                      }}
                    >
                      {t('settings.users.create')}
                    </Button>
                  </div>
                ) : null}
                <div className="mt-2 space-y-1.5">
                  {teams.map((team) => {
                    const checked = teamIds.includes(team.id)
                    return (
                      <label
                        key={team.id}
                        className={cn(
                          'flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5',
                          checked ? 'border-primary/40 bg-primary/5' : 'border-neutral-200 dark:border-neutral-700',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                          checked={checked}
                          onChange={(event) =>
                            setTeamIds(
                              event.target.checked
                                ? [...teamIds, team.id]
                                : teamIds.filter((id) => id !== team.id),
                            )
                          }
                        />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{team.name}</span>
                        <span className="text-[12px] text-neutral-400">
                          {t('settings.users.memberCount', { count: team.members.length })}
                        </span>
                      </label>
                    )
                  })}
                  {teams.length === 0 ? (
                    <p className="rounded-lg bg-neutral-50 px-3 py-2 text-[12px] text-neutral-500 dark:bg-neutral-900">
                      {t('settings.users.noTeamYet')}
                    </p>
                  ) : null}
                </div>
                {stageHelp ? <p className="mt-2 text-[12px] leading-5 text-neutral-500">{stageHelp}</p> : null}
              </div>

              {member && wmsEnabled && isAdmin ? (
                <div>
                  <span className={sx.label}>{t('wms.staff.warehouses')}</span>
                  <p className="mt-1 text-[12px] text-neutral-500">{t('wms.staff.adminAll')}</p>
                </div>
              ) : null}

              {member && wmsEnabled && !isAdmin ? (
                <div>
                  <span className={sx.label}>
                    {t('wms.staff.warehouses')}{' '}
                    <span className="font-normal text-neutral-400">
                      {staffWhIds.length}/{warehouses.length}
                    </span>
                  </span>
                  <p className="mt-1 text-[12px] text-neutral-500">{t('wms.staff.hint')}</p>
                  {staffLoadedFor === member.user.id && staffWhIds.length === 0 && warehouses.length > 1 ? (
                    <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-[12px] text-amber-900 dark:text-amber-100">
                      {t('wms.staff.noneWarning')}
                    </p>
                  ) : null}
                  <div className="mt-2 space-y-1.5">
                    {warehouses.map((wh) => {
                      const checked = staffWhIds.includes(wh.id)
                      return (
                        <label
                          key={wh.id}
                          className={cn(
                            'flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5',
                            checked
                              ? 'border-primary/40 bg-primary/5'
                              : 'border-neutral-200 dark:border-neutral-700',
                          )}
                        >
                          <input
                            type="checkbox"
                            className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                            checked={checked}
                            onChange={(event) =>
                              setStaffWhIds(
                                event.target.checked
                                  ? [...staffWhIds, wh.id]
                                  : staffWhIds.filter((id) => id !== wh.id),
                              )
                            }
                          />
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                            {wh.name}
                          </span>
                        </label>
                      )
                    })}
                    {warehouses.length === 0 ? (
                      <p className="text-[12px] text-neutral-500">—</p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {storeOptions.length > 1 &&
              (member ? !isAdmin : newRole !== 'TENANT_ADMIN') ? (
                <div>
                  <span className={sx.label}>{t('team.stores.title')}</span>
                  <p className="mt-1 text-[12px] text-neutral-500">{t('team.stores.help')}</p>
                  <div className="mt-2 flex gap-2" role="radiogroup" aria-label={t('team.stores.title')}>
                    {[
                      { value: false, label: t('team.stores.all') },
                      { value: true, label: t('team.stores.selection') },
                    ].map((opt) => (
                      <label
                        key={String(opt.value)}
                        className={cn(
                          'flex flex-1 cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-[13px] font-medium',
                          restrictStores === opt.value
                            ? 'border-primary/40 bg-primary/5'
                            : 'border-neutral-200 dark:border-neutral-700',
                        )}
                      >
                        <input
                          type="radio"
                          className="sr-only"
                          name="store-access"
                          checked={restrictStores === opt.value}
                          onChange={() => setRestrictStores(opt.value)}
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                  {restrictStores ? (
                    <div className="mt-2 space-y-1.5">
                      {storeOptions.map((store) => {
                        const checked = allowedStoreIds.includes(store.id)
                        return (
                          <label
                            key={store.id}
                            className={cn(
                              'flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5',
                              checked
                                ? 'border-primary/40 bg-primary/5'
                                : 'border-neutral-200 dark:border-neutral-700',
                            )}
                          >
                            <input
                              type="checkbox"
                              className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                              checked={checked}
                              onChange={(event) =>
                                setAllowedStoreIds(
                                  event.target.checked
                                    ? [...allowedStoreIds, store.id]
                                    : allowedStoreIds.filter((id) => id !== store.id),
                                )
                              }
                            />
                            <StoreBadge boutique={store} className="text-[13px] font-medium" />
                          </label>
                        )
                      })}
                    </div>
                  ) : null}
                </div>
              ) : member && storeOptions.length > 1 && isAdmin ? (
                <div>
                  <span className={sx.label}>{t('team.stores.title')}</span>
                  <p className="mt-1 text-[12px] text-neutral-500">{t('team.stores.adminNote')}</p>
                </div>
              ) : null}

              {formError ? (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">{formError}</p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-neutral-200 px-5 py-4 dark:border-neutral-700">
              <Button variant="secondary" type="button" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <Button variant="primary" type="button"
                disabled={
                  busy ||
                  (state.mode === 'add' &&
                    (!fullName.trim() || !phone.trim() || password.length < 8 || teamIds.length === 0))
                }
                onClick={() => void save()}
                loading={busy}
              >
                {t('common.save')}
              </Button>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
