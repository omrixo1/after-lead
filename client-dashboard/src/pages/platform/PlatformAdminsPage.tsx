import { Ellipsis, Pencil, Plus, Search, Settings, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { isSuperPlatformAdmin } from '@/auth/access'
import type { PlatformPermission } from '@/auth/types'
import { useAuth } from '@/auth/auth-context'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/lib/api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  PLATFORM_PERMISSIONS,
  createPlatformInvitation,
  createPlatformUser,
  listPlatformAdmins,
  listPlatformInvitations,
  revokePlatformInvitation,
  setPlatformAdminEnabled,
  type PlatformAdminRow,
  type PlatformInvitationRow,
} from '@/lib/platform-admin-api'
import {
  TEAM_GROUPS,
  addStaffRole,
  defaultPages,
  deleteStaffRole,
  getStaffRoles,
  getTeamProfiles,
  profileOf,
  roleHintText,
  roleName,
  saveInviteProfile,
  saveTeamProfile,
  subscribeStaffRoles,
  subscribeTeamProfiles,
  updateStaffRole,
  type StaffRole,
  type StaffRoleId,
  type TeamPageId,
  type TeamProfile,
} from '@/lib/staff-roles'
import { cn } from '@/lib/utils'

const fieldClass =
  'h-8 w-full rounded-lg border border-[#e3e3e3] bg-[#fafafa] px-2.5 text-[13px] font-medium text-[#1a1a1a] outline-none focus:border-[#1a1a1a] dark:border-white/15 dark:bg-white/5 dark:text-white dark:focus:border-white'

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message
  return fallback
}

