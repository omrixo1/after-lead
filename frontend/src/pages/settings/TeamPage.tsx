import { useEffect, useState } from 'react'
import { Loader2, UserPlus } from 'lucide-react'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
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
  disableTeamMember,
  enableTeamMember,
  fetchTeam,
  inviteTeamMember,
  revokeTeamInvitation,
  updateTeamRole,
  type TeamInvitation,
  type TeamMember,
} from '@/lib/team-api'
import { useI18n } from '@/lib/i18n'

const ROLES: MembershipRole[] = ['OWNER', 'TENANT_ADMIN', 'AGENT']

export function TeamPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const manage = canManageTeam(user)
  const [members, setMembers] = useState<TeamMember[]>([])
  const [invitations, setInvitations] = useState<TeamInvitation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<MembershipRole>('AGENT')
  const [busy, setBusy] = useState(false)
  const [inviteLink, setInviteLink] = useState<string | null>(null)

  async function reload() {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetchTeam(token)
      setMembers(res.members)
      setInvitations(res.invitations)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const invitableRoles: MembershipRole[] =
    user?.membershipRole === 'OWNER' ? ROLES : ROLES.filter((r) => r !== 'OWNER')

  async function onInvite() {
    if (!token) return
    setBusy(true)
    setError(null)
    try {
      const res = await inviteTeamMember(token, { email: email.trim(), role })
      setInviteLink(res.inviteLink)
      setEmail('')
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  if (!manage) {
    return (
      <div className="mx-auto max-w-lg space-y-2">
        <h1 className="text-xl font-semibold tracking-tight">{t('team.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('team.lead')}</p>
        <p className="text-sm text-destructive">Accès réservé au propriétaire ou admin de l’espace.</p>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t('team.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('team.lead')}</p>
        </div>
        <Button type="button" onClick={() => { setInviteOpen(true); setInviteLink(null) }}>
          <UserPlus className="size-4" />
          {t('team.add')}
        </Button>
      </div>

      {error ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-16 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : (
        <>
          <section className="space-y-2">
            <h2 className="text-sm font-medium text-muted-foreground">
              {t('team.count').replace('{count}', String(members.length))}
            </h2>
            <div className="overflow-hidden rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-2">{t('settings.email')}</th>
                    <th className="px-3 py-2">Rôle</th>
                    <th className="px-3 py-2">{t('settings.status')}</th>
                    <th className="px-3 py-2 text-end">{t('orders.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {members.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-10 text-center text-muted-foreground">
                        {t('team.empty')}
                      </td>
                    </tr>
                  ) : (
                    members.map((m) => {
                      const isSelf = m.user.id === user?.id
                      return (
                        <tr key={m.id} className="border-b border-border last:border-0">
                          <td className="px-3 py-2.5">
                            <div className="font-medium">{m.user.fullName || m.user.email}</div>
                            <div className="text-xs text-muted-foreground">{m.user.email}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              className="h-8 rounded-md border border-border bg-background px-2 text-sm"
                              value={m.role}
                              disabled={busy || isSelf}
                              onChange={(e) => {
                                setBusy(true)
                                updateTeamRole(token!, m.id, e.target.value as MembershipRole)
                                  .then(() => reload())
                                  .catch((err: Error) => setError(err.message))
                                  .finally(() => setBusy(false))
                              }}
                            >
                              {(user?.membershipRole === 'OWNER'
                                ? ROLES
                                : ROLES.filter((r) => r !== 'OWNER')
                              ).map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2.5">
                            {m.disabledAt ? 'Désactivé' : m.user.status}
                          </td>
                          <td className="px-3 py-2.5 text-end">
                            {!isSelf ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => {
                                  setBusy(true)
                                  const op = m.disabledAt
                                    ? enableTeamMember(token!, m.id)
                                    : disableTeamMember(token!, m.id)
                                  op.then(() => reload())
                                    .catch((err: Error) => setError(err.message))
                                    .finally(() => setBusy(false))
                                }}
                              >
                                {m.disabledAt ? 'Activer' : 'Désactiver'}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">Vous</span>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {invitations.length > 0 ? (
            <section className="space-y-2">
              <h2 className="text-sm font-medium text-muted-foreground">{t('team.inviteTab')}</h2>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {invitations.map((inv) => (
                  <li key={inv.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                    <div>
                      <div className="font-medium">{inv.email}</div>
                      <div className="text-xs text-muted-foreground">
                        {inv.role} · expire {new Date(inv.expiresAt).toLocaleString()}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setBusy(true)
                        revokeTeamInvitation(token!, inv.id)
                          .then(() => reload())
                          .catch((err: Error) => setError(err.message))
                          .finally(() => setBusy(false))
                      }}
                    >
                      Révoquer
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('team.add')}</DialogTitle>
            <DialogDescription>{t('team.inviteLead')}</DialogDescription>
          </DialogHeader>
          {inviteLink ? (
            <div className="space-y-2 text-sm">
              <p>Invitation créée. Lien à partager :</p>
              <code className="block break-all rounded-md bg-muted p-2 text-xs">{inviteLink}</code>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block space-y-1 text-sm">
                <span>{t('settings.email')}</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-9 w-full rounded-md border border-border bg-background px-3"
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Rôle</span>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as MembershipRole)}
                  className="h-9 w-full rounded-md border border-border bg-background px-2"
                >
                  {invitableRoles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
              Fermer
            </Button>
            {!inviteLink ? (
              <Button type="button" disabled={busy || !email.trim()} onClick={() => void onInvite()}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                {t('team.send')}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
