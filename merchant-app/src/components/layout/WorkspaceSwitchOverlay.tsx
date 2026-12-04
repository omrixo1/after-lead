import { toast } from '@afterlead/ui'
import { useIsFetching, useQuery } from '@tanstack/react-query'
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
import { fetchWorkspaces } from '@/lib/workspace-api'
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
 * Full-app skeleton while a workspace switch is in flight (soft remount).
 * Old workspace UI stays mounted underneath until success remounts the tree;
 * on error the host unmounts and the previous UI is visible again.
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

  const targetTenantId = state?.tenantId
  const meReady = Boolean(
    state && user?.tenantId && user.tenantId === state.tenantId && token,
  )

  const wsQ = useQuery({
    queryKey: ['auth', 'workspaces', user?.id, targetTenantId ?? 'switching'],
    queryFn: () => fetchWorkspaces(token!),
    enabled: Boolean(state && token && meReady),
    staleTime: 60_000,
  })
  const wsReady = Boolean(
    wsQ.isSuccess &&
      targetTenantId &&
      (wsQ.data?.activeTenantId === targetTenantId ||
        wsQ.data?.workspaces.some((w) => w.tenantId === targetTenantId && w.active)),
  )

  const fetching = useIsFetching({
    predicate: (q) => {
      const key = q.queryKey
      if (!Array.isArray(key) || !targetTenantId) return false
      if (key[0] === 'auth') return false
      return key.includes(targetTenantId)
    },
  })

  const [sawFetch, setSawFetch] = useState(false)
  const [pageReady, setPageReady] = useState(false)

  useEffect(() => {
    if (!state || !meReady || !wsReady) {
      setSawFetch(false)
      setPageReady(false)
      return
    }
    if (fetching > 0) setSawFetch(true)
  }, [state, meReady, wsReady, fetching])

  useEffect(() => {
    if (!state || !meReady || !wsReady) return
    if (sawFetch && fetching === 0) {
      setPageReady(true)
      return
    }
    if (!sawFetch && fetching === 0) {
      const tmr = window.setTimeout(() => setPageReady(true), 600)
      return () => window.clearTimeout(tmr)
    }
  }, [state, meReady, wsReady, sawFetch, fetching])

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
    if (!(meReady && wsReady && pageReady)) return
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
  }, [state, meReady, wsReady, pageReady, t])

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
