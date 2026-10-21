import { useEffect, useMemo, useRef, useState } from 'react'
import { Crown, Loader2, MoreHorizontal, Plus, Search } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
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
  deleteTeamMember,
  fetchSettingsUsers,
  fetchWorkTeamsDetailed,
  inviteTeamMember,
  resetMemberPassword,
  resendInvitation,
  revokeTeamInvitation,
  saveWorkTeam,
  setMemberAvailability,
  setMemberBackups,
  updateTeamRole,
  type SettingsInvitationRow,
  type SettingsUserRow,
  type WorkTeamDetailed,
} from '@/lib/team-api'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import {
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  sx,
} from '@/pages/settings/settings-ui'
import { canManageTeam } from '@/auth/access'

const PAGE_SIZE = 10

type StatusFilter = 'all' | 'active' | 'invited' | 'deleted'

type Row =
  | { kind: 'member'; member: SettingsUserRow }
  | { kind: 'invite'; invitation: SettingsInvitationRow }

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
      {presence ? (
        <span
          className={cn(
            'absolute -bottom-0.5 -end-0.5 size-2.5 rounded-full border-2 border-white dark:border-neutral-900',
            presence === 'ONLINE' ? 'bg-emerald-500' : presence === 'PAUSE' ? 'bg-amber-500' : 'bg-neutral-300',
          )}
          title={presence === 'ONLINE' ? 'En ligne' : presence === 'PAUSE' ? 'En pause' : 'Hors ligne'}
        />
      ) : null}
    </span>
  )
}

type DrawerState =
  | { mode: 'invite' }
  | { mode: 'edit'; member: SettingsUserRow }
  | null

