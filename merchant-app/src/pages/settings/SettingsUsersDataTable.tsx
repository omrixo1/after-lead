// i18n-ignore-file — prop type names only; all UI copy uses t().
import { useMemo, type ComponentType } from 'react'

import { AgentTierBadge } from '@/components/shared/AgentTierBadge'
import { StoreBadge } from '@/components/layout/StoreSwitcher'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { Switch } from '@/components/ui/switch'
import type { AiAccessConfig } from '@/lib/ask-ai-api'
import { frenchDe } from '@/lib/french-elision'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  enableTeamMember,
  fetchMemberAccess,
  setMemberAvailability,
  type SettingsInvitationRow,
  type SettingsUserRow,
} from '@/lib/team-api'
import { writeAccessPreview } from '@/lib/access-preview'
import type { AgentScoreRow } from '@/lib/confirmation-api'
import { cn } from '@/lib/utils'
import { Avatar } from '@/pages/settings/SettingsUsersPage'

export type SettingsUsersTableRow =
  | { kind: 'member'; member: SettingsUserRow }
  | { kind: 'invite'; invitation: SettingsInvitationRow }

type RowMenuItem = {
  label: string
  danger?: boolean
  onClick: () => void
}

function memberLabel(
  member: SettingsUserRow,
  t: (key: MessageKey, values?: Record<string, string | number>) => string,
): string {
  const direct = (member.user.fullName || '').trim() || member.user.phone || member.user.email
  if (direct) return direct
  if (!member.user.hasAppAccess) return t('settings.employee.noAppAccess')
  return '—'
}

