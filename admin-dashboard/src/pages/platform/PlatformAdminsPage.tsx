import { Ellipsis, Plus, Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { hasPlatformPermission, isSuperPlatformAdmin } from '@/auth/access'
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
import { ApiError } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import {
  PLATFORM_PERMISSIONS,
  createPlatformInvitation,
  listPlatformAdmins,
  listPlatformInvitations,
  replacePlatformPermissions,
  revokePlatformInvitation,
  setPlatformAdminEnabled,
  type PlatformAdminRow,
  type PlatformInvitationRow,
} from '@/lib/platform-admin-api'
import { cn } from '@/lib/utils'

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message
  return fallback
}

function initials(name: string, email: string): string {
  const source = name.trim() || email
  const parts = source.split(/[\s@._-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
  return source.slice(0, 2).toUpperCase()
}

export function PlatformAdminsPage() {
  const { token, user } = useAuth()
  const { t, locale } = useI18n()
  const canManage = isSuperPlatformAdmin(user)
  const canRead = hasPlatformPermission(user, 'USERS_READ') || canManage
  const [admins, setAdmins] = useState<PlatformAdminRow[]>([])
  const [invitations, setInvitations] = useState<PlatformInvitationRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [inviteOpen, setInviteOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [perms, setPerms] = useState<PlatformPermission[]>(['USERS_READ'])
  const [permissionsFor, setPermissionsFor] = useState<PlatformAdminRow | null>(null)
  const [editPerms, setEditPerms] = useState<PlatformPermission[]>([])
  const [busy, setBusy] = useState(false)
  const [inviteLink, setInviteLink] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!token) return
    const [adminRows, inviteRows] = await Promise.all([
      listPlatformAdmins(token),
      listPlatformInvitations(token),
    ])
    setAdmins(adminRows)
    setInvitations(inviteRows)
  }, [token])

  useEffect(() => {
    if (!token || !canRead) return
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
  }, [token, reload, t, canRead])

  const needle = query.trim().toLowerCase()
  const visible = admins.filter((admin) => {
    const hay = [admin.fullName, admin.email, admin.platformRole, ...(admin.permissions ?? [])]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return !needle || hay.includes(needle)
  })

  function joined(iso: string) {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return iso
    return date.toLocaleDateString(locale === 'ar' ? 'ar' : locale === 'en' ? 'en-GB' : 'fr-FR')
  }

  if (!canRead) {
    return <p className="p-6 text-sm text-destructive">Permission USERS_READ requise.</p>
  }

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col px-8 pb-16 pt-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold leading-5">{t('nav.admins')}</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">{t('admins.intro')}</p>
        </div>
        {canManage ? (
          <Button
            type="button"
            onClick={() => {
              setInviteOpen(true)
              setInviteLink(null)
              setEmail('')
              setName('')
              setPerms(['USERS_READ'])
            }}
          >
            <Plus className="size-3.5" />
            {t('team.add')}
          </Button>
        ) : null}
      </div>

      <label className="relative mt-4 block">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('team.search')}
          className="h-8 w-full rounded-lg border bg-background ps-8 pe-3 text-[13px]"
        />
      </label>

      {error ? <p className="mt-3 text-[13px] text-destructive">{error}</p> : null}

      <div className="mt-4 overflow-hidden rounded-xl border bg-card">
        {loading ? (
          <div className="h-14 animate-pulse bg-muted" />
        ) : visible.length === 0 ? (
          <p className="px-5 py-4 text-[13px] text-muted-foreground">{t('team.empty')}</p>
        ) : (
          visible.map((admin) => {
            const display = admin.fullName?.trim() || admin.email
            const active = admin.status === 'ACTIVE'
            const self = admin.id === user?.id
            return (
              <div
                key={admin.id}
                className="flex items-center gap-3 border-t px-4 py-3 first:border-t-0"
              >
                <Avatar className="size-9 rounded-full">
                  <AvatarFallback className="rounded-full text-[12px] font-semibold">
                    {initials(display, admin.email)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-[13px] font-semibold">{display}</p>
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium">
                      {admin.platformRole}
                    </span>
                  </div>
                  <p className="truncate text-[12px] text-muted-foreground">{admin.email}</p>
                  <p className="text-[12px] text-muted-foreground">
                    {t('team.joined', { date: joined(admin.createdAt) })}
                    {admin.permissions?.length
                      ? ` · ${admin.permissions.length} perm.`
                      : ''}
                  </p>
                </div>
                <span className="hidden text-[12px] text-muted-foreground sm:inline">
                  {active ? t('status.active') : t('status.disabled')}
                </span>
                {canManage ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label={t('admins.actions')}
                      className="inline-flex size-8 items-center justify-center rounded-lg hover:bg-muted"
                    >
                      <Ellipsis className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {admin.platformRole !== 'SUPER_ADMIN' ? (
                        <DropdownMenuItem
                          onSelect={() => {
                            setPermissionsFor(admin)
                            setEditPerms([...(admin.permissions ?? [])])
                          }}
                        >
                          {t('team.permissions')}
                        </DropdownMenuItem>
                      ) : null}
                      {!self ? (
                        <DropdownMenuItem
                          onSelect={() => {
                            if (!token) return
                            setBusy(true)
                            setPlatformAdminEnabled(token, admin.id, !active)
                              .then(() => reload())
                              .catch((err: unknown) =>
                                setError(errorMessage(err, t('admins.actionFail'))),
                              )
                              .finally(() => setBusy(false))
                          }}
                        >
                          {active ? 'Désactiver' : 'Activer'}
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>
            )
          })
        )}
      </div>

      {invitations.length > 0 ? (
        <div className="mt-4 overflow-hidden rounded-xl border">
          <p className="px-4 py-3 text-[13px] font-semibold">{t('admins.invitations')}</p>
          {invitations.map((invite) => (
            <div key={invite.id} className="flex items-center gap-3 border-t px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium">
                  {invite.fullName?.trim() || invite.email}
                </p>
                <p className="text-[12px] text-muted-foreground">
                  {invite.email} · expire {joined(invite.expiresAt)}
                </p>
              </div>
              {canManage ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    if (!token) return
                    setBusy(true)
                    revokePlatformInvitation(token, invite.id)
                      .then(() => reload())
                      .catch((err: unknown) => setError(errorMessage(err, t('admins.actionFail'))))
                      .finally(() => setBusy(false))
                  }}
                >
                  Révoquer
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('team.add')}</DialogTitle>
            <DialogDescription>{t('admins.intro')}</DialogDescription>
          </DialogHeader>
          {inviteLink ? (
            <code className="block break-all rounded-md bg-muted p-2 text-xs">{inviteLink}</code>
          ) : (
            <div className="space-y-3">
              <label className="block space-y-1 text-sm">
                <span>{t('settings.name')}</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 w-full rounded-md border px-3"
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>{t('settings.email')}</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-9 w-full rounded-md border px-3"
                />
              </label>
              <fieldset className="space-y-1">
                <legend className="text-sm font-medium">{t('team.permissions')}</legend>
                {PLATFORM_PERMISSIONS.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={perms.includes(p.id)}
                      onChange={(e) => {
                        setPerms((prev) =>
                          e.target.checked
                            ? [...prev, p.id]
                            : prev.filter((x) => x !== p.id),
                        )
                      }}
                    />
                    {p.label}
                  </label>
                ))}
              </fieldset>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
              Fermer
            </Button>
            {!inviteLink ? (
              <Button
                type="button"
                disabled={busy || !email.trim() || !name.trim()}
                onClick={() => {
                  if (!token) return
                  setBusy(true)
                  createPlatformInvitation(token, {
                    email: email.trim(),
                    name: name.trim(),
                    permissions: perms,
                  })
                    .then((res) => {
                      setInviteLink(res.inviteLink)
                      return reload()
                    })
                    .catch((err: unknown) => setError(errorMessage(err, t('admins.actionFail'))))
                    .finally(() => setBusy(false))
                }}
              >
                {t('team.send')}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(permissionsFor)} onOpenChange={(o) => !o && setPermissionsFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('team.permissionsTitle')}</DialogTitle>
            <DialogDescription>{permissionsFor?.email}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            {PLATFORM_PERMISSIONS.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={editPerms.includes(p.id)}
                  onChange={(e) => {
                    setEditPerms((prev) =>
                      e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id),
                    )
                  }}
                />
                <span className={cn(!editPerms.includes(p.id) && 'text-muted-foreground')}>
                  {p.label}
                </span>
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPermissionsFor(null)}>
              Fermer
            </Button>
            <Button
              type="button"
              disabled={busy || !permissionsFor || !token}
              onClick={() => {
                if (!token || !permissionsFor) return
                setBusy(true)
                replacePlatformPermissions(token, permissionsFor.id, editPerms)
                  .then(() => {
                    setPermissionsFor(null)
                    return reload()
                  })
                  .catch((err: unknown) => setError(errorMessage(err, t('admins.actionFail'))))
                  .finally(() => setBusy(false))
              }}
            >
              {t('team.savePermissions')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