export function SettingsUsersPage() {
  const { token, user } = useAuth()
  const { can: canPerm } = useMyAccess(token)
  const manage = canManageTeam(user) || canPerm('users.manage')
  const [members, setMembers] = useState<SettingsUserRow[]>([])
  const [invitations, setInvitations] = useState<SettingsInvitationRow[]>([])
  const [teamsDetailed, setTeamsDetailed] = useState<WorkTeamDetailed[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [drawer, setDrawer] = useState<DrawerState>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [backupsFor, setBackupsFor] = useState<string | null>(null)
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<SettingsUserRow | null>(null)
  const [copied, setCopied] = useState(false)
  const [tempPassword, setTempPassword] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  async function reload() {
    if (!token) return
    const [usersRes, teamsRes] = await Promise.all([
      fetchSettingsUsers(token),
      fetchWorkTeamsDetailed(token).catch(() => ({ teams: [] as WorkTeamDetailed[] })),
    ])
    setMembers(usersRes.members)
    setInvitations(usersRes.invitations)
    setTeamsDetailed(teamsRes.teams)
  }

  useEffect(() => {
    if (!token) return
    setLoading(true)
    reload()
      .catch((err) => setError(err instanceof Error ? err.message : 'Erreur'))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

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
    const match = (name: string, email: string) =>
      !needle || name.toLowerCase().includes(needle) || email.toLowerCase().includes(needle)
    const out: Row[] = []
    for (const member of members) {
      const deleted = Boolean(member.disabledAt)
      if (statusFilter === 'active' && deleted) continue
      if (statusFilter === 'deleted' && !deleted) continue
      if (statusFilter === 'invited') continue
      if (!match(member.user.fullName ?? '', member.user.email)) continue
      out.push({ kind: 'member', member })
    }
    if (statusFilter === 'all' || statusFilter === 'invited') {
      for (const invitation of invitations) {
        if (!match('', invitation.email)) continue
        out.push({ kind: 'invite', invitation })
      }
    }
    return out
  }, [members, invitations, query, statusFilter])

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  if (!manage) {
    return (
      <div className={sx.page}>
        <SettingsPageHeader title="Gestion des utilisateurs" description="Utilisateurs, invitations et présence." />
        <SettingsReadonlyBanner />
      </div>
    )
  }
  if (loading) return <SettingsPageSkeleton variant="team" />

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title="Gestion des utilisateurs"
        description="Invitez des membres, gérez leurs équipes, leur présence et leurs remplaçants."
        action={
          <button type="button" className={sx.btnPrimary} onClick={() => setDrawer({ mode: 'invite' })}>
            <Plus className="size-4" />
            Inviter un utilisateur
          </button>
        }
      />
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">{error}</p>
      ) : null}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <select
          className={cn(sx.control, 'sm:w-44')}
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value as StatusFilter)
            setPage(1)
          }}
          aria-label="Filtrer par statut"
        >
          <option value="all">Tous</option>
          <option value="active">Actifs</option>
          <option value="invited">Invités</option>
          <option value="deleted">Supprimés</option>
        </select>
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
            placeholder="Rechercher un nom ou un email… ( / )"
            aria-label="Rechercher un utilisateur"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
        <table className="w-full min-w-[860px] text-[13px]">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-700">
              <th className="px-3 py-2.5 font-medium">Utilisateur</th>
              <th className="px-3 py-2.5 font-medium">Email</th>
              <th className="px-3 py-2.5 font-medium">Téléphone</th>
              <th className="px-3 py-2.5 font-medium">Équipes</th>
              <th className="px-3 py-2.5 font-medium">Présence</th>
              <th className="px-3 py-2.5 font-medium">Remplaçants</th>
              <th className="w-12 px-2 py-2.5 text-right align-middle font-medium">Actions</th>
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
                            En attente
                          </span>
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-neutral-500">{row.invitation.email}</td>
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
                  <td className="w-12 px-2 py-2.5 text-right align-middle">
                    <RowMenu
                      open={menuFor === `inv-${row.invitation.id}`}
                      onToggle={() => setMenuFor(menuFor === `inv-${row.invitation.id}` ? null : `inv-${row.invitation.id}`)}
                      items={[
                        {
                          label: 'Renvoyer l’invitation',
                          onClick: async () => {
                            if (!token) return
                            await resendInvitation(token, row.invitation.id)
                            await reload()
                          },
                        },
                        {
                          label: 'Copier le lien d’invitation',
                          onClick: async () => {
                            if (!token) return
                            const res = await resendInvitation(token, row.invitation.id)
                            setCopied(false)
                            setInviteLink(res.inviteLink)
                            await reload()
                          },
                        },
                        {
                          label: 'Annuler l’invitation',
                          danger: true,
                          onClick: async () => {
                            if (!token) return
                            await revokeTeamInvitation(token, row.invitation.id)
                            await reload()
                          },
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
                        name={row.member.user.fullName ?? row.member.user.email}
                        email={row.member.user.email}
                        isAdmin={row.member.role === 'OWNER' || row.member.role === 'TENANT_ADMIN'}
                        presence={row.member.presence}
                      />
                      <span className="truncate font-medium">{row.member.user.fullName || row.member.user.email}</span>
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-neutral-500">{row.member.user.email}</td>
                  <td className="px-3 py-2.5 text-neutral-500">{row.member.user.phone || '—'}</td>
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
                    <Switch
                      size="sm"
                      checked={row.member.available}
                      disabled={Boolean(row.member.disabledAt)}
                      disabledReason="Compte désactivé : réactivez le compte pour changer la présence"
                      onCheckedChange={async (available) => {
                        if (!token) return
                        await setMemberAvailability(token, row.member.id, available)
                        await reload()
                      }}
                      aria-label={`Présence de ${row.member.user.fullName ?? row.member.user.email}`}
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="relative flex items-center">
                      <span className="flex -space-x-1.5">
                        {row.member.backupUserIds.slice(0, 4).map((backupId) => {
                          const backup = members.find((m) => m.user.id === backupId)
                          if (!backup) return null
                          return (
                            <Avatar key={backupId} size="sm" name={backup.user.fullName ?? backup.user.email} email={backup.user.email} />
                          )
                        })}
                      </span>
                      <Popover
                        open={backupsFor === row.member.id}
                        onOpenChange={(next) => setBackupsFor(next ? row.member.id : null)}
                      >
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            className="ms-1.5 flex size-6 items-center justify-center rounded-full border border-dashed border-neutral-300 text-neutral-500 hover:bg-neutral-50 dark:border-neutral-600 dark:hover:bg-neutral-800"
                            aria-label="Choisir les remplaçants"
                          >
                            <Plus className="size-3.5" />
                          </button>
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
                  <td className="w-12 px-2 py-2.5 text-right align-middle">
                    <RowMenu
                      open={menuFor === row.member.id}
                      onToggle={() => setMenuFor(menuFor === row.member.id ? null : row.member.id)}
                      items={[
                        {
                          label: 'Modifier les rôles',
                          onClick: () => setDrawer({ mode: 'edit', member: row.member }),
                        },
                        {
                          label: 'Réinitialiser le mot de passe',
                          onClick: async () => {
                            if (!token) return
                            const res = await resetMemberPassword(token, row.member.id)
                            setTempPassword(res.temporaryPassword)
                          },
                        },
                        {
                          label: 'Supprimer l’utilisateur',
                          danger: true,
                          onClick: () => setConfirmDelete(row.member),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ),
            )}
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-neutral-500">
                  Aucun utilisateur ne correspond.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center justify-between text-[13px] text-neutral-500">
        <span>
          {rows.length} utilisateur{rows.length > 1 ? 's' : ''} · Page {page}/{pageCount}
        </span>
        <span className="flex gap-2">
          <button type="button" className={sx.btnSecondary} disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Précédent
          </button>
          <button type="button" className={sx.btnSecondary} disabled={page >= pageCount} onClick={() => setPage(page + 1)}>
            Suivant
          </button>
        </span>
      </div>

      <UserDrawer
        state={drawer}
        teams={teamsDetailed}
        onTeamsChanged={async () => {
          await reload()
        }}
        onClose={() => setDrawer(null)}
        onSaved={async () => {
          setDrawer(null)
          await reload()
        }}
        onInviteCreated={(link) => {
          setCopied(false)
          setInviteLink(link)
        }}
      />

      {inviteLink ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
            <p className="text-[15px] font-semibold">Lien d’invitation</p>
            <p className="mt-1 text-[13px] leading-5 text-neutral-500">
              Aucun envoi d’email n’est configuré pour le moment : partagez ce lien directement à la
              personne invitée. Il expire dans 72 h.
            </p>
            <div className="mt-4 flex gap-2">
              <input
                readOnly
                value={inviteLink}
                className={cn(sx.control, 'min-w-0 flex-1')}
                onFocus={(event) => event.target.select()}
              />
              <button
                type="button"
                className={sx.btnPrimary}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(inviteLink)
                    setCopied(true)
                  } catch {
                    setCopied(false)
                  }
                }}
              >
                {copied ? 'Copié ✓' : 'Copier le lien'}
              </button>
            </div>
            <div className="mt-5 flex justify-end">
              <button type="button" className={sx.btnSecondary} onClick={() => setInviteLink(null)}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
            <p className="text-[15px] font-semibold">Supprimer l’utilisateur ?</p>
            <p className="mt-1 text-[13px] leading-5 text-neutral-500">
              « {confirmDelete.user.fullName || confirmDelete.user.email} » perdra l’accès à cet espace. Ses
              commandes assignées resteront dans l’historique.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={sx.btnSecondary} onClick={() => setConfirmDelete(null)}>
                Annuler
              </button>
              <button
                type="button"
                className="inline-flex h-9 items-center rounded-lg bg-red-600 px-3.5 text-[13px] font-medium text-white hover:bg-red-500"
                onClick={async () => {
                  if (!token) return
                  try {
                    await deleteTeamMember(token, confirmDelete.id)
                    setConfirmDelete(null)
                    await reload()
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Erreur')
                    setConfirmDelete(null)
                  }
                }}
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {tempPassword ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
            <p className="text-[15px] font-semibold">Mot de passe temporaire</p>
            <p className="mt-1 text-[13px] leading-5 text-neutral-500">
              Transmettez-le au membre : il devra le changer à la prochaine connexion.
            </p>
            <p className="mt-3 select-all rounded-lg bg-neutral-100 px-3 py-2 font-mono text-[14px] dark:bg-neutral-800">
              {tempPassword}
            </p>
            <div className="mt-5 flex justify-end">
              <button type="button" className={sx.btnPrimary} onClick={() => setTempPassword(null)}>
                Terminé
              </button>
            </div>
          </div>
        </div>
      ) : null}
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
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        if (next !== open) onToggle()
      }}
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 dark:hover:bg-neutral-800"
          aria-label="Actions"
          aria-expanded={open}
        >
          <MoreHorizontal className="size-4" />
        </button>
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
  const [selected, setSelected] = useState<string[]>(member.backupUserIds)
  return (
    <span className="block">
        <span className="block px-1 pb-1 text-[12px] font-medium text-neutral-500">
          Remplaçants de {member.user.fullName || member.user.email}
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
                <Avatar size="sm" name={candidate.user.fullName ?? candidate.user.email} email={candidate.user.email} />
                <span className="min-w-0 flex-1 truncate text-[13px]">{candidate.user.fullName || candidate.user.email}</span>
              </label>
            )
          })}
          {candidates.length === 0 ? (
            <span className="block px-1.5 py-2 text-[12px] text-neutral-400">Aucun autre utilisateur actif.</span>
          ) : null}
        </span>
        <span className="mt-1 flex justify-end gap-2 border-t border-neutral-100 pt-2 dark:border-neutral-800">
          <button type="button" className={sx.btnSecondary} onClick={onClose}>
            Annuler
          </button>
          <button type="button" className={sx.btnPrimary} onClick={() => void onSave(selected)}>
            Enregistrer
          </button>
        </span>
    </span>
  )
}