function initialsFromName(name: string, email: string): string {
  const source = name.trim() || email
  const parts = source.split(/[\s@._-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
  return source.slice(0, 2).toUpperCase()
}

function splitName(fullName: string | null) {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean)
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') }
}

function accessFor(pages: TeamPageId[]): PlatformPermission[] {
  if (pages.includes('settings.admins') && pages.includes('settings.audit') && pages.includes('settings.company')) {
    return PLATFORM_PERMISSIONS.map((item) => item.id)
  }
  const permissions: PlatformPermission[] = []
  if (pages.includes('settings.admins')) permissions.push('USERS_READ', 'USERS_MANAGE')
  if (pages.includes('settings.audit')) permissions.push('AUDIT_READ')
  return permissions
}

function RoleSelect({
  value,
  onChange,
}: {
  value: StaffRoleId
  onChange: (role: StaffRoleId) => void
}) {
  const { t } = useI18n()
  const roles = useSyncExternalStore(subscribeStaffRoles, getStaffRoles)
  const current = roles.find((role) => role.id === value) ?? roles[0]
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-[#8a8a8a]">{t('admins.role')}</span>
      <select className={fieldClass} value={current?.id ?? ''} onChange={(event) => onChange(event.target.value)}>
        {roles.map((role) => (
          <option key={role.id} value={role.id}>
            {roleName(role, t)}
          </option>
        ))}
      </select>
      {current ? <p className="mt-1 truncate text-[11px] leading-4 text-[#8a8a8a]">{roleHintText(current, t)}</p> : null}
    </label>
  )
}

export function PlatformAdminsPage() {
  const { token, user } = useAuth()
  const { t, locale } = useI18n()
  const canManage = isSuperPlatformAdmin(user)
  const profiles = useSyncExternalStore(subscribeTeamProfiles, getTeamProfiles)
  const roles = useSyncExternalStore(subscribeStaffRoles, getStaffRoles)
  const [admins, setAdmins] = useState<PlatformAdminRow[]>([])
  const [invitations, setInvitations] = useState<PlatformInvitationRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [rolesOpen, setRolesOpen] = useState(false)
  const [editing, setEditing] = useState<PlatformAdminRow | null>(null)
  const [permissionsFor, setPermissionsFor] = useState<PlatformAdminRow | null>(null)
  const [removing, setRemoving] = useState<PlatformAdminRow | null>(null)
  const [pendingToggle, setPendingToggle] = useState<PlatformAdminRow | null>(null)
  const toggleTicket = useRef<Record<string, number>>({})

  const reload = useCallback(async () => {
    if (!token) return
    const [adminRows, inviteRows] = await Promise.all([listPlatformAdmins(token), listPlatformInvitations(token)])
    setAdmins(adminRows)
    setInvitations(inviteRows)
  }, [token])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void reload()
      .then(() => {
        if (!cancelled) setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(errorMessage(err, t('admins.actionFail')))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, reload, t])

  const needle = query.trim().toLowerCase()
  const visible = admins.filter((admin) => {
    const profile = profiles[admin.id] ?? profiles[`email:${admin.email.toLowerCase()}`]
    const role = roles.find((item) => item.id === (profile?.role ?? 'manager'))
    const haystack = [admin.fullName, admin.email, admin.phone, profile?.phone, profile?.firstName, profile?.lastName, role ? roleName(role, t) : '']
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return needle.length === 0 || haystack.includes(needle)
  })

  function displayName(admin: PlatformAdminRow) {
    const profile = profileOf(admin.id, admin.email)
    const custom = `${profile.firstName} ${profile.lastName}`.trim()
    return custom || admin.fullName?.trim() || admin.email
  }

  function joined(iso: string) {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return iso
    return date.toLocaleDateString(locale === 'ar' ? 'ar' : locale === 'en' ? 'en-GB' : 'fr-FR')
  }

  async function toggleActive(admin: PlatformAdminRow, enabled: boolean) {
    if (!token || admin.id === user?.id) return
    const previous = admin.status
    const ticket = (toggleTicket.current[admin.id] ?? 0) + 1
    toggleTicket.current[admin.id] = ticket
    setAdmins((rows) => rows.map((row) => (row.id === admin.id ? { ...row, status: enabled ? 'ACTIVE' : 'DISABLED' } : row)))
    setError(null)
    try {
      const updated = await setPlatformAdminEnabled(token, admin.id, enabled)
      if (toggleTicket.current[admin.id] !== ticket) return
      setAdmins((rows) => rows.map((row) => (row.id === admin.id ? { ...row, status: updated.status } : row)))
    } catch (err: unknown) {
      if (toggleTicket.current[admin.id] !== ticket) return
      setAdmins((rows) => rows.map((row) => (row.id === admin.id ? { ...row, status: previous } : row)))
      setError(errorMessage(err, t('admins.actionFail')))
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col px-8 pb-16 pt-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold leading-5 text-[#1a1a1a] dark:text-white">{t('team.title')}</h2>
          <p className="mt-1 text-[13px] leading-5 text-[#616161] dark:text-white/60">{t('team.lead')}</p>
        </div>
        {canManage ? (
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" onClick={() => setAddOpen(true)}>
              <Plus className="size-3.5" strokeWidth={2} />
              {t('team.add')}
            </Button>
            <Button type="button" variant="outline" aria-label={t('admins.roles')} onClick={() => setRolesOpen(true)}>
              <Settings className="size-3.5" />
              {t('admins.roles')}
            </Button>
          </div>
        ) : null}
      </div>

      <label className="relative mt-4 block">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#8a8a8a]" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('team.search')}
          aria-label={t('team.search')}
          className="h-8 w-full rounded-lg border border-[#e3e3e3] bg-white ps-8 pe-3 text-[13px] outline-none focus:border-[#1a1a1a] dark:border-white/15 dark:bg-transparent dark:text-white"
        />
      </label>

      {error ? <p className="mt-3 text-[13px] text-destructive">{error}</p> : null}

      <div className="mt-4 overflow-hidden rounded-xl border border-[#e3e3e3] bg-white dark:border-white/10 dark:bg-transparent">
        {loading ? (
          <div className="px-5 py-4">
            <div className="h-14 animate-pulse rounded-lg bg-[#f6f6f7] dark:bg-white/5" />
          </div>
        ) : visible.length === 0 ? (
          <p className="px-5 py-4 text-[13px] text-[#616161] dark:text-white/60">{t('team.empty')}</p>
        ) : (
          visible.map((admin) => {
            const profile = profileOf(admin.id, admin.email)
            const role = roles.find((item) => item.id === profile.role) ?? roles[0]
            const name = displayName(admin)
            const phone = profile.phone || admin.phone || ''
            const active = admin.status === 'ACTIVE'
            const self = admin.id === user?.id
            return (
              <div key={admin.id} className="flex items-center gap-3 border-t border-[#f6f6f7] px-4 py-3 first:border-t-0 dark:border-white/5">
                <Avatar className="size-9 rounded-full">
                  <AvatarFallback className="rounded-full bg-[#f3f3f3] text-[12px] font-semibold text-[#616161] dark:bg-white/10 dark:text-white">
                    {initialsFromName(name, admin.email)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-[13px] font-semibold leading-5 text-[#1a1a1a] dark:text-white">{name}</p>
                    <span className="rounded-md bg-[#eef3ff] px-1.5 py-0.5 text-[12px] font-semibold leading-4 text-[#1d4ed8] dark:bg-[#15203a] dark:text-[#9db7f5]">
                      {role ? roleName(role, t) : ''}
                    </span>
                  </div>
                  <p className="truncate text-[12px] leading-4 text-[#616161] dark:text-white/60">
                    {admin.email}
                    {phone ? ` · ${phone}` : ''}
                  </p>
                  <p className="text-[12px] leading-4 text-[#8a8a8a]">{t('team.joined', { date: joined(admin.createdAt) })}</p>
                </div>
                <span className="hidden text-[12px] text-[#8a8a8a] sm:inline">{active ? t('status.active') : t('status.disabled')}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  aria-label={self ? t('team.selfDisable') : t('team.activeAccount')}
                  title={self ? t('team.selfDisable') : undefined}
                  disabled={!canManage || self}
                  onClick={() => setPendingToggle(admin)}
                  className={cn(
                    'relative h-[22px] w-[38px] shrink-0 rounded-full p-[2px] transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2fa86a]/35 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-80',
                    active
                      ? 'bg-[#2fa86a] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                      : 'bg-[#d5d5d5] shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)] dark:bg-white/20',
                  )}
                >
                  <span
                    className={cn(
                      'block size-[18px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.18),0_0_0_0.5px_rgba(0,0,0,0.05)] transition-transform duration-200 ease-out',
                      active ? 'translate-x-[16px] rtl:-translate-x-[16px]' : 'translate-x-0',
                    )}
                  />
                </button>
                {canManage ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger aria-label={t('admins.actions')} className="inline-flex size-8 items-center justify-center rounded-lg text-[#616161] hover:bg-[#f6f6f7] dark:hover:bg-white/10">
                      <Ellipsis className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setEditing(admin)}>{t('orders.edit')}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setPermissionsFor(admin)}>{t('team.permissions')}</DropdownMenuItem>
                      {self ? null : (
                        <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(admin)}>
                          {t('orders.remove')}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>
            )
          })
        )}
      </div>
      <p className="mt-2 text-[12px] text-[#8a8a8a]">{t('team.count', { count: visible.length })}</p>

      {invitations.length > 0 ? (
        <div className="mt-4 overflow-hidden rounded-xl border border-[#e3e3e3] bg-white dark:border-white/10 dark:bg-transparent">
          <p className="px-4 py-3 text-[13px] font-semibold text-[#1a1a1a] dark:text-white">{t('admins.invitations')}</p>
          {invitations.map((invite) => (
            <div key={invite.id} className="flex items-center gap-3 border-t border-[#f6f6f7] px-4 py-3 dark:border-white/5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-[#1a1a1a] dark:text-white">{invite.fullName?.trim() || invite.email}</p>
                <p className="truncate text-[12px] text-[#616161] dark:text-white/60">{invite.email}</p>
              </div>
              <span className="rounded-md bg-[#fff8ee] px-1.5 py-0.5 text-[12px] font-semibold text-[#b86e00]">
                {invite.expired ? t('admins.expired') : t('admins.pending')}
              </span>
              {canManage ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (!token) return
                    void revokePlatformInvitation(token, invite.id)
                      .then(() => reload())
                      .catch((err: unknown) => setError(errorMessage(err, t('admins.actionFail'))))
                  }}
                >
                  {t('common.revoke')}
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <RolesDialog open={rolesOpen} onOpenChange={setRolesOpen} admins={admins} />
      <AddMemberDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onInvite={async (body) => {
          if (!token) return
          await createPlatformInvitation(token, {
            email: body.email,
            name: body.name,
            permissions: accessFor(body.profile.pages),
          })
          saveInviteProfile(body.email, body.profile)
          await reload()
        }}
        onCreate={async (body) => {
          if (!token) return
          const created = await createPlatformUser(token, {
            email: body.email,
            name: body.name,
            password: body.password,
            phone: body.profile.phone || undefined,
            permissions: accessFor(body.profile.pages),
          })
          saveTeamProfile(created.id, body.profile)
          await reload()
        }}
      />
      <EditMemberDialog
        admin={editing}
        onClose={() => setEditing(null)}
        onSave={(admin, profile) => {
          saveTeamProfile(admin.id, profile)
          setEditing(null)
        }}
      />
      <PermissionsDialog
        admin={permissionsFor}
        onClose={() => setPermissionsFor(null)}
        onSave={(admin, pages) => {
          const current = profileOf(admin.id, admin.email)
          saveTeamProfile(admin.id, { ...current, pages })
          setPermissionsFor(null)
        }}
      />
      <Dialog open={Boolean(pendingToggle)} onOpenChange={(open) => { if (!open) setPendingToggle(null) }}>
        <DialogContent className="max-w-md p-6">
          <DialogHeader>
            <DialogTitle>
              {t('admins.confirmToggle', {
                label: t(pendingToggle?.status === 'ACTIVE' ? 'admins.disable' : 'admins.enable'),
                email: pendingToggle ? displayName(pendingToggle) : '',
              })}
            </DialogTitle>
            <DialogDescription>{pendingToggle?.email}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingToggle(null)}>{t('common.cancel')}</Button>
            <Button
              type="button"
              variant={pendingToggle?.status === 'ACTIVE' ? 'destructive' : 'default'}
              onClick={() => {
                if (!pendingToggle) return
                const target = pendingToggle
                const enabled = target.status !== 'ACTIVE'
                setPendingToggle(null)
                void toggleActive(target, enabled)
              }}
            >
              {t(pendingToggle?.status === 'ACTIVE' ? 'admins.disable' : 'admins.enable')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(removing)} onOpenChange={(open) => { if (!open) setRemoving(null) }}>
        <DialogContent className="max-w-md p-6">
          <DialogHeader>
            <DialogTitle>{t('team.deleteTitle')}</DialogTitle>
            <DialogDescription>{t('team.deleteBody', { name: removing ? displayName(removing) : '' })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRemoving(null)}>{t('common.cancel')}</Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (!removing) return
                const target = removing
                setRemoving(null)
                void toggleActive(target, false)
              }}
            >
              {t('orders.remove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

function pageCountLabel(count: number, t: (key: MessageKey, vars?: Record<string, string | number>) => string) {
  if (count === 0) return t('team.rolesNone')
  if (count === 1) return t('team.rolesPage')
  return t('team.rolesPages', { count })
}

function RolesDialog({
  open,
  onOpenChange,
  admins,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  admins: PlatformAdminRow[]
}) {
  const { t } = useI18n()
  const roles = useSyncExternalStore(subscribeStaffRoles, getStaffRoles)
  const profiles = useSyncExternalStore(subscribeTeamProfiles, getTeamProfiles)
  const [editing, setEditing] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  function membersOf(roleId: string) {
    return admins.filter((admin) => {
      const stored = profiles[admin.id] ?? profiles[`email:${admin.email.toLowerCase()}`]
      return (stored?.role ?? 'manager') === roleId
    }).length
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setEditing(null)
          setCreating(false)
          setConfirmId(null)
        }
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-w-[460px]">
        <DialogHeader className="border-b border-[#f1f1f1] px-5 py-4 dark:border-white/10">
          <DialogTitle className="text-[15px]">{t('admins.roles')}</DialogTitle>
          <DialogDescription className="text-[12px]">{t('team.rolesLead')}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[min(62vh,480px)] overflow-y-auto">
          {creating ? <RoleEditor role={null} roles={roles} onClose={() => setCreating(false)} /> : null}
          {roles.map((role) => {
            if (editing === role.id) {
              return <RoleEditor key={role.id} role={role} roles={roles} onClose={() => setEditing(null)} />
            }
            const pagesLabel = pageCountLabel(role.pages.length, t)
            const hint = roleHintText(role, t)
            const members = membersOf(role.id)
            const fallback = roles.find((item) => item.id !== role.id && item.id === 'manager') ?? roles.find((item) => item.id !== role.id)
            return (
              <div key={role.id} className="border-b border-[#f6f6f7] px-4 py-3 last:border-b-0 dark:border-white/5">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-[#1a1a1a] dark:text-white">{roleName(role, t)}</p>
                    <p className="truncate text-[12px] leading-4 text-[#8a8a8a]">
                      {hint && role.pages.length === 0 ? hint : hint ? `${hint} · ${pagesLabel}` : pagesLabel}
                    </p>
                  </div>
                  {members > 0 ? (
                    <span className="shrink-0 rounded-full bg-[#f3f3f3] px-2 py-0.5 text-[11px] font-medium text-[#616161] dark:bg-white/10 dark:text-white/70" title={members === 1 ? t('team.rolesMember') : t('team.rolesMembers', { count: members })}>
                      {members}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    aria-label={t('orders.edit')}
                    onClick={() => {
                      setCreating(false)
                      setConfirmId(null)
                      setEditing(role.id)
                    }}
                    className="inline-flex size-7 items-center justify-center rounded-lg text-[#616161] hover:bg-[#f6f6f7] dark:hover:bg-white/10"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('orders.remove')}
                    disabled={roles.length <= 1}
                    onClick={() => {
                      setCreating(false)
                      setEditing(null)
                      setConfirmId(role.id)
                    }}
                    className="inline-flex size-7 items-center justify-center rounded-lg text-[#616161] hover:bg-[#fff5f5] hover:text-red-600 disabled:opacity-30 dark:hover:bg-white/10"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                {confirmId === role.id ? (
                  <div className="mt-2 flex items-center justify-end gap-1.5">
                    <span className="me-auto text-[12px] text-[#616161]">
                      {members > 0 && fallback ? t('team.rolesDeleteUsed', { role: roleName(fallback, t) }) : t('team.rolesDeleteAsk')}
                    </span>
                    <Button type="button" variant="outline" onClick={() => setConfirmId(null)}>
                      {t('common.cancel')}
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => {
                        deleteStaffRole(role.id)
                        setConfirmId(null)
                      }}
                    >
                      {t('orders.remove')}
                    </Button>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
        {creating || editing ? null : (
          <div className="border-t border-[#f1f1f1] px-4 py-3 dark:border-white/10">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => {
                setConfirmId(null)
                setEditing(null)
                setCreating(true)
              }}
            >
              <Plus className="size-3.5" />
              {t('team.rolesNew')}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function RoleEditor({
  role,
  roles,
  onClose,
}: {
  role: StaffRole | null
  roles: StaffRole[]
  onClose: () => void
}) {
  const { t } = useI18n()
  const [name, setName] = useState(role ? roleName(role, t) : '')
  const [hint, setHint] = useState(role ? roleHintText(role, t) : '')
  const [pages, setPages] = useState<TeamPageId[]>(role ? role.pages : [])
  const [error, setError] = useState<string | null>(null)

  function toggle(id: TeamPageId) {
    setPages((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  function toggleGroup(ids: TeamPageId[]) {
    const allOn = ids.every((id) => pages.includes(id))
    setPages((current) => (allOn ? current.filter((id) => !ids.includes(id)) : [...new Set([...current, ...ids])]))
  }

  return (
    <form
      className="space-y-3 border-b border-[#f1f1f1] bg-[#fafafa] px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]"
      onSubmit={(event) => {
        event.preventDefault()
        const nextName = name.trim()
        if (!nextName) return
        const taken = roles.some((item) => item.id !== role?.id && roleName(item, t).trim().toLowerCase() === nextName.toLowerCase())
        if (taken) {
          setError(t('team.rolesDuplicate'))
          return
        }
        if (role) {
          const builtinName = role.nameKey ? t(role.nameKey) : ''
          const builtinHint = role.hintKey ? t(role.hintKey) : ''
          updateStaffRole(role.id, {
            name: role.nameKey && nextName === builtinName ? '' : nextName,
            hint: role.hintKey && hint.trim() === builtinHint ? '' : hint.trim(),
            pages,
          })
        } else {
          addStaffRole(nextName, hint.trim(), pages)
        }
        onClose()
      }}
    >
      <label className="block">
        <span className="mb-1 block text-[11px] font-medium text-[#8a8a8a]">{t('admins.name')}</span>
        <Input value={name} onChange={(event) => { setName(event.target.value); setError(null) }} aria-label={t('admins.name')} required autoFocus />
      </label>
      <label className="block">
        <span className="mb-1 block text-[11px] font-medium text-[#8a8a8a]">{t('team.rolesHint')}</span>
        <Input value={hint} onChange={(event) => setHint(event.target.value)} aria-label={t('team.rolesHint')} />
      </label>
      {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
      <div>
        <p className="mb-2 text-[11px] font-medium text-[#8a8a8a]">{t('team.rolesAccess')}</p>
        <div className="space-y-2">
          {TEAM_GROUPS.map((group) => {
            const ids = group.pages.map((page) => page.id)
            const selected = ids.filter((id) => pages.includes(id)).length
            const allOn = selected === ids.length
            return (
              <div key={group.id} className="rounded-lg border border-[#e3e3e3] bg-white p-2.5 dark:border-white/10 dark:bg-transparent">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[#1a1a1a] dark:text-white">{t(group.key)}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-[#f3f3f3] px-1.5 py-0.5 text-[11px] font-medium text-[#616161] dark:bg-white/10 dark:text-white/70">
                      {selected}/{ids.length}
                    </span>
                    <Button type="button" variant="outline" size="xs" onClick={() => toggleGroup(ids)}>
                      {t(allOn ? 'team.rolesClear' : 'team.rolesSelectAll')}
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {group.pages.map((page) => (
                    <label key={page.id} className="flex items-center gap-1.5 text-[12px] text-[#303030] dark:text-white">
                      <input type="checkbox" checked={pages.includes(page.id)} onChange={() => toggle(page.id)} />
                      <span className="truncate">{t(page.key)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
        <Button type="submit">{role ? t('team.rolesSave') : t('team.rolesAdd')}</Button>
      </div>
    </form>
  )
}

function AddMemberDialog({
  open,
  onOpenChange,
  onInvite,
  onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onInvite: (body: { email: string; name: string; profile: TeamProfile }) => Promise<void>
  onCreate: (body: { email: string; name: string; password: string; profile: TeamProfile }) => Promise<void>
}) {
  const { t } = useI18n()
  const [mode, setMode] = useState<'invite' | 'password'>('invite')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<StaffRoleId>('service-client')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  function reset() {
    setMode('invite')
    setEmail('')
    setRole('service-client')
    setFirstName('')
    setLastName('')
    setPhone('')
    setPassword('')
    setConfirm('')
    setError(null)
  }

  const profile: TeamProfile = {
    role,
    pages: defaultPages(role),
    phone,
    firstName,
    lastName,
    gender: '',
    position: '',
    address: '',
  }
  const name = `${firstName} ${lastName}`.trim() || email.split('@')[0] || email

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-w-[440px]">
        <DialogHeader className="border-b border-[#f1f1f1] px-5 py-4 dark:border-white/10">
          <DialogTitle className="text-[15px]">{t('team.add')}</DialogTitle>
          <DialogDescription className="text-[12px]">
            {mode === 'invite' ? t('team.inviteLead') : t('team.passwordLead')}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3 px-5 py-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (mode === 'password' && password !== confirm) {
              setError(t('team.passwordMismatch'))
              return
            }
            setPending(true)
            setError(null)
            const task = mode === 'invite'
              ? onInvite({ email, name, profile })
              : onCreate({ email, name, password, profile })
            void task
              .then(() => {
                reset()
                onOpenChange(false)
              })
              .catch((err: unknown) => setError(errorMessage(err, t('admins.actionFail'))))
              .finally(() => setPending(false))
          }}
        >
          <div className="grid grid-cols-2 rounded-lg bg-[#f3f3f3] p-0.5 text-[11px] font-medium dark:bg-white/10">
            <button
              type="button"
              aria-pressed={mode === 'invite'}
              onClick={() => setMode('invite')}
              className={cn(
                'h-8 rounded-md px-1.5 leading-tight',
                mode === 'invite' ? 'bg-white text-[#1a1a1a] shadow-sm dark:bg-[#2a2a2a] dark:text-white' : 'text-[#616161]',
              )}
            >
              {t('team.inviteTab')}
            </button>
            <button
              type="button"
              aria-pressed={mode === 'password'}
              onClick={() => setMode('password')}
              className={cn(
                'h-8 rounded-md px-1.5 leading-tight',
                mode === 'password' ? 'bg-white text-[#1a1a1a] shadow-sm dark:bg-[#2a2a2a] dark:text-white' : 'text-[#616161]',
              )}
            >
              {t('team.passwordTab')}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#8a8a8a]">{t('team.firstName')}</span>
              <Input value={firstName} onChange={(event) => setFirstName(event.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#8a8a8a]">{t('team.lastName')}</span>
              <Input value={lastName} onChange={(event) => setLastName(event.target.value)} />
            </label>
          </div>
          <RoleSelect value={role} onChange={setRole} />
          {mode === 'password' ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-[#8a8a8a]">{t('team.password')}</span>
                <Input type="password" required minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-[#8a8a8a]">{t('team.confirmPassword')}</span>
                <Input type="password" required minLength={12} value={confirm} onChange={(event) => setConfirm(event.target.value)} />
              </label>
            </div>
          ) : null}
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-[#8a8a8a]">{t('team.phone')}</span>
            <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-[#8a8a8a]">{t('admins.email')}</span>
            <Input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
          <DialogFooter className="border-t border-[#f1f1f1] pt-3 dark:border-white/10">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={pending}>{mode === 'invite' ? t('team.send') : t('team.create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function EditMemberDialog({
  admin,
  onClose,
  onSave,
}: {
  admin: PlatformAdminRow | null
  onClose: () => void
  onSave: (admin: PlatformAdminRow, profile: TeamProfile) => void
}) {
  return (
    <Dialog open={Boolean(admin)} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-lg p-6">
        {admin ? <EditForm key={admin.id} admin={admin} onSave={onSave} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function EditForm({
  admin,
  onSave,
}: {
  admin: PlatformAdminRow
  onSave: (admin: PlatformAdminRow, profile: TeamProfile) => void
}) {
  const { t } = useI18n()
  const stored = profileOf(admin.id, admin.email)
  const fallback = splitName(admin.fullName)
  const [firstName, setFirstName] = useState(stored.firstName || fallback.firstName)
  const [lastName, setLastName] = useState(stored.lastName || fallback.lastName)
  const [phone, setPhone] = useState(stored.phone || admin.phone || '')
  const [role, setRole] = useState<StaffRoleId>(stored.role)
  const [gender, setGender] = useState<TeamProfile['gender']>(stored.gender)
  const [position, setPosition] = useState(stored.position)
  const [address, setAddress] = useState(stored.address)

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        const roleChanged = role !== stored.role
        onSave(admin, {
          ...stored,
          firstName,
          lastName,
          phone,
          role,
          gender,
          position,
          address,
          pages: roleChanged ? defaultPages(role) : stored.pages,
        })
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('team.editTitle')}</DialogTitle>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-2">
        <Input required placeholder={`${t('team.firstName')} *`} value={firstName} onChange={(event) => setFirstName(event.target.value)} />
        <Input required placeholder={`${t('team.lastName')} *`} value={lastName} onChange={(event) => setLastName(event.target.value)} />
      </div>
      <Input type="email" required value={admin.email} readOnly />
      <Input required placeholder={`${t('team.phone')} *`} value={phone} onChange={(event) => setPhone(event.target.value)} />
      <RoleSelect value={role} onChange={setRole} />
      <label className="block space-y-1.5">
        <span className="text-[13px] font-medium">{t('team.gender')}</span>
        <select className={fieldClass} value={gender} onChange={(event) => setGender(event.target.value as TeamProfile['gender'])}>
          <option value="">—</option>
          <option value="homme">{t('team.male')}</option>
          <option value="femme">{t('team.female')}</option>
        </select>
      </label>
      <Input placeholder={t('team.position')} value={position} onChange={(event) => setPosition(event.target.value)} />
      <Input placeholder={t('team.address')} value={address} onChange={(event) => setAddress(event.target.value)} />
      <DialogFooter>
        <Button type="submit">{t('orders.edit')}</Button>
      </DialogFooter>
    </form>
  )
}

function PermissionsDialog({
  admin,
  onClose,
  onSave,
}: {
  admin: PlatformAdminRow | null
  onClose: () => void
  onSave: (admin: PlatformAdminRow, pages: TeamPageId[]) => void
}) {
  return (
    <Dialog open={Boolean(admin)} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-h-[80vh] max-w-lg overflow-y-auto p-6">
        {admin ? <PermissionsForm key={admin.id} admin={admin} onSave={onSave} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function PermissionsForm({
  admin,
  onSave,
}: {
  admin: PlatformAdminRow
  onSave: (admin: PlatformAdminRow, pages: TeamPageId[]) => void
}) {
  const { t } = useI18n()
  const stored = profileOf(admin.id, admin.email)
  const [pages, setPages] = useState<TeamPageId[]>(stored.pages)
  const name = `${stored.firstName} ${stored.lastName}`.trim() || admin.fullName?.trim() || admin.email

  function toggle(id: TeamPageId) {
    setPages((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  function toggleGroup(ids: TeamPageId[]) {
    const allOn = ids.every((id) => pages.includes(id))
    setPages((current) => (allOn ? current.filter((id) => !ids.includes(id)) : [...new Set([...current, ...ids])]))
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(admin, pages)
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('team.permissionsTitle')}</DialogTitle>
        <DialogDescription>{name}</DialogDescription>
      </DialogHeader>
      <p className="text-[13px] leading-5 text-[#616161] dark:text-white/60">{t('team.permissionsLead')}</p>
      <Button type="button" variant="outline" onClick={() => setPages(defaultPages(stored.role))}>
        {t('team.applyDefaults')}
      </Button>
      {TEAM_GROUPS.map((group) => {
        const ids = group.pages.map((page) => page.id)
        const selected = ids.filter((id) => pages.includes(id)).length
        const allOn = selected === ids.length
        return (
          <fieldset key={group.id} className="rounded-lg border border-[#e3e3e3] p-3 dark:border-white/10">
            <legend className="px-1 text-[13px] font-semibold">
              {t(group.key)}
              <span className="ms-2 rounded-full border border-[#e3e3e3] px-1.5 py-0.5 text-[11px] font-semibold text-[#616161]">
                {selected}/{group.pages.length}
              </span>
            </legend>
            <div className="mt-2 flex justify-end">
              <Button type="button" variant="outline" size="xs" onClick={() => toggleGroup(ids)}>
                {t(allOn ? 'team.rolesClear' : 'team.rolesSelectAll')}
              </Button>
            </div>
            <div className="mt-2 space-y-2">
              {group.pages.map((page) => (
                <label key={page.id} className="flex items-center gap-2 text-[13px]">
                  <input type="checkbox" checked={pages.includes(page.id)} onChange={() => toggle(page.id)} />
                  {t(page.key as MessageKey)}
                </label>
              ))}
            </div>
          </fieldset>
        )
      })}
      <DialogFooter>
        <Button type="submit">{t('team.savePermissions')}</Button>
      </DialogFooter>
    </form>
  )
}
