import { useState } from 'react'
import { Eye, EyeOff, Wand2 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { grantMemberAccess, resetMemberPassword, type SettingsUserRow } from '@/lib/team-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { sx } from '@/pages/settings/settings-ui'

const PASSWORD_ALPHABET = {
  lower: 'abcdefghijkmnpqrstuvwxyz',
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  digit: '23456789',
}

/** 12 readable characters (no 0/O/1/l/I), at least one lower, upper and digit. */
export function generatePassword(length = 12): string {
  const all = Object.values(PASSWORD_ALPHABET).join('')
  const pick = (set: string, byte: number) => set[byte % set.length]
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  const chars = Array.from(bytes, (b) => pick(all, b))
  const extra = new Uint8Array(3)
  crypto.getRandomValues(extra)
  chars[0] = pick(PASSWORD_ALPHABET.lower, extra[0])
  chars[1] = pick(PASSWORD_ALPHABET.upper, extra[1])
  chars[2] = pick(PASSWORD_ALPHABET.digit, extra[2])
  // Fisher–Yates with crypto randomness so the guaranteed classes are not always first.
  const rnd = new Uint32Array(chars.length)
  crypto.getRandomValues(rnd)
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = rnd[i] % (i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

/** Password input with show/hide and « Générer » (generated value is revealed so it can be passed on). */
export function PasswordField({
  value,
  onChange,
  autoFocus,
  required,
  id,
}: {
  value: string
  onChange: (next: string) => void
  autoFocus?: boolean
  required?: boolean
  id?: string
}) {
  const { t } = useI18n()
  const [revealed, setRevealed] = useState(false)
  const [copied, setCopied] = useState(false)
  return (
    <div>
      <div className="mt-1.5 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            id={id}
            className={cn(sx.control, 'pe-10 font-mono')}
            type={revealed ? 'text' : 'password'}
            value={value}
            autoFocus={autoFocus}
            required={required}
            autoComplete="new-password"
            spellCheck={false}
            onChange={(event) => {
              setCopied(false)
              onChange(event.target.value)
            }}
          />
          <button
            type="button"
            className="absolute end-2 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-100"
            aria-label={t(revealed ? 'auth.password.hide' : 'auth.password.show')}
            aria-pressed={revealed}
            onClick={() => setRevealed((v) => !v)}
          >
            {revealed ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setCopied(false)
            onChange(generatePassword())
            setRevealed(true)
          }}
        >
          <Wand2 className="size-4" aria-hidden />
          {t('settings.employee.generate')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={!value}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value)
              setCopied(true)
            } catch {
              setCopied(false)
            }
          }}
        >
          {copied ? t('settings.users.copied') : t('settings.employee.copyPassword')}
        </Button>
      </div>
      <p className="mt-1 text-[12px] text-neutral-500">{t('settings.employee.passwordHelp')}</p>
    </div>
  )
}

export function MustChangeToggle({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) {
  const { t } = useI18n()
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 px-3.5 py-3 dark:border-neutral-700">
      <input
        type="checkbox"
        className="mt-0.5 size-3.5 accent-neutral-900 dark:accent-neutral-100"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="min-w-0">
        <span className="block text-[13px] font-medium">{t('settings.employee.mustChange')}</span>
        <span className="mt-0.5 block text-[12px] leading-5 text-neutral-500">{t('settings.employee.mustChangeHelp')}</span>
      </span>
    </label>
  )
}

function displayName(member: SettingsUserRow) {
  return member.user.fullName || member.user.phone || ''
}

