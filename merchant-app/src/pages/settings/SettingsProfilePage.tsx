import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Eye, EyeOff, Trash2 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Dialog } from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { APP_LOCALE_OPTIONS, persistUserLocale, type AppLocale } from '@/lib/locale-preferences'
import {
  changeAccountPassword,
  invalidateAccountQuery,
  leaveWorkspace,
  requestEmailChange,
  transferOwnership,
  updateAccountProfile,
  updateAvatar,
} from '@/lib/me-api'
import { useAccountQuery } from '@/lib/me-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { fetchSettingsUsers, type SettingsUserRow } from '@/lib/team-api'
import { cn } from '@/lib/utils'
import {
  SettingsActionRow,
  SettingsDangerCard,
  SettingsDirtyBar,
  SettingsField,
  SettingsFieldGrid,
  SettingsKv,
  SettingsKvGrid,
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
  SettingsPageSkeleton,
  SettingsSection,
  SettingsSections,
  SettingsToast,
  sx,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'
import { Button, IconButton } from '@/components/ui/button'

const PHONE_RE = /^(\+216|00216)?\s*([24579]\d{7})$/

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function passwordScore(pw: string): number {
  let score = 0
  if (pw.length >= 10) score += 1
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1
  if (/\d/.test(pw)) score += 1
  if (/[^A-Za-z0-9]/.test(pw)) score += 1
  return score
}

export function SettingsProfilePage() {
  const { t, formatDate } = useI18n()
  const { token, logout, refreshUser } = useAuth()
  const queryScope = useQueryScope()
  const accountQ = useAccountQuery(token, queryScope)
  const navigate = useNavigate()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const account = accountQ.data ?? null
  const loadError =
    accountQ.isError
      ? accountQ.error instanceof Error
        ? accountQ.error.message
        : String(accountQ.error)
      : null

  // Profil
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [locale, setLocale] = useState<AppLocale>('fr')
  const [initial, setInitial] = useState<{ fullName: string; phone: string; jobTitle: string; locale: AppLocale } | null>(null)
  const [phoneError, setPhoneError] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // E-mail
  const [emailModalOpen, setEmailModalOpen] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [emailPassword, setEmailPassword] = useState('')
  const [emailBusy, setEmailBusy] = useState(false)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null)

  // Mot de passe
  const [pwCurrent, setPwCurrent] = useState('')
  const [pwNew, setPwNew] = useState('')
  const [pwConfirm, setPwConfirm] = useState('')
  const [keepSession, setKeepSession] = useState(true)
  const [pwBusy, setPwBusy] = useState(false)
  const [pwError, setPwError] = useState<string | null>(null)
  const [pwOpen, setPwOpen] = useState(false)
  const [pwShowCurrent, setPwShowCurrent] = useState(false)
  const [pwShowNew, setPwShowNew] = useState(false)
  const [pwShowConfirm, setPwShowConfirm] = useState(false)

  // Zone sensible
  const [leaveConfirming, setLeaveConfirming] = useState(false)
  const [leaveBusy, setLeaveBusy] = useState(false)
  const [leaveError, setLeaveError] = useState<string | null>(null)
  const [members, setMembers] = useState<SettingsUserRow[]>([])
  const [transferTarget, setTransferTarget] = useState('')
  const [transferBusy, setTransferBusy] = useState(false)

  const accountSyncedRef = useRef<string | null>(null)
  useEffect(() => {
    if (!account) return
    const syncKey = `${account.id}:${account.email}:${account.fullName}:${account.phone}:${account.jobTitle}:${account.locale}`
    if (accountSyncedRef.current === syncKey) return
    accountSyncedRef.current = syncKey
    const init = {
      fullName: account.fullName ?? '',
      phone: account.phone ?? '',
      jobTitle: account.jobTitle ?? '',
      locale: (['fr', 'en', 'ar'].includes(account.locale) ? account.locale : 'fr') as AppLocale,
    }
    setFullName(init.fullName)
    setPhone(init.phone)
    setJobTitle(init.jobTitle)
    setLocale(init.locale)
    setInitial(init)
  }, [account])

  const bumpAccount = useCallback(async () => {
    if (queryScope) await invalidateAccountQuery(queryScope)
    await accountQ.refetch()
  }, [accountQ, queryScope])

  const dirty = useMemo(() => {
    if (!initial) return false
    return (
      fullName !== initial.fullName ||
      phone !== initial.phone ||
      jobTitle !== initial.jobTitle ||
      locale !== initial.locale
    )
  }, [initial, fullName, phone, jobTitle, locale])
  useUnsavedGuard(dirty)

  const saveProfile = async () => {
    if (!token) return
    if (phone.trim() && !PHONE_RE.test(phone.trim())) {
      setPhoneError(true)
      return
    }
    setPhoneError(false)
    setSavingProfile(true)
    try {
      const acc = await updateAccountProfile(token, {
        fullName: fullName.trim(),
        phone: phone.trim(),
        jobTitle: jobTitle.trim(),
      })
      if (locale !== initial?.locale) {
        await persistUserLocale(token, locale)
      }
      setInitial({
        fullName: acc.fullName ?? '',
        phone: acc.phone ?? '',
        jobTitle: acc.jobTitle ?? '',
        locale,
      })
      await bumpAccount()
      await refreshUser()
      showSuccess(t('settings.account.saved'))
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setSavingProfile(false)
    }
  }

  const onAvatarFile = async (file: File | null) => {
    if (!file || !token) return
    setAvatarBusy(true)
    try {
      const dataUrl = await fileToSquareDataUrl(file, 256)
      await updateAvatar(token, dataUrl)
      await bumpAccount()
      await refreshUser()
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setAvatarBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const removeAvatar = async () => {
    if (!token) return
    setAvatarBusy(true)
    try {
      await updateAvatar(token, null)
      await bumpAccount()
      await refreshUser()
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setAvatarBusy(false)
    }
  }

  const submitEmailChange = async () => {
    if (!token) return
    setEmailBusy(true)
    setEmailError(null)
    try {
      const res = await requestEmailChange(token, newEmail.trim(), emailPassword)
      setEmailSentTo(res.pendingEmail)
      await bumpAccount()
      setEmailModalOpen(false)
      setEmailPassword('')
      setNewEmail('')
    } catch (e) {
      setEmailError(e instanceof Error ? e.message : String(e))
    } finally {
      setEmailBusy(false)
    }
  }

  const pwScore = passwordScore(pwNew)
  const pwRules = [
    { ok: pwNew.length >= 10, label: t('settings.account.pwRuleLength') },
    { ok: /[a-z]/.test(pwNew) && /[A-Z]/.test(pwNew), label: t('settings.account.pwRuleCase') },
    { ok: /\d/.test(pwNew), label: t('settings.account.pwRuleDigit') },
    { ok: pwNew.length > 0 && pwNew !== pwCurrent, label: t('settings.account.pwRuleDiff') },
  ]
  const pwValid = pwRules.every((r) => r.ok) && pwConfirm === pwNew && pwCurrent.length > 0

  const submitPassword = async () => {
    if (!token || !pwValid) return
    setPwBusy(true)
    setPwError(null)
    try {
      const res = await changeAccountPassword(token, {
        currentPassword: pwCurrent,
        newPassword: pwNew,
        keepCurrentSession: keepSession,
      })
      setPwCurrent('')
      setPwNew('')
      setPwConfirm('')
      setPwOpen(false)
      setPwShowCurrent(false)
      setPwShowNew(false)
      setPwShowConfirm(false)
      showSuccess(t('settings.account.passwordChanged', { count: res.revokedSessions }))
      if (!keepSession) {
        logout()
        navigate('/login')
      }
    } catch (e) {
      setPwError(e instanceof Error ? e.message : String(e))
    } finally {
      setPwBusy(false)
    }
  }

  const doLeave = async () => {
    if (!token) return
    setLeaveBusy(true)
    setLeaveError(null)
    try {
      await leaveWorkspace(token)
      showSuccess(t('settings.account.left'))
      logout()
      navigate('/login')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setLeaveError(msg)
      if (account?.membershipRole === 'OWNER') {
        // Dernier propriétaire : proposer le transfert.
        try {
          const data = await fetchSettingsUsers(token)
          setMembers(data.members.filter((m) => m.user.id !== account.id && !m.disabledAt))
        } catch {
          /* ignore */
        }
      }
    } finally {
      setLeaveBusy(false)
    }
  }

  const doTransfer = async () => {
    if (!token || !transferTarget) return
    setTransferBusy(true)
    try {
      await transferOwnership(token, transferTarget)
      showSuccess(t('settings.account.transferDone'))
      await bumpAccount()
      setLeaveError(null)
    } catch (e) {
      setLeaveError(e instanceof Error ? e.message : String(e))
    } finally {
      setTransferBusy(false)
    }
  }

  if (!account) {
    return loadError ? (
      <div className={sx.page}>
        <p className="text-body-md text-red-600 dark:text-red-400">{loadError}</p>
      </div>
    ) : (
      <SettingsPageSkeleton withHeader={false} />
    )
  }

  const roleKey =
    account.membershipRole === 'OWNER'
      ? 'settings.account.roleOwner'
      : account.membershipRole === 'TENANT_ADMIN'
        ? 'settings.account.roleAdmin'
        : account.membershipRole === 'COURIER'
          ? 'settings.account.roleCourier'
          : 'settings.account.roleAgent'

  return (
    <div className={sx.page}>
      <SettingsToast message={toast?.message ?? ''} tone={toast?.tone} onDismiss={dismiss} />

      <SettingsSections>
        <SettingsSection span="2" title={t('settings.account.profileTitle')} tip={t('settings.account.profileDesc')}>
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex shrink-0 flex-col items-center gap-1.5">
              {account.avatarDataUrl ? (
                <img
                  src={account.avatarDataUrl}
                  alt=""
                  className="size-14 shrink-0 rounded-[14px] object-cover"
                />
              ) : (
                <div
                  aria-hidden
                  className="flex size-14 shrink-0 items-center justify-center rounded-[14px] bg-neutral-900 text-heading-sm font-semibold text-white dark:bg-neutral-100 dark:text-neutral-900"
                >
                  {initialsOf(account.fullName || account.email)}
                </div>
              )}
              <button
                type="button"
                className="text-settings-help text-[#777] hover:text-neutral-900 dark:hover:text-neutral-100"
                disabled={avatarBusy}
                onClick={() => fileRef.current?.click()}
              >
                {t('settings.account.avatarChange')}
              </button>
              {account.avatarDataUrl ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-settings-help text-[#777] hover:text-neutral-900 dark:hover:text-neutral-100"
                  disabled={avatarBusy}
                  onClick={() => void removeAvatar()}
                >
                  <Trash2 className="size-3" />
                  {t('settings.account.avatarRemove')}
                </button>
              ) : null}
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void onAvatarFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="min-w-0 flex-1">
              <SettingsFieldGrid>
                <SettingsField label={t('settings.account.fullName')}>
                  <input
                    className={sx.control}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    autoComplete="name"
                  />
                </SettingsField>
                <SettingsField label={t('settings.account.phone')} tip={t('settings.account.phoneHelp')}>
                  <input
                    className={cn(sx.control, sx.fieldPhone, phoneError && 'border-red-400')}
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value)
                      setPhoneError(false)
                    }}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+216 98 123 456"
                  />
                  {phoneError ? (
                    <p className="mt-1 text-label-sm text-red-600 dark:text-red-400">{t('settings.account.phoneHelp')}</p>
                  ) : null}
                </SettingsField>
                <SettingsField label={t('settings.account.jobTitle')}>
                  <input
                    className={sx.control}
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    autoComplete="organization-title"
                  />
                </SettingsField>
                <SettingsField label={t('settings.account.language')}>
                  <select
                    className={cn(sx.control, sx.fieldSelect)}
                    value={locale}
                    onChange={(e) => setLocale(e.target.value as AppLocale)}
                  >
                    {APP_LOCALE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </SettingsField>
              </SettingsFieldGrid>
            </div>
          </div>
        </SettingsSection>

        <SettingsSection span="1" title={t('settings.account.loginTitle')} tip={t('settings.account.loginDesc')}>
          <SettingsActionRow
            label={t('settings.account.emailTitle')}
            action={
              <Button
                variant="secondary"
                type="button"
                size="sm"
                onClick={() => {
                  setEmailModalOpen(true)
                  setEmailError(null)
                }}
              >
                {t('settings.account.changeEmail')}
              </Button>
            }
          >
            <span className="inline-flex flex-wrap items-center gap-2">
              {account.email}
              {account.pendingEmail ? (
                <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-settings-label text-amber-900 dark:bg-amber-500/20 dark:text-amber-100">
                  {t('settings.account.emailPendingBadge')}
                </span>
              ) : (
                <span className="inline-flex rounded-full bg-[#DCFCE7] px-2 py-0.5 text-settings-label text-[#166534] dark:bg-emerald-500/20 dark:text-emerald-100">
                  {t('settings.account.emailVerified')}
                </span>
              )}
            </span>
          </SettingsActionRow>
          {emailSentTo ? (
            <p className="text-body-md text-emerald-700 dark:text-emerald-300">
              {t('settings.account.emailPending', { email: emailSentTo })}
            </p>
          ) : null}
          <div className="h-px bg-[#f0f0f2] dark:bg-neutral-800" />
          {!pwOpen ? (
            <>
              <SettingsActionRow
                label={t('settings.account.passwordTitle')}
                action={
                  <Button variant="secondary" type="button" size="sm" onClick={() => setPwOpen(true)}>
                    {t('settings.account.changePasswordShort')}
                  </Button>
                }
              >
                ••••••••
              </SettingsActionRow>
              <p className="text-settings-help text-[#777] dark:text-neutral-400">{t('settings.account.passwordDesc')}</p>
            </>
          ) : (
            <div className={cn('flex flex-col gap-4', sx.fieldPassword)}>
              <SettingsField label={t('settings.account.currentPassword')}>
                <PasswordInput
                  value={pwCurrent}
                  onChange={setPwCurrent}
                  revealed={pwShowCurrent}
                  onToggle={() => setPwShowCurrent((v) => !v)}
                  autoComplete="current-password"
                  showLabel={t('auth.password.show')}
                  hideLabel={t('auth.password.hide')}
                />
              </SettingsField>
              <SettingsField label={t('settings.account.newPassword')}>
                <PasswordInput
                  value={pwNew}
                  onChange={setPwNew}
                  revealed={pwShowNew}
                  onToggle={() => setPwShowNew((v) => !v)}
                  autoComplete="new-password"
                  showLabel={t('auth.password.show')}
                  hideLabel={t('auth.password.hide')}
                />
                {pwNew ? (
                  <div className="mt-2">
                    <div className="flex gap-1" aria-hidden>
                      {[0, 1, 2, 3].map((i) => (
                        <span
                          key={i}
                          className={cn(
                            'h-1.5 flex-1 rounded-full',
                            i < pwScore
                              ? pwScore <= 1
                                ? 'bg-red-500'
                                : pwScore === 2
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              : 'bg-neutral-200 dark:bg-neutral-700',
                          )}
                        />
                      ))}
                    </div>
                    <p className="mt-1 text-label-sm text-neutral-500 dark:text-neutral-400">
                      {pwScore <= 1
                        ? t('settings.account.pwWeak')
                        : pwScore === 2
                          ? t('settings.account.pwMedium')
                          : t('settings.account.pwStrong')}
                    </p>
                    <ul className="mt-2 space-y-1">
                      {pwRules.map((r) => (
                        <li
                          key={r.label}
                          className={cn(
                            'flex items-center gap-1.5 text-label-sm',
                            r.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500 dark:text-neutral-400',
                          )}
                        >
                          <Check className={cn('size-3.5', !r.ok && 'opacity-30')} />
                          {r.label}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </SettingsField>
              <SettingsField label={t('settings.account.confirmPassword')}>
                <PasswordInput
                  value={pwConfirm}
                  onChange={setPwConfirm}
                  revealed={pwShowConfirm}
                  onToggle={() => setPwShowConfirm((v) => !v)}
                  autoComplete="new-password"
                  showLabel={t('auth.password.show')}
                  hideLabel={t('auth.password.hide')}
                />
                {pwConfirm && pwConfirm !== pwNew ? (
                  <p className="mt-1 text-label-sm text-red-600 dark:text-red-400">{t('settings.account.pwMismatch')}</p>
                ) : null}
              </SettingsField>
              <label className="flex cursor-pointer items-center gap-2 text-label text-neutral-800 dark:text-neutral-100">
                <input
                  type="checkbox"
                  checked={keepSession}
                  onChange={(e) => setKeepSession(e.target.checked)}
                  className="size-4 rounded"
                />
                {t('settings.account.keepSession')}
              </label>
              {pwError ? <p className="text-label-sm text-red-600 dark:text-red-400">{pwError}</p> : null}
              <div className="flex gap-2">
                <Button
                  type="button"
                  disabled={pwBusy || !pwValid}
                  onClick={() => void submitPassword()}
                  loading={pwBusy}
                >
                  {t('common.save')}
                </Button>
                <Button
                  variant="secondary"
                  type="button"
                  disabled={pwBusy}
                  onClick={() => {
                    setPwOpen(false)
                    setPwCurrent('')
                    setPwNew('')
                    setPwConfirm('')
                    setPwError(null)
                    setPwShowCurrent(false)
                    setPwShowNew(false)
                    setPwShowConfirm(false)
                  }}
                >
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          )}
        </SettingsSection>

        <SettingsSection span="1" title={t('settings.account.roleTitle')} tip={t('settings.account.roleDesc')}>
          <SettingsKvGrid>
            <SettingsKv label={t('settings.account.roleLabel')}>
              <span className="inline-flex items-center rounded-full bg-[#f1f1f3] px-2.5 py-1 text-settings-label text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100">
                {t(roleKey)}
              </span>
            </SettingsKv>
            <SettingsKv label={t('settings.account.status')}>
              <span
                className={cn(
                  'inline-flex items-center rounded-full px-2.5 py-1 text-settings-label',
                  account.status === 'ACTIVE'
                    ? 'bg-[#DCFCE7] text-[#166534] dark:bg-emerald-500/20 dark:text-emerald-100'
                    : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
                )}
              >
                {account.status === 'ACTIVE'
                  ? t('settings.account.statusActive')
                  : t('settings.account.statusDisabled')}
              </span>
            </SettingsKv>
            <SettingsKv label={t('settings.account.teams')} muted={account.teams.length === 0}>
              {account.teams.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {account.teams.map((team) => (
                    <span
                      key={team.id}
                      className="inline-flex items-center rounded-full bg-[#f1f1f3] px-2.5 py-1 text-settings-label text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100"
                    >
                      {team.name}
                    </span>
                  ))}
                </div>
              ) : (
                t('settings.account.noTeam')
              )}
            </SettingsKv>
            <SettingsKv label={t('settings.account.memberSince')}>
              {formatDate(account.memberSince ?? account.accountCreatedAt)}
            </SettingsKv>
            {account.tenantName ? (
              <SettingsKv label={t('settings.account.workspace')}>{account.tenantName}</SettingsKv>
            ) : null}
          </SettingsKvGrid>
        </SettingsSection>

        <SettingsDangerCard
          title={t('settings.account.leave')}
          description={t('settings.account.leaveHelp')}
          action={
            !leaveConfirming ? (
              <button
                type="button"
                className="inline-flex h-8 items-center justify-center rounded-[8px] border border-[#F5C2C2] px-3 text-button font-semibold text-[#B91C1C] hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-950/40"
                onClick={() => setLeaveConfirming(true)}
              >
                {t('settings.account.leave')}
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="destructive" type="button" loading={leaveBusy} onClick={() => void doLeave()}>
                  {t('settings.account.leave')}
                </Button>
                <button type="button" className={sx.btnSecondary} onClick={() => setLeaveConfirming(false)}>
                  {t('common.cancel')}
                </button>
              </div>
            )
          }
        >
          {leaveConfirming || leaveError || (account.membershipRole === 'OWNER' && members.length > 0) ? (
            <>
          {leaveConfirming ? (
            <p className="text-body-md text-red-700 dark:text-red-300">{t('settings.account.leaveConfirm')}</p>
          ) : null}
          {leaveError ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-body-md text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
              {leaveError}
            </div>
          ) : null}
          {account.membershipRole === 'OWNER' && members.length > 0 ? (
            <div className="space-y-2">
              <p className={sx.help}>{t('settings.account.transferHelp')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className={sx.control + ' max-w-xs'}
                  value={transferTarget}
                  onChange={(e) => setTransferTarget(e.target.value)}
                  aria-label={t('settings.account.transferTo')}
                >
                  <option value="">{t('settings.account.transferTo')}</option>
                  {members.map((m) => (
                    <option key={m.user.id} value={m.user.id}>
                      {m.user.fullName || m.user.email}
                    </option>
                  ))}
                </select>
                <Button
                  variant="secondary"
                  type="button"
                  disabled={transferBusy || !transferTarget}
                  onClick={() => void doTransfer()}
                  loading={transferBusy}
                >
                  {t('settings.account.transfer')}
                </Button>
              </div>
            </div>
          ) : null}
            </>
          ) : null}
        </SettingsDangerCard>
      </SettingsSections>

      <Dialog
        open={emailModalOpen}
        onOpenChange={(open) => {
          setEmailModalOpen(open)
          if (!open) {
            setEmailError(null)
            setEmailPassword('')
            setNewEmail('')
          }
        }}
      >
        <SettingsModalContent size="sm">
          <SettingsModalHeader title={t('settings.account.emailTitle')} description={t('settings.account.emailDesc')} />
          <SettingsModalBody>
            <div className="flex flex-col gap-4">
              <SettingsField label={t('settings.account.newEmail')}>
                <input
                  className={sx.control}
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  autoComplete="email"
                />
              </SettingsField>
              <SettingsField label={t('settings.account.currentPassword')}>
                <input
                  className={sx.control}
                  type="password"
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </SettingsField>
              {emailError ? (
                <p className="text-label-sm text-red-600 dark:text-red-400">{emailError}</p>
              ) : null}
            </div>
          </SettingsModalBody>
          <SettingsModalFooter>
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                setEmailModalOpen(false)
                setEmailError(null)
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={emailBusy || !newEmail.trim() || !emailPassword}
              onClick={() => void submitEmailChange()}
              loading={emailBusy}
            >
              {t('settings.account.sendVerification')}
            </Button>
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>

      <SettingsDirtyBar
        dirty={dirty}
        saving={savingProfile}
        onCancel={() => {
          if (!initial) return
          setFullName(initial.fullName)
          setPhone(initial.phone)
          setJobTitle(initial.jobTitle)
          setLocale(initial.locale)
          setPhoneError(false)
        }}
        onSave={() => void saveProfile()}
      />
    </div>
  )
}

function PasswordInput({
  value,
  onChange,
  revealed,
  onToggle,
  autoComplete,
  showLabel,
  hideLabel,
}: {
  value: string
  onChange: (v: string) => void
  revealed: boolean
  onToggle: () => void
  autoComplete: string
  showLabel: string
  hideLabel: string
}) {
  return (
    <div className="relative">
      <input
        className={cn(sx.control, 'pe-10')}
        type={revealed ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
      />
      <IconButton
        type="button"
        icon={revealed ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
        label={revealed ? hideLabel : showLabel}
        variant="ghost"
        size="icon"
        className="absolute end-1 top-1/2 -translate-y-1/2"
        onClick={onToggle}
        aria-pressed={revealed}
      />
    </div>
  )
}

function fileToSquareDataUrl(file: File, size: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const side = Math.min(img.naturalWidth, img.naturalHeight)
        const sx0 = (img.naturalWidth - side) / 2
        const sy0 = (img.naturalHeight - side) / 2
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas unavailable')
        ctx.drawImage(img, sx0, sy0, side, side, 0, 0, size, size)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)))
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Image illisible'))
    }
    img.src = url
  })
}
