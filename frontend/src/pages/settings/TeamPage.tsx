import { useEffect, useState } from 'react'
import { Check, Copy, Loader2, UserPlus } from 'lucide-react'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import { Dialog } from '@/components/ui/dialog'
import { setMemberDailyGoal } from '@/lib/confirmation-api'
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
import { cn } from '@/lib/utils'
import { WorkTeamsSection } from '@/pages/settings/WorkTeamsSection'
import {
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'

const ROLES: MembershipRole[] = ['OWNER', 'TENANT_ADMIN', 'AGENT']

export function TeamPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const manage = canManageTeam(user)
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const [members, setMembers] = useState<TeamMember[]>([])
  const [invitations, setInvitations] = useState<TeamInvitation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<MembershipRole>('AGENT')
  const [busy, setBusy] = useState(false)
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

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
      showSuccess('Invitation créée')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur'
      setError(msg)
      showError(msg)
    } finally {
      setBusy(false)
    }
  }

  if (!manage) {
    return (
      <div className={sx.page}>
        <SettingsPageHeader title={t('team.title')} description={t('team.lead')} />
        <SettingsReadonlyBanner />
      </div>
    )
  }

  if (loading) {
    return <SettingsPageSkeleton variant="team" />
  }

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('team.title')}
        description={t('team.lead')}
        action={
          <button
            type="button"
            className={sx.btnPrimary}
            onClick={() => {
              setInviteOpen(true)
              setInviteLink(null)
            }}
          >
            <UserPlus className="size-4" />
            {t('team.add')}
          </button>
        }
      />

      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : null}

      <>
        <div className="space-y-5">
          <SettingsSection
            title={t('team.count').replace('{count}', String(members.length))}
            description="Rôles, objectifs de confirmation et accès."
          >
            <div className="overflow-x-auto rounded-lg border border-[var(--settings-border,#e5e5e5)]">
              <table className="w-full min-w-[560px] text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--settings-border,#e5e5e5)] bg-[var(--settings-hover,#f5f5f5)] text-left text-[11px] font-medium uppercase tracking-wide text-[var(--settings-nav-group,#737373)]">
                    <th className="px-3 py-2.5">{t('settings.email')}</th>
                    <th className="px-3 py-2.5">Rôle</th>
                    <th className="px-3 py-2.5">Obj. / jour</th>
                    <th className="px-3 py-2.5">{t('settings.status')}</th>
                    <th className="px-3 py-2.5 text-end">{t('orders.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {members.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-3 py-10 text-center text-[var(--settings-body,#525252)]"
                      >
                        {t('team.empty')}
                      </td>
                    </tr>
                  ) : (
                    members.map((m) => {
                      const isSelf = m.user.id === user?.id
                      return (
                        <tr
                          key={m.id}
                          className="border-b border-[var(--settings-border,#e5e5e5)] last:border-0"
                        >
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-[var(--settings-title,#171717)]">
                              {m.user.fullName || m.user.email}
                            </div>
                            <div className="text-[12px] text-[var(--settings-body,#525252)]">
                              {m.user.email}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              className={cn(sx.control, 'h-8 w-auto min-w-[8rem]')}
                              value={m.role}
                              disabled={busy || isSelf}
                              onChange={(e) => {
                                setBusy(true)
                                updateTeamRole(token!, m.id, e.target.value as MembershipRole)
                                  .then(() => reload())
                                  .catch((err: Error) => {
                                    setError(err.message)
                                    showError(err.message)
                                  })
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
                            <input
                              type="number"
                              min={1}
                              max={500}
                              className={cn(sx.control, 'h-8 w-20')}
                              defaultValue={m.dailyConfirmationGoal ?? 50}
                              disabled={busy}
                              onBlur={(e) => {
                                const goal = Number(e.target.value)
                                if (!Number.isFinite(goal) || goal === (m.dailyConfirmationGoal ?? 50))
                                  return
                                setBusy(true)
                                setMemberDailyGoal(token!, m.id, goal)
                                  .then(() => reload())
                                  .catch((err: Error) => {
                                    setError(err.message)
                                    showError(err.message)
                                  })
                                  .finally(() => setBusy(false))
                              }}
                            />
                          </td>
                          <td className="px-3 py-2.5 text-[var(--settings-body,#525252)]">
                            {m.disabledAt ? 'Désactivé' : m.user.status}
                          </td>
                          <td className="px-3 py-2.5 text-end">
                            {!isSelf ? (
                              <button
                                type="button"
                                className={sx.btnSecondary}
                                disabled={busy}
                                onClick={() => {
                                  setBusy(true)
                                  const op = m.disabledAt
                                    ? enableTeamMember(token!, m.id)
                                    : disableTeamMember(token!, m.id)
                                  op.then(() => reload())
                                    .catch((err: Error) => {
                                      setError(err.message)
                                      showError(err.message)
                                    })
                                    .finally(() => setBusy(false))
                                }}
                              >
                                {m.disabledAt ? 'Activer' : 'Désactiver'}
                              </button>
                            ) : (
                              <span className="text-[12px] text-[var(--settings-body,#525252)]">
                                Vous
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </SettingsSection>

          {invitations.length > 0 ? (
            <SettingsSection title={t('team.inviteTab')} description="Invitations en attente.">
              <ul className="divide-y divide-[var(--settings-border,#e5e5e5)]">
                {invitations.map((inv) => (
                  <li
                    key={inv.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
                  >
                    <div>
                      <div className="font-medium text-[var(--settings-title,#171717)]">
                        {inv.email}
                      </div>
                      <div className="text-[12px] text-[var(--settings-body,#525252)]">
                        {inv.role} · expire {new Date(inv.expiresAt).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={sx.btnSecondary}
                      disabled={busy}
                      onClick={() => {
                        setBusy(true)
                        revokeTeamInvitation(token!, inv.id)
                          .then(() => reload())
                          .catch((err: Error) => {
                            setError(err.message)
                            showError(err.message)
                          })
                          .finally(() => setBusy(false))
                      }}
                    >
                      Révoquer
                    </button>
                  </li>
                ))}
              </ul>
            </SettingsSection>
          ) : null}
          <WorkTeamsSection />
        </div>
      </>

      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}

      <Dialog
        open={inviteOpen}
        onOpenChange={(open) => {
          setInviteOpen(open)
          if (!open) {
            setCopied(false)
            setInviteLink(null)
          }
        }}
      >
        <SettingsModalContent size="md">
          <SettingsModalHeader
            icon={
              inviteLink ? (
                <Check className="size-5 text-emerald-600" strokeWidth={2.25} />
              ) : (
                <UserPlus className="size-5" strokeWidth={1.75} />
              )
            }
            title={inviteLink ? 'Invitation prête' : t('team.add')}
            description={
              inviteLink
                ? 'Partagez ce lien avec le collaborateur. Il expire automatiquement.'
                : t('team.inviteLead')
            }
          />
          <SettingsModalBody>
            {inviteLink ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-700 dark:bg-neutral-950">
                  <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-neutral-500">
                    Lien d’invitation
                  </p>
                  <code className="block break-all text-[12px] leading-5 text-neutral-800 dark:text-neutral-200">
                    {inviteLink}
                  </code>
                </div>
                <button
                  type="button"
                  className={sx.btnSecondary}
                  onClick={() => {
                    void navigator.clipboard.writeText(inviteLink).then(() => {
                      setCopied(true)
                      window.setTimeout(() => setCopied(false), 2000)
                    })
                  }}
                >
                  {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                  {copied ? 'Copié' : 'Copier le lien'}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <label className="block">
                  <span className={sx.label}>{t('settings.email')}</span>
                  <input
                    type="email"
                    value={email}
                    placeholder="colleague@example.com"
                    onChange={(e) => setEmail(e.target.value)}
                    className={cn(sx.control, 'mt-1.5')}
                    autoFocus
                  />
                </label>
                <label className="block">
                  <span className={sx.label}>Rôle</span>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as MembershipRole)}
                    className={cn(sx.control, 'mt-1.5')}
                  >
                    {invitableRoles.map((r) => (
                      <option key={r} value={r}>
                        {r === 'OWNER'
                          ? 'Propriétaire'
                          : r === 'TENANT_ADMIN'
                            ? 'Administrateur'
                            : 'Agent'}
                      </option>
                    ))}
                  </select>
                  <p className={sx.help}>
                    Les agents ont un accès lecture seule aux réglages inventaire.
                  </p>
                </label>
              </div>
            )}
          </SettingsModalBody>
          <SettingsModalFooter>
            <button type="button" className={sx.btnSecondary} onClick={() => setInviteOpen(false)}>
              {inviteLink ? 'Fermer' : 'Annuler'}
            </button>
            {!inviteLink ? (
              <button
                type="button"
                className={sx.btnPrimary}
                disabled={busy || !email.trim()}
                onClick={() => void onInvite()}
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                {t('team.send')}
              </button>
            ) : null}
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>
    </div>
  )
}