/** « Réinitialiser le mot de passe » : mot de passe choisi, sinon généré par le serveur et montré une seule fois. */
export function ResetPasswordDialog({
  member,
  onClose,
  onDone,
}: {
  member: SettingsUserRow | null
  onClose: () => void
  onDone: () => void
}) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [password, setPassword] = useState('')
  const [mustChange, setMustChange] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ temporaryPassword?: string } | null>(null)

  function close() {
    setPassword('')
    setMustChange(true)
    setError(null)
    setResult(null)
    onClose()
  }

  async function submit() {
    if (!token || !member) return
    setBusy(true)
    setError(null)
    try {
      const res = await resetMemberPassword(token, member.id, {
        ...(password.trim() ? { password } : {}),
        mustChangePassword: mustChange,
      })
      setResult({ temporaryPassword: res.temporaryPassword })
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  const tooShort = password.trim().length > 0 && password.length < 8

  return (
    <Dialog open={Boolean(member)} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-md bg-surface-2">
        {member ? (
          <div className="min-h-0 overflow-y-auto p-5">
            {result ? (
              <>
                <DialogTitle className="text-[15px] font-semibold">{t('settings.employee.resetDoneTitle')}</DialogTitle>
                <DialogDescription className="mt-1 text-[13px] leading-5 text-neutral-500">
                  {result.temporaryPassword
                    ? t('settings.employee.resetDoneGenerated')
                    : t('settings.employee.resetDoneChosen')}
                </DialogDescription>
                {result.temporaryPassword ? (
                  <p className="mt-3 select-all rounded-lg bg-neutral-100 px-3 py-2 font-mono text-[14px] dark:bg-neutral-800">
                    {result.temporaryPassword}
                  </p>
                ) : null}
                <div className="mt-5 flex justify-end">
                  <Button variant="primary" type="button" onClick={close}>
                    {t('settings.users.done')}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <DialogTitle className="text-[15px] font-semibold">{t('settings.employee.resetTitle')}</DialogTitle>
                <p className="mt-1 text-[13px] leading-5 text-neutral-500">
                  {t('settings.employee.resetBody', { name: displayName(member) })}
                </p>
                <div className="mt-4 space-y-4">
                  <PasswordField value={password} onChange={setPassword} autoFocus />
                  <MustChangeToggle checked={mustChange} onChange={setMustChange} />
                  {error ? (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">{error}</p>
                  ) : null}
                </div>
                <div className="mt-5 flex justify-end gap-2">
                  <Button variant="secondary" type="button" onClick={close}>
                    {t('common.cancel')}
                  </Button>
                  <Button variant="primary" type="button" disabled={busy || tooShort} loading={busy} onClick={() => void submit()}>
                    {t('settings.employee.resetAction')}
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** Préparateur plateau sans compte → vrai employé (même utilisateur : historique et stats conservés). */
export function GrantAccessDialog({
  member,
  onClose,
  onDone,
}: {
  member: SettingsUserRow | null
  onClose: () => void
  onDone: () => void
}) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [phone, setPhone] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mustChange, setMustChange] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function close() {
    setPhone(null)
    setEmail('')
    setPassword('')
    setMustChange(true)
    setError(null)
    onClose()
  }

  const phoneValue = phone ?? member?.user.phone ?? ''

  async function submit() {
    if (!token || !member) return
    setBusy(true)
    setError(null)
    try {
      await grantMemberAccess(token, member.id, {
        phone: phoneValue.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        password,
        mustChangePassword: mustChange,
      })
      onDone()
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={Boolean(member)} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-md bg-surface-2">
        {member ? (
          <div className="min-h-0 overflow-y-auto p-5">
            <DialogTitle className="text-[15px] font-semibold">{t('settings.employee.grantTitle')}</DialogTitle>
            <DialogDescription className="mt-1 text-[13px] leading-5 text-neutral-500">
              {t('settings.employee.grantBody', { name: displayName(member) })}
            </DialogDescription>
            <div className="mt-4 space-y-4">
              <label className="block">
                <span className={sx.label}>
                  {t('settings.employee.phone')} <span className="text-red-600">*</span>
                </span>
                <input
                  className={cn(sx.control, 'mt-1.5')}
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  value={phoneValue}
                  placeholder={t('settings.employee.phonePlaceholder')}
                  onChange={(event) => setPhone(event.target.value)}
                />
                <span className="mt-1 block text-[12px] text-neutral-500">{t('settings.employee.phoneHelp')}</span>
              </label>
              <label className="block">
                <span className={sx.label}>{t('settings.employee.email')}</span>
                <input
                  className={cn(sx.control, 'mt-1.5')}
                  type="email"
                  autoComplete="off"
                  value={email}
                  placeholder={t('settings.users.emailPlaceholder')}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <div>
                <span className={sx.label}>
                  {t('settings.employee.password')} <span className="text-red-600">*</span>
                </span>
                <PasswordField value={password} onChange={setPassword} />
              </div>
              <MustChangeToggle checked={mustChange} onChange={setMustChange} />
              {error ? (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">{error}</p>
              ) : null}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                type="button"
                disabled={busy || !phoneValue.trim() || password.length < 8}
                loading={busy}
                onClick={() => void submit()}
              >
                {t('settings.employee.grantAction')}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
