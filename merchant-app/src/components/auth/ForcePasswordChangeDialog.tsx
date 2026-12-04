import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { authMeQueryKey } from '@/lib/auth-queries'
import { changeAccountPassword } from '@/lib/me-api'
import { useI18n } from '@/lib/i18n'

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
      <ModalContent
        size="sm"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void submit(event)}>
          <ModalHeader title={t('auth.mustChange.title')} description={t('auth.mustChange.body')} />
          <ModalBody className="space-y-4">
            <div>
              <ModalFieldLabel htmlFor="force-pw-current">{t('auth.mustChange.current')}</ModalFieldLabel>
              <Input
                id="force-pw-current"
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
              />
            </div>
            <div>
              <ModalFieldLabel htmlFor="force-pw-next">{t('auth.mustChange.new')}</ModalFieldLabel>
              <Input
                id="force-pw-next"
                type="password"
                autoComplete="new-password"
                value={next}
                onChange={(event) => setNext(event.target.value)}
              />
            </div>
            {error ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-sm text-red-800">{error}</p>
            ) : null}
          </ModalBody>
          <ModalFooter>
            <Button
              variant="primary"
              type="submit"
              className="ms-auto"
              disabled={busy || !current || next.length < MIN_LENGTH}
              loading={busy}
            >
              {t('auth.mustChange.submit')}
            </Button>
          </ModalFooter>
        </form>
      </ModalContent>
    </Dialog>
  )
}