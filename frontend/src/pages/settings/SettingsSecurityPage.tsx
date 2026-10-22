import { useCallback, useEffect, useState } from 'react'
import { Copy, Loader2, ShieldCheck, ShieldOff } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import {
  beginTotpSetup,
  disableTotp,
  enableTotp,
  getLoginHistory,
  getSessions,
  getTotpStatus,
  getWorkspaceSecurity,
  regenerateBackupCodes,
  revokeOtherSessions,
  revokeSession,
  updateWorkspaceSecurity,
  type LoginHistoryRow,
  type SessionRow,
  type TotpStatus,
} from '@/lib/me-api'
import { cn } from '@/lib/utils'
import {
  SettingsField,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsSection,
  SettingsToast,
  SettingsToggleRow,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'

function describeUa(ua: string | null, unknownLabel: string): string {
  if (!ua) return unknownLabel
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Navigateur'
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua)
      ? 'macOS'
      : /Android/.test(ua)
        ? 'Android'
        : /iPhone|iPad/.test(ua)
          ? 'iOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : ''
  return os ? `${browser} · ${os}` : browser
}

export function SettingsSecurityPage() {
  const { t, formatDate } = useI18n()
  const { token, user } = useAuth()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [status, setStatus] = useState<TotpStatus | null>(null)
  const [sessions, setSessions] = useState<SessionRow[] | null>(null)
  const [history, setHistory] = useState<LoginHistoryRow[] | null>(null)
  const [requireAdmin, setRequireAdmin] = useState<boolean | null>(null)

  const [setup, setSetup] = useState<{ secret: string; qrSvg: string } | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null)
  const [disablePw, setDisablePw] = useState('')
  const [disableCode, setDisableCode] = useState('')
  const [disableOpen, setDisableOpen] = useState(false)
  const [regenCode, setRegenCode] = useState('')

  const isOwner = user?.membershipRole === 'OWNER'
  const mustEnroll = Boolean(
    user && (user as { mustEnrollTotp?: boolean }).mustEnrollTotp && status && !status.enabled,
  )

  const load = useCallback(async () => {
    if (!token) return
    try {
      const [s, sess, hist] = await Promise.all([
        getTotpStatus(token),
        getSessions(token),
        getLoginHistory(token),
      ])
      setStatus(s)
      setSessions(sess)
      setHistory(hist)
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    }
    if (isOwner) {
      try {
        const ws = await getWorkspaceSecurity(token)
        setRequireAdmin(ws.requireTwoFactorForAdmins)
      } catch {
        /* ignore */
      }
    }
  }, [token, isOwner, showError])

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

  const startSetup = async () => {
    if (!token) return
    setBusy('begin')
    try {
      const res = await beginTotpSetup(token)
      setSetup({ secret: res.secret, qrSvg: res.qrSvg })
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const confirmEnable = async () => {
    if (!token) return
    setBusy('enable')
    try {
      const res = await enableTotp(token, code.trim())
      setBackupCodes(res.backupCodes)
      setSetup(null)
      setCode('')
      showSuccess(t('settings.security.totpEnabledToast'))
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const doDisable = async () => {
    if (!token) return
    setBusy('disable')
    try {
      await disableTotp(token, disablePw, disableCode.trim())
      setDisableOpen(false)
      setDisablePw('')
      setDisableCode('')
      setBackupCodes(null)
      showSuccess(t('settings.security.totpDisabledToast'))
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const doRegenerate = async () => {
    if (!token) return
    setBusy('regen')
    try {
      const res = await regenerateBackupCodes(token, regenCode.trim())
      setBackupCodes(res.backupCodes)
      setRegenCode('')
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const doRevoke = async (id: string) => {
    if (!token) return
    setBusy(`revoke-${id}`)
    try {
      await revokeSession(token, id)
      setSessions((s) => (s ? s.filter((x) => x.id !== id) : s))
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const doRevokeOthers = async () => {
    if (!token) return
    setBusy('revoke-others')
    try {
      await revokeOtherSessions(token)
      setSessions((s) => (s ? s.filter((x) => x.current) : s))
      showSuccess(t('settings.security.sessionsRevoked'))
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  if (!status) return <SettingsPageSkeleton />

  return (
    <div className={sx.page}>
      <SettingsPageHeader title={t('settings.security.title')} description={t('settings.security.desc')} />
      <SettingsToast message={toast?.message ?? ''} tone={toast?.tone} onDismiss={dismiss} />

      {mustEnroll ? (
        <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
          {t('settings.security.totpRequiredBanner')}
        </div>
      ) : null}

      <div className="space-y-5">
        <SettingsSection title={t('settings.security.totpTitle')} description={t('settings.security.totpDesc')}>
          <div className="flex items-center gap-3 py-3">
            {status.enabled ? (
              <ShieldCheck className="size-5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldOff className="size-5 text-neutral-400" />
            )}
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-medium',
                status.enabled
                  ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-100'
                  : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
              )}
            >
              {status.enabled ? t('settings.security.totpOn') : t('settings.security.totpOff')}
            </span>
            {status.enabled ? (
              <span className="text-[12px] text-neutral-500 dark:text-neutral-400">
                {t('settings.security.totpBackupRemaining', { count: status.backupCodesRemaining })}
              </span>
            ) : null}
            <span className="flex-1" />
            {!status.enabled && !setup ? (
              <button type="button" className={sx.btnPrimary} disabled={busy !== null} onClick={() => void startSetup()}>
                {busy === 'begin' ? <Loader2 className="size-4 animate-spin" /> : null}
                {t('settings.security.totpEnable')}
              </button>
            ) : null}
            {status.enabled && !disableOpen ? (
              <button type="button" className={sx.btnSecondary} onClick={() => setDisableOpen(true)}>
                {t('settings.security.totpDisable')}
              </button>
            ) : null}
          </div>

          {setup ? (
            <div className="space-y-3 py-2">
              <p className="text-[13px] text-neutral-700 dark:text-neutral-200">{t('settings.security.totpStep1')}</p>
              <div
                className="inline-block rounded-lg bg-white p-3 [&_svg]:h-44 [&_svg]:w-44"
                dangerouslySetInnerHTML={{ __html: setup.qrSvg }}
              />
              <SettingsField label={t('settings.security.totpSecret')}>
                <code className="block break-all rounded-lg bg-neutral-100 px-3 py-2 font-mono text-[13px] text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100">
                  {setup.secret}
                </code>
              </SettingsField>
              <SettingsField label={t('settings.security.totpCode')}>
                <input
                  className={sx.control + ' max-w-[180px]'}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={'000000'}
                />
              </SettingsField>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={sx.btnPrimary}
                  disabled={busy !== null || code.trim().length < 6}
                  onClick={() => void confirmEnable()}
                >
                  {busy === 'enable' ? <Loader2 className="size-4 animate-spin" /> : null}
                  {t('settings.security.totpConfirmEnable')}
                </button>
                <button type="button" className={sx.btnSecondary} onClick={() => setSetup(null)}>
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : null}

          {backupCodes ? (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
              <div className={sx.label}>{t('settings.security.totpBackupTitle')}</div>
              <p className={sx.help}>{t('settings.security.totpBackupHelp')}</p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {backupCodes.map((c) => (
                  <code
                    key={c}
                    className="rounded-md bg-white px-2 py-1.5 text-center font-mono text-[13px] text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100"
                  >
                    {c}
                  </code>
                ))}
              </div>
              <button
                type="button"
                className={sx.btnSecondary + ' mt-3'}
                onClick={() => void navigator.clipboard?.writeText(backupCodes.join('\n'))}
              >
                <Copy className="size-4" />
                {t('settings.common.copy')}
              </button>
            </div>
          ) : null}

          {status.enabled ? (
            <div className="flex flex-wrap items-end gap-2 py-3">
              <SettingsField label={t('settings.security.totpCode')}>
                <input
                  className={sx.control + ' max-w-[180px]'}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={regenCode}
                  onChange={(e) => setRegenCode(e.target.value)}
                  placeholder={'000000'}
                />
              </SettingsField>
              <button
                type="button"
                className={sx.btnSecondary}
                disabled={busy !== null || regenCode.trim().length < 6}
                onClick={() => void doRegenerate()}
              >
                {busy === 'regen' ? <Loader2 className="size-4 animate-spin" /> : null}
                {t('settings.security.totpRegenerate')}
              </button>
            </div>
          ) : null}

          {disableOpen ? (
            <div className="space-y-2 py-2">
              <p className={sx.help}>{t('settings.security.totpDisableHelp')}</p>
              <SettingsField label={t('settings.account.currentPassword')}>
                <input
                  className={sx.control}
                  type="password"
                  value={disablePw}
                  onChange={(e) => setDisablePw(e.target.value)}
                  autoComplete="current-password"
                />
              </SettingsField>
              <SettingsField label={t('settings.security.totpCode')}>
                <input
                  className={sx.control + ' max-w-[220px]'}
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  autoComplete="one-time-code"
                />
              </SettingsField>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-[13px] font-medium text-white hover:bg-red-700 disabled:opacity-50"
                  disabled={busy !== null || !disablePw || !disableCode.trim()}
                  onClick={() => void doDisable()}
                >
                  {busy === 'disable' ? <Loader2 className="size-4 animate-spin" /> : null}
                  {t('settings.security.totpDisable')}
                </button>
                <button type="button" className={sx.btnSecondary} onClick={() => setDisableOpen(false)}>
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : null}
        </SettingsSection>

        {isOwner && requireAdmin !== null ? (
          <SettingsSection title={t('settings.security.workspaceTitle')}>
            <SettingsToggleRow
              label={t('settings.security.requireTotp')}
              help={t('settings.security.requireTotpHelp')}
              checked={requireAdmin}
              onCheckedChange={(v) => {
                setRequireAdmin(v)
                void (async () => {
                  if (!token) return
                  try {
                    await updateWorkspaceSecurity(token, v)
                  } catch (e) {
                    setRequireAdmin(!v)
                    showError(e instanceof Error ? e.message : String(e))
                  }
                })()
              }}
            />
          </SettingsSection>
        ) : null}

        <SettingsSection title={t('settings.security.sessionsTitle')} description={t('settings.security.sessionsDesc')}>
          {sessions && sessions.length > 0 ? (
            <>
              <ul className="divide-y divide-neutral-200 dark:divide-neutral-700">
                {sessions.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-medium text-neutral-900 dark:text-neutral-50">
                          {describeUa(s.userAgent, t('settings.security.unknownDevice'))}
                        </span>
                        {s.current ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-100">
                            {t('settings.security.thisSession')}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[12px] text-neutral-500 dark:text-neutral-400">
                        {s.ip ?? '—'} · {t('settings.security.lastActivity')} {formatDate(s.createdAt)}
                      </p>
                    </div>
                    {!s.current ? (
                      <button
                        type="button"
                        className={sx.btnSecondary}
                        disabled={busy !== null}
                        onClick={() => void doRevoke(s.id)}
                      >
                        {busy === `revoke-${s.id}` ? <Loader2 className="size-4 animate-spin" /> : null}
                        {t('settings.security.revoke')}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {sessions.some((s) => !s.current) ? (
                <div className="pt-3">
                  <button
                    type="button"
                    className={sx.btnSecondary}
                    disabled={busy !== null}
                    onClick={() => void doRevokeOthers()}
                  >
                    {busy === 'revoke-others' ? <Loader2 className="size-4 animate-spin" /> : null}
                    {t('settings.security.revokeOthers')}
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <p className="py-3 text-[13px] text-neutral-500 dark:text-neutral-400">{t('settings.security.empty')}</p>
          )}
        </SettingsSection>

        <SettingsSection title={t('settings.security.historyTitle')} description={t('settings.security.historyDesc')}>
          {history && history.length > 0 ? (
            <ul className="divide-y divide-neutral-200 dark:divide-neutral-700">
              {history.map((h) => (
                <li key={h.id} className="flex items-center gap-3 py-2.5">
                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
                      h.success
                        ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-100'
                        : 'bg-red-100 text-red-900 dark:bg-red-500/20 dark:text-red-100',
                    )}
                  >
                    {h.success ? t('settings.security.loginSuccess') : t('settings.security.loginFailure')}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-neutral-700 dark:text-neutral-200">
                    {describeUa(h.userAgent, t('settings.security.unknownDevice'))}
                    {h.ip ? ` · ${h.ip}` : ''}
                  </span>
                  {h.suspicious ? (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-500/20 dark:text-amber-100">
                      {t('settings.security.suspicious')}
                    </span>
                  ) : null}
                  <span className="shrink-0 text-[12px] text-neutral-500 dark:text-neutral-400">
                    {formatDate(h.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-3 text-[13px] text-neutral-500 dark:text-neutral-400">{t('settings.security.empty')}</p>
          )}
        </SettingsSection>
      </div>
    </div>
  )
}