export function SettingsUsersDataTable({
  rows,
  pageSize,
  scores,
  storeOptions,
  token,
  isOwner,
  teamsDetailed = [],
  aiConfig,
  menuFor,
  setMenuFor,
  setBackupsFor,
  setDrawer,
  setResetFor,
  setGrantFor,
  setConfirmDeactivate,
  setInviteToRevoke,
  pinTier,
  reload,
  setError,
  RowMenu,
}: {
  rows: SettingsUsersTableRow[]
  pageSize: number
  scores: Map<string, AgentScoreRow>
  storeOptions: Array<{ id: string; name: string; logo?: string | null }>
  token: string | null
  isOwner: boolean
  teamsDetailed?: Array<{ id: string; name: string; permissions: string[] }>
  aiConfig: AiAccessConfig | null
  menuFor: string | null
  setMenuFor: (v: string | null) => void
  setBackupsFor: (id: string) => void
  setDrawer: (v: { mode: 'edit'; member: SettingsUserRow }) => void
  setResetFor: (m: SettingsUserRow) => void
  setGrantFor: (m: SettingsUserRow) => void
  setConfirmDeactivate: (m: SettingsUserRow) => void
  setInviteToRevoke: (v: { id: string; email: string }) => void
  pinTier: (userId: string, tier: 'A' | 'B' | 'C' | null) => void
  reload: () => Promise<void>
  setError: (msg: string | null) => void
  RowMenu: ComponentType<{
    open: boolean
    onToggle: () => void
    items: RowMenuItem[]
  }>
}) {
  const { t } = useI18n()

  const columns = useMemo((): Array<DataTableColumn<SettingsUsersTableRow>> => {
    return [
      {
        id: 'user',
        header: t('settings.users.col.user'),
        primary: true,
        hasSubtitle: true,
        secondary: false,
        cell: (row) =>
          row.kind === 'invite' ? (
            <span className="flex min-w-0 items-start gap-2.5">
              <Avatar name={row.invitation.email} />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="break-words font-medium">{row.invitation.email}</span>
                  <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-body-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                    {t('settings.users.pending')}
                  </span>
                </span>
              </span>
            </span>
          ) : (
            <span className={cn('flex min-w-0 items-start gap-2.5', row.member.disabledAt && 'opacity-50')}>
              <Avatar
                name={memberLabel(row.member, t)}
                email={row.member.user.email ?? undefined}
                isAdmin={row.member.role === 'OWNER' || row.member.role === 'TENANT_ADMIN'}
                presence={row.member.presence}
              />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="break-words font-medium">{memberLabel(row.member, t)}</span>
                  {row.member.disabledAt ? (
                    <span className="shrink-0 rounded-full bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                      {t('settings.employee.deactivatedBadge')}
                    </span>
                  ) : null}
                  {!row.member.user.hasAppAccess ? (
                    <span className="shrink-0 rounded-full bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                      {t('settings.employee.noAppAccess')}
                    </span>
                  ) : null}
                </span>
                {row.member.user.email ? (
                  <span className="mt-0.5 block break-all text-body-sm text-neutral-500">
                    {row.member.user.email}
                  </span>
                ) : null}
              </span>
            </span>
          ),
      },
      {
        id: 'role',
        header: t('settings.users.col.role'),
        cell: (row) => {
          if (row.kind === 'invite') {
            return (
              <span className="text-body-sm text-neutral-600 dark:text-neutral-300">
                {t(`workspace.role.${row.invitation.role}` as MessageKey)}
              </span>
            )
          }
          const role = row.member.role
          const showOverride = role === 'PREPARATEUR' && row.member.teams.length > 0
          return (
            <span className="flex min-w-0 flex-col gap-1">
              <span className="text-body-sm text-neutral-700 dark:text-neutral-200">
                {t(`workspace.role.${role}` as MessageKey)}
              </span>
              {showOverride ? (
                <span className="w-fit max-w-full rounded-full bg-amber-100 px-1.5 py-0.5 text-body-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                  {t('settings.users.roleOverride.preparateur')}
                </span>
              ) : null}
            </span>
          )
        },
      },
      {
        id: 'phone',
        header: t('settings.users.col.phone'),
        cell: (row) =>
          row.kind === 'invite' ? (
            <span className="text-neutral-400">—</span>
          ) : (
            <span className="truncate text-body-sm text-neutral-500">{row.member.user.phone || '—'}</span>
          ),
      },
      {
        id: 'tier',
        header: t('settings.users.col.tier'),
        cell: (row) => {
          if (row.kind === 'invite') return <span className="text-neutral-400">—</span>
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
        },
      },
      {
        id: 'teams',
        header: t('settings.users.col.teams'),
        secondary: true,
        cell: (row) => {
          const teams = row.kind === 'invite' ? row.invitation.teams : row.member.teams
          const union = [
            ...new Set(
              teams.flatMap((team) => teamsDetailed.find((item) => item.id === team.id)?.permissions ?? []),
            ),
          ]
          return (
            <span className="flex max-w-full flex-col gap-1">
              <span className="flex max-w-full flex-wrap gap-1">
                {teams.length ? (
                  teams.map((team) => (
                    <span
                      key={team.id}
                      className="max-w-full truncate rounded-full bg-neutral-100 px-2 py-0.5 text-body-xs dark:bg-neutral-800"
                    >
                      {team.name}
                    </span>
                  ))
                ) : (
                  <span className="text-neutral-400">—</span>
                )}
              </span>
              {union.length ? (
                <span className="text-body-xs text-neutral-500">
                  {t('settings.users.permUnion')}: {union.length}
                </span>
              ) : null}
            </span>
          )
        },
      },
      {
        id: 'stores',
        header: t('team.stores.col'),
        secondary: true,
        cell: (row) => {
          if (row.kind === 'invite') return <span className="text-neutral-400">—</span>
          const m = row.member
          if (m.role === 'OWNER' || m.role === 'TENANT_ADMIN' || !m.restrictStores) {
            return <span className="text-neutral-600 dark:text-neutral-300">{t('team.stores.all')}</span>
          }
          return (
            <span className="flex max-w-full flex-wrap gap-1">
              {m.storeBoutiqueIds.length ? (
                m.storeBoutiqueIds.map((id) => {
                  const store = storeOptions.find((b) => b.id === id)
                  return store ? (
                    <StoreBadge
                      key={id}
                      boutique={store}
                      className="max-w-full truncate rounded-full bg-neutral-100 px-2 py-0.5 text-body-xs dark:bg-neutral-800"
                    />
                  ) : (
                    <span key={id} className="rounded-full bg-neutral-100 px-2 py-0.5 text-body-xs dark:bg-neutral-800">
                      {id.slice(0, 6)}
                    </span>
                  )
                })
              ) : (
                <span className="text-neutral-400">—</span>
              )}
            </span>
          )
        },
      },
      {
        id: 'presence',
        header: t('settings.users.col.presence'),
        secondary: true,
        cell: (row) => {
          if (row.kind === 'invite') return <span className="text-neutral-400">—</span>
          return (
            <span onClick={(e) => e.stopPropagation()}>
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
                aria-label={t('settings.users.presenceOf', {
                  name: memberLabel(row.member, t),
                  ofName: frenchDe(memberLabel(row.member, t)),
                })}
              />
            </span>
          )
        },
      },
      {
        id: 'actions',
        header: t('settings.users.col.actions'),
        align: 'end',
        secondary: false,
        cell: (row) => {
          if (row.kind === 'invite') {
            const key = `inv-${row.invitation.id}`
            return (
              <span onClick={(e) => e.stopPropagation()}>
                <RowMenu
                  open={menuFor === key}
                  onToggle={() => setMenuFor(menuFor === key ? null : key)}
                  items={[
                    {
                      label: t('settings.employee.deleteInvite'),
                      danger: true,
                      onClick: () =>
                        setInviteToRevoke({ id: row.invitation.id, email: row.invitation.email }),
                    },
                  ]}
                />
              </span>
            )
          }
          const m = row.member
          return (
            <span onClick={(e) => e.stopPropagation()}>
              <RowMenu
                open={menuFor === m.id}
                onToggle={() => setMenuFor(menuFor === m.id ? null : m.id)}
                items={[
                  {
                    label: t('settings.users.col.backups'),
                    onClick: () => setBackupsFor(m.id),
                  },
                  ...(isOwner && aiConfig && m.user.hasAppAccess
                    ? [
                        {
                          label: t('settings.users.col.aiAccess'),
                          onClick: () => setDrawer({ mode: 'edit', member: m }),
                        },
                      ]
                    : []),
                  {
                    label: t('settings.users.editRoles'),
                    onClick: () => setDrawer({ mode: 'edit', member: m }),
                  },
                  ...(isOwner && token
                    ? [
                        {
                          label: t('settings.teams.viewAs'),
                          onClick: () => {
                            void fetchMemberAccess(token, m.user.id).then((access) => {
                              writeAccessPreview({
                                userId: m.user.id,
                                name: memberLabel(m, t),
                                access,
                              })
                              window.location.assign('/app')
                            })
                          },
                        },
                      ]
                    : []),
                  {
                    label: t('settings.users.pin.a'),
                    onClick: () => pinTier(m.user.id, 'A'),
                  },
                  {
                    label: t('settings.users.pin.b'),
                    onClick: () => pinTier(m.user.id, 'B'),
                  },
                  {
                    label: t('settings.users.pin.c'),
                    onClick: () => pinTier(m.user.id, 'C'),
                  },
                  ...(scores.get(m.user.id)?.pinnedTier != null
                    ? [
                        {
                          label: t('settings.users.pin.auto'),
                          onClick: () => pinTier(m.user.id, null),
                        },
                      ]
                    : []),
                  m.user.hasAppAccess
                    ? {
                        label: t('settings.users.resetPassword'),
                        onClick: () => setResetFor(m),
                      }
                    : {
                        label: t('settings.employee.grantAccess'),
                        onClick: () => setGrantFor(m),
                      },
                  m.disabledAt
                    ? {
                        label: t('settings.employee.reactivate'),
                        onClick: async () => {
                          if (!token) return
                          try {
                            await enableTeamMember(token, m.id)
                            await reload()
                          } catch (err) {
                            setError(err instanceof Error ? err.message : t('common.error'))
                          }
                        },
                      }
                    : {
                        label: t('settings.employee.deactivate'),
                        danger: true,
                        onClick: () => setConfirmDeactivate(m),
                      },
                ]}
              />
            </span>
          )
        },
      },
    ]
  }, [
    t,
    scores,
    storeOptions,
    token,
    isOwner,
    teamsDetailed,
    aiConfig,
    menuFor,
    setMenuFor,
    setBackupsFor,
    setDrawer,
    setResetFor,
    setGrantFor,
    setConfirmDeactivate,
    setInviteToRevoke,
    pinTier,
    reload,
    setError,
    RowMenu,
  ])

  return (
    <DataTable
      rows={rows}
      columns={columns}
      rowKey={(row) => (row.kind === 'invite' ? `inv-${row.invitation.id}` : row.member.id)}
      pageSize={pageSize}
      emptyHint={t('settings.users.empty')}
      aria-label={t('settings.users.title')}
    />
  )
}