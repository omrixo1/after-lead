import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { authMeQueryKey } from '@/lib/auth-queries'
import { changeAccountPassword } from '@/lib/me-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { sx } from '@/pages/settings/settings-ui'

const MIN_LENGTH = 10

/**
 * Blocks the app until the employee replaces the password an admin set for them
 * (« Changer à la première connexion »). Cannot be dismissed; clears itself once the flag is gone.
 */
export function ForcePasswordChangeDialog() {
  const { token, user, refreshUser } = useAuth()
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const open = Boolean(token && user?.mustChangePassword)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!token) return
    setBusy(true)
    setError(null)
    try {
      await changeAccountPassword(token, { currentPassword: current, newPassword: next, keepCurrentSession: true })
      setCurrent('')
      setNext('')
      // /auth/me is cached: drop it so the cleared flag is read for real.
      queryClient.removeQueries({ queryKey: authMeQueryKey(token) })
      await refreshUser()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open}>
      <DialogContent
        className="max-w-md bg-surface-2"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <form className="min-h-0 overflow-y-auto p-5" onSubmit={(event) => void submit(event)}>
          <DialogTitle className="text-[15px] font-semibold">{t('auth.mustChange.title')}</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] leading-5 text-neutral-500">{t('auth.mustChange.body')}</DialogDescription>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className={sx.label}>{t('auth.mustChange.current')}</span>
              <input
                className={cn(sx.control, 'mt-1.5')}
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
              />
            </label>
            <label className="block">
              <span className={sx.label}>{t('auth.mustChange.new')}</span>
              <input
                className={cn(sx.control, 'mt-1.5')}
                type="password"
                autoComplete="new-password"
                value={next}
                onChange={(event) => setNext(event.target.value)}
              />
            </label>
            {error ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">{error}</p>
            ) : null}
          </div>
          <div className="mt-5 flex justify-end">
            <Button
              variant="primary"
              type="submit"
              disabled={busy || !current || next.length < MIN_LENGTH}
              loading={busy}
            >
              {t('auth.mustChange.submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
