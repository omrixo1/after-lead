import { toast } from '@afterlead/ui'
import { useEffect, useRef, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { WorkspaceBootSkeleton } from '@/components/layout/WorkspaceBootSkeleton'
import {
  DialogDescription,
  DialogTitle,
  Modal,
  ModalContent,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { useMyAccess } from '@/lib/use-my-access'
import {
  clearWorkspaceSwitchSelf,
  consumeWorkspaceSwitchToast,
  stashWorkspaceSwitchToast,
} from '@/lib/workspace-sync'
import {
  WORKSPACE_SWITCH_MAX_MS,
  clearWorkspaceSwitching,
  readWorkspaceSwitching,
  removeBootWorkspaceSwitchOverlay,
  type WorkspaceSwitchingState,
} from '@/lib/workspace-switch-state'

/**
 * Full-app skeleton while a workspace switch is in flight (soft remount), only until the new
 * session and its permissions are known. Old workspace UI stays mounted underneath until success
 * remounts the tree; on error the host unmounts and the previous UI is visible again.
 */
export function WorkspaceSwitchOverlayHost() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const [state, setState] = useState<WorkspaceSwitchingState | null>(() => readWorkspaceSwitching())
  const toastShownFor = useRef<string | null>(null)
  const firstContentLogged = useRef(false)

  useEffect(() => {
    const sync = () => setState(readWorkspaceSwitching())
    window.addEventListener('erp-workspace-switching', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('erp-workspace-switching', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  useEffect(() => {
    if (!state) return
    removeBootWorkspaceSwitchOverlay()
    firstContentLogged.current = false
  }, [state?.tenantId, state?.startedAt])

  const meReady = Boolean(
    state && user?.tenantId && user.tenantId === state.tenantId && token,
  )
  // The real shell (sidebar from the static nav + this workspace's permissions) replaces the
  // skeleton as soon as the new session is known; pages then show their own loading states.
  const { loaded: accessLoaded } = useMyAccess(meReady ? token : null)
  const ready = meReady && accessLoaded

  useEffect(() => {
    if (!state) return
    const elapsed = Date.now() - state.startedAt
    const remain = Math.max(0, WORKSPACE_SWITCH_MAX_MS - elapsed)
    const tmr = window.setTimeout(() => {
      clearWorkspaceSwitching()
      clearWorkspaceSwitchSelf()
      setState(null)
      removeBootWorkspaceSwitchOverlay()
    }, remain)
    return () => window.clearTimeout(tmr)
  }, [state])

  useEffect(() => {
    if (!state) return
    if (!ready) return
    const name = state.name
    const startedAt = state.startedAt
    if (!firstContentLogged.current) {
      firstContentLogged.current = true
      const ms = Math.round(Date.now() - startedAt)
      console.info(`[workspace-switch] click→first-content ${ms}ms (tenant=${state.tenantId})`)
      try {
        performance.mark('workspace-switch:first-content')
      } catch {
        /* optional */
      }
    }
    const toastKey = `${state.tenantId}:${startedAt}`
    if (toastShownFor.current !== toastKey) {
      toastShownFor.current = toastKey
      toast.success(t('workspace.changedToast', { name }), { durationMs: 2000 })
      // Clear any peer toast stash so AuthProvider doesn't double-fire.
      consumeWorkspaceSwitchToast()
    }
    clearWorkspaceSwitching()
    clearWorkspaceSwitchSelf()
    setState(null)
    removeBootWorkspaceSwitchOverlay()
  }, [state, ready, t])

  if (!state) return null
  const title = t('workspace.opening', { name: state.name })
  return (
    <Modal
      open
      onOpenChange={() => {
        /* Non-dismissible while switching. */
      }}
    >
      <ModalContent
        size="sm"
        animated={false}
        overlayClassName="z-[300] bg-transparent"
        className={cn(
          'bottom-0 left-0 right-0 top-0 z-[300] h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 rounded-none border-0 bg-transparent p-0 shadow-none',
          'sm:left-0 sm:top-0 sm:h-dvh sm:max-h-none sm:w-screen sm:max-w-none sm:translate-x-0 sm:translate-y-0 sm:rounded-none',
        )}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{title}</DialogDescription>
        <WorkspaceBootSkeleton target={state} fadingIn mode="switch" className="min-h-dvh" />
      </ModalContent>
    </Modal>
  )
}

/** Cold-boot / hard-refresh: same AppShell skeleton until me is ready. */
export function WorkspaceColdBootSkeleton() {
  const { user } = useAuth()
  const target = user?.tenantId
    ? {
        tenantId: user.tenantId,
        name: user.tenantName?.trim() || user.tenantId,
        logo: user.tenantLogo ?? null,
      }
    : null
  return <WorkspaceBootSkeleton target={target} mode="boot" />
}

/** Peer tabs may stash a toast name before soft remount — re-export for AuthProvider. */
export { stashWorkspaceSwitchToast }
