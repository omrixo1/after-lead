import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Loader2, Trash2 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { APP_LOCALE_OPTIONS, persistUserLocale, type AppLocale } from '@/lib/locale-preferences'
import {
  changeAccountPassword,
  getAccount,
  leaveWorkspace,
  requestEmailChange,
  transferOwnership,
  updateAccountProfile,
  updateAvatar,
  type AccountView,
} from '@/lib/me-api'
import { fetchSettingsUsers, type SettingsUserRow } from '@/lib/team-api'
import { cn } from '@/lib/utils'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsSection,
  SettingsToast,
  sx,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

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
  const navigate = useNavigate()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [account, setAccount] = useState<AccountView | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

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
  const [emailEditing, setEmailEditing] = useState(false)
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

  // Zone sensible
  const [leaveConfirming, setLeaveConfirming] = useState(false)
  const [leaveBusy, setLeaveBusy] = useState(false)
  const [leaveError, setLeaveError] = useState<string | null>(null)
  const [members, setMembers] = useState<SettingsUserRow[]>([])
  const [transferTarget, setTransferTarget] = useState('')
  const [transferBusy, setTransferBusy] = useState(false)

  const load = useCallback(async () => {
    if (!token) return
    try {
      const acc = await getAccount(token)
      setAccount(acc)
      const init = {
        fullName: acc.fullName ?? '',
        phone: acc.phone ?? '',
        jobTitle: acc.jobTitle ?? '',
        locale: (['fr', 'en', 'ar'].includes(acc.locale) ? acc.locale : 'fr') as AppLocale,
      }
      setFullName(init.fullName)
      setPhone(init.phone)
      setJobTitle(init.jobTitle)
      setLocale(init.locale)
      setInitial(init)
      setLoadError(null)
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e))
    }
  }, [token])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      await load()
      if (cancelled) return
    })()
    return () => {
      cancelled = true
    }
  }, [load])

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
      setAccount(acc)
      setInitial({
        fullName: acc.fullName ?? '',
        phone: acc.phone ?? '',
        jobTitle: acc.jobTitle ?? '',
        locale,
      })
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
      const res = await updateAvatar(token, dataUrl)
      setAccount((a) => (a ? { ...a, avatarDataUrl: res.avatarDataUrl } : a))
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
      setAccount((a) => (a ? { ...a, avatarDataUrl: null } : a))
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
      setAccount((a) => (a ? { ...a, pendingEmail: res.pendingEmail } : a))
      setEmailEditing(false)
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
      await load()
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
        <p className="text-[13px] text-red-600 dark:text-red-400">{loadError}</p>
      </div>
    ) : (
      <SettingsPageSkeleton />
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
      <SettingsPageHeader title={t('settings.account.title')} description={t('settings.account.desc')} />
      <SettingsToast message={toast?.message ?? ''} tone={toast?.tone} onDismiss={dismiss} />

      <div className="mb-5 space-y-5">
        <SettingsSection title={t('settings.account.profileTitle')} description={t('settings.account.profileDesc')}>
          <div className="flex items-center gap-4 py-3">
            {account.avatarDataUrl ? (
              <img
                src={account.avatarDataUrl}
                alt=""
                className="size-16 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div
                aria-hidden
                className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary text-[18px] font-semibold text-primary-foreground"
              >
                {initialsOf(account.fullName || account.email)}
              </div>
            )}
            <div className="min-w-0">
              <div className={sx.label}>{t('settings.account.avatar')}</div>
              <p className={sx.help}>{t('settings.account.avatarHelp')}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={sx.btnSecondary}
                  disabled={avatarBusy}
                  onClick={() => fileRef.current?.click()}
                >
                  {avatarBusy ? <Loader2 className="size-4 animate-spin" /> : null}
                  {t('settings.account.avatarChange')}
                </button>
                {account.avatarDataUrl ? (
                  <button
                    type="button"
                    className={sx.btnSecondary}
                    disabled={avatarBusy}
                    onClick={() => void removeAvatar()}
                  >
                    <Trash2 className="size-4" />
                    {t('settings.account.avatarRemove')}
                  </button>
                ) : null}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void onAvatarFile(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>

          <SettingsField label={t('settings.account.fullName')}>
            <input
              className={sx.control}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              autoComplete="name"
            />
          </SettingsField>
          <SettingsField label={t('settings.account.phone')} help={t('settings.account.phoneHelp')}>
            <input
              className={cn(sx.control, phoneError && 'border-red-400')}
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
              <p className="mt-1 text-[12px] text-red-600 dark:text-red-400">{t('settings.account.phoneHelp')}</p>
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
            <select className={sx.control} value={locale} onChange={(e) => setLocale(e.target.value as AppLocale)}>
              {APP_LOCALE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </SettingsField>
        </SettingsSection>

        <SettingsSection title={t('settings.account.emailTitle')} description={t('settings.account.emailDesc')}>
          <SettingsField label={t('settings.account.currentEmail')}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-medium text-neutral-900 dark:text-neutral-50">{account.email}</span>
              {account.pendingEmail ? (
                <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-500/20 dark:text-amber-100">
                  {t('settings.account.emailPendingBadge')}
                </span>
              ) : null}
              {!emailEditing ? (
                <button type="button" className={sx.btnSecondary} onClick={() => setEmailEditing(true)}>
                  {t('settings.account.changeEmail')}
                </button>
              ) : null}
            </div>
          </SettingsField>
          {emailSentTo ? (
            <p className="py-2 text-[13px] text-emerald-700 dark:text-emerald-300">
              {t('settings.account.emailPending', { email: emailSentTo })}
            </p>
          ) : null}
          {emailEditing ? (
            <>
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
                <p className="py-1 text-[12px] text-red-600 dark:text-red-400">{emailError}</p>
              ) : null}
              <div className="flex gap-2 py-2">
                <button
                  type="button"
                  className={sx.btnPrimary}
                  disabled={emailBusy || !newEmail.trim() || !emailPassword}
                  onClick={() => void submitEmailChange()}
                >
                  {emailBusy ? <Loader2 className="size-4 animate-spin" /> : null}
                  {t('settings.account.sendVerification')}
                </button>
                <button
                  type="button"
                  className={sx.btnSecondary}
                  onClick={() => {
                    setEmailEditing(false)
                    setEmailError(null)
                  }}
                >
                  {t('common.cancel')}
                </button>
              </div>
            </>
          ) : null}
        </SettingsSection>

        <SettingsSection title={t('settings.account.passwordTitle')} description={t('settings.account.passwordDesc')}>
          <SettingsField label={t('settings.account.currentPassword')}>
            <input
              className={sx.control}
              type="password"
              value={pwCurrent}
              onChange={(e) => setPwCurrent(e.target.value)}
              autoComplete="current-password"
            />
          </SettingsField>
          <SettingsField label={t('settings.account.newPassword')}>
            <input
              className={sx.control}
              type="password"
              value={pwNew}
              onChange={(e) => setPwNew(e.target.value)}
              autoComplete="new-password"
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
                <p className="mt-1 text-[12px] text-neutral-500 dark:text-neutral-400">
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
                        'flex items-center gap-1.5 text-[12px]',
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
            <input
              className={sx.control}
              type="password"
              value={pwConfirm}
              onChange={(e) => setPwConfirm(e.target.value)}
              autoComplete="new-password"
            />
            {pwConfirm && pwConfirm !== pwNew ? (
              <p className="mt-1 text-[12px] text-red-600 dark:text-red-400">{t('settings.account.pwMismatch')}</p>
            ) : null}
          </SettingsField>
          <label className="flex cursor-pointer items-center gap-2 py-2 text-[13px] text-neutral-800 dark:text-neutral-100">
            <input
              type="checkbox"
              checked={keepSession}
              onChange={(e) => setKeepSession(e.target.checked)}
              className="size-4 rounded"
            />
            {t('settings.account.keepSession')}
          </label>
          {pwError ? <p className="py-1 text-[12px] text-red-600 dark:text-red-400">{pwError}</p> : null}
          <div className="py-2">
            <button
              type="button"
              className={sx.btnPrimary}
              disabled={pwBusy || !pwValid}
              onClick={() => void submitPassword()}
            >
              {pwBusy ? <Loader2 className="size-4 animate-spin" /> : null}
              {t('settings.account.changePassword')}
            </button>
          </div>
        </SettingsSection>

        <SettingsSection title={t('settings.account.roleTitle')} description={t('settings.account.roleDesc')}>
          <div className="grid gap-x-3 md:grid-cols-2">
            <SettingsField label={t('settings.account.roleLabel')}>
              <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-1 text-[12px] font-medium text-primary">
                {t(roleKey)}
              </span>
            </SettingsField>
            <SettingsField label={t('settings.account.status')}>
              <span
                className={cn(
                  'inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-medium',
                  account.status === 'ACTIVE'
                    ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-100'
                    : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
                )}
              >
                {account.status === 'ACTIVE'
                  ? t('settings.account.statusActive')
                  : t('settings.account.statusDisabled')}
              </span>
            </SettingsField>
            <SettingsField label={t('settings.account.teams')}>
              {account.teams.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {account.teams.map((team) => (
                    <span
                      key={team.id}
                      className="inline-flex items-center rounded-full bg-neutral-100 px-2.5 py-1 text-[12px] font-medium text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100"
                    >
                      {team.name}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-[13px] text-neutral-500 dark:text-neutral-400">{t('settings.account.noTeam')}</span>
              )}
            </SettingsField>
            <SettingsField label={t('settings.account.memberSince')}>
              <span className="text-[14px] text-neutral-900 dark:text-neutral-50">
                {formatDate(account.memberSince ?? account.accountCreatedAt)}
              </span>
            </SettingsField>
            {account.tenantName ? (
              <SettingsField label={t('settings.account.workspace')}>
                <span className="text-[14px] text-neutral-900 dark:text-neutral-50">{account.tenantName}</span>
              </SettingsField>
            ) : null}
          </div>
        </SettingsSection>

        <SettingsSection title={t('settings.account.dangerTitle')} description={t('settings.account.leaveHelp')}>
          {leaveError ? (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
              {leaveError}
            </div>
          ) : null}
          {account.membershipRole === 'OWNER' && members.length > 0 ? (
            <div className="mb-3 space-y-2">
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
                <button
                  type="button"
                  className={sx.btnSecondary}
                  disabled={transferBusy || !transferTarget}
                  onClick={() => void doTransfer()}
                >
                  {transferBusy ? <Loader2 className="size-4 animate-spin" /> : null}
                  {t('settings.account.transfer')}
                </button>
              </div>
            </div>
          ) : null}
          {!leaveConfirming ? (
            <button
              type="button"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-red-300 px-3.5 text-[13px] font-medium text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-950/40"
              onClick={() => setLeaveConfirming(true)}
            >
              {t('settings.account.leave')}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium text-red-700 dark:text-red-300">
                {t('settings.account.leaveConfirm')}
              </span>
              <button
                type="button"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-[13px] font-medium text-white hover:bg-red-700 disabled:opacity-50"
                disabled={leaveBusy}
                onClick={() => void doLeave()}
              >
                {leaveBusy ? <Loader2 className="size-4 animate-spin" /> : null}
                {t('settings.account.leave')}
              </button>
              <button type="button" className={sx.btnSecondary} onClick={() => setLeaveConfirming(false)}>
                {t('common.cancel')}
              </button>
            </div>
          )}
        </SettingsSection>
      </div>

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