function UserDrawer({
  state,
  teams,
  onTeamsChanged,
  onClose,
  onSaved,
  onInviteCreated,
}: {
  state: DrawerState
  teams: WorkTeamDetailed[]
  onTeamsChanged: () => Promise<void>
  onClose: () => void
  onSaved: () => Promise<void>
  onInviteCreated?: (link: string) => void
}) {
  const { token } = useAuth()
  const [email, setEmail] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [teamIds, setTeamIds] = useState<string[]>([])
  const [newTeamName, setNewTeamName] = useState('')
  const [showNewTeam, setShowNewTeam] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const member = state?.mode === 'edit' ? state.member : null

  useEffect(() => {
    if (!state) return
    setFormError(null)
    setShowNewTeam(false)
    setNewTeamName('')
    if (state.mode === 'invite') {
      setEmail('')
      setIsAdmin(false)
      setTeamIds([])
    } else {
      setEmail(state.member.user.email)
      setIsAdmin(state.member.role === 'OWNER' || state.member.role === 'TENANT_ADMIN')
      setTeamIds(state.member.teams.map((team) => team.id))
    }
  }, [state])

  const stageHelp = useMemo(() => {
    if (!member) return null
    const chosen = teams.filter((team) => teamIds.includes(team.id))
    if (chosen.some((team) => !team.restrictStages)) {
      return 'Aucune limite d’étape : une des équipes de ce membre voit toutes les étapes.'
    }
    const viewable = new Set<string>()
    for (const team of chosen) {
      for (const row of team.stageAccess) if (row.canView || row.canManage) viewable.add(row.stageId)
    }
    return `Accès restreint : ${viewable.size} étape${viewable.size > 1 ? 's' : ''} visible${viewable.size > 1 ? 's' : ''} via ses équipes.`
  }, [member, teams, teamIds])

  async function save() {
    if (!token || !state) return
    setBusy(true)
    setFormError(null)
    try {
      if (state.mode === 'invite') {
        const created = await inviteTeamMember(token, {
          email: email.trim(),
          role: isAdmin ? 'TENANT_ADMIN' : 'AGENT',
          teamIds,
        })
        onInviteCreated?.(created.inviteLink)
      } else {
        const target = state.member
        const role: MembershipRole = isAdmin
          ? target.role === 'OWNER'
            ? 'OWNER'
            : 'TENANT_ADMIN'
          : 'AGENT'
        if (role !== target.role) await updateTeamRole(token, target.id, role)
        // Synchronise l’appartenance aux équipes.
        for (const team of teams) {
          const has = team.members.some((m) => m.id === target.user.id)
          const wants = teamIds.includes(team.id)
          if (has === wants) continue
          const memberUserIds = wants
            ? [...team.members.map((m) => m.id), target.user.id]
            : team.members.filter((m) => m.id !== target.user.id).map((m) => m.id)
          await saveWorkTeam(token, {
            id: team.id,
            name: team.name,
            memberUserIds,
            permissions: team.permissions,
            restrictStages: team.restrictStages,
            stageAccess: team.stageAccess,
          })
        }
      }
      await onSaved()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erreur')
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
                {state.mode === 'invite' ? 'Inviter un utilisateur' : 'Modifier les rôles'}
              </SheetTitle>
              <SheetDescription className="text-[13px] text-neutral-500">
                {state.mode === 'invite'
                  ? 'Un email d’invitation est envoyé ; le membre apparaît « En attente » tant qu’il n’a pas accepté.'
                  : 'Rôle administrateur et équipes du membre.'}
              </SheetDescription>
            </SheetHeader>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
              {member ? (
                <div className="flex items-center gap-3 rounded-xl border border-neutral-200 px-3.5 py-3 dark:border-neutral-700">
                  <Avatar
                    name={member.user.fullName ?? member.user.email}
                    email={member.user.email}
                    isAdmin={member.role === 'OWNER' || member.role === 'TENANT_ADMIN'}
                    presence={member.presence}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-medium">{member.user.fullName || member.user.email}</span>
                    <span className="block truncate text-[12px] text-neutral-500">{member.user.email}</span>
                  </span>
                </div>
              ) : (
                <label className="block">
                  <span className={sx.label}>
                    Email <span className="text-red-600">*</span>
                  </span>
                  <input
                    type="email"
                    className={cn(sx.control, 'mt-1.5')}
                    value={email}
                    autoFocus
                    placeholder="membre@exemple.tn"
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
              )}

              <div className="flex items-center justify-between gap-4 rounded-xl border border-neutral-200 px-3.5 py-3 dark:border-neutral-700">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium">Admin</p>
                  <p className="mt-0.5 text-[12px] leading-5 text-neutral-500">
                    Toutes les permissions, toutes les étapes, sans les règles d’équipe.
                  </p>
                </div>
                <Switch checked={isAdmin} onCheckedChange={setIsAdmin} aria-label="Admin" />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className={sx.label}>
                    Équipes <span className="font-normal text-neutral-400">{teamIds.length}/{teams.length}</span>
                  </span>
                  <button
                    type="button"
                    className="flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
                    onClick={() => setShowNewTeam(!showNewTeam)}
                  >
                    <Plus className="size-3.5" />
                    Créer une équipe
                  </button>
                </div>
                {showNewTeam ? (
                  <div className="mt-2 flex gap-2">
                    <input
                      className={cn(sx.control, 'flex-1')}
                      value={newTeamName}
                      placeholder="Nom de l’équipe"
                      onChange={(event) => setNewTeamName(event.target.value)}
                    />
                    <button
                      type="button"
                      className={sx.btnPrimary}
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
                      Créer
                    </button>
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
                          {team.members.length} membre{team.members.length > 1 ? 's' : ''}
                        </span>
                      </label>
                    )
                  })}
                  {teams.length === 0 ? (
                    <p className="rounded-lg bg-neutral-50 px-3 py-2 text-[12px] text-neutral-500 dark:bg-neutral-900">
                      Aucune équipe pour le moment — créez-en une avec le bouton +.
                    </p>
                  ) : null}
                </div>
                {stageHelp ? <p className="mt-2 text-[12px] leading-5 text-neutral-500">{stageHelp}</p> : null}
              </div>

              {formError ? (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">{formError}</p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-neutral-200 px-5 py-4 dark:border-neutral-700">
              <button type="button" className={sx.btnSecondary} onClick={onClose}>
                Annuler
              </button>
              <button
                type="button"
                className={sx.btnPrimary}
                disabled={busy || (state.mode === 'invite' && !email.trim())}
                onClick={() => void save()}
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                Enregistrer
              </button>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
