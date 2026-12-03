import { useIsFetching, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  DialogDescription,
  DialogTitle,
  Modal,
  ModalContent,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { stableLogoColor } from '@/lib/workspace-logo-color'
import { fetchWorkspaces } from '@/lib/workspace-api'
import {
  WORKSPACE_SWITCH_MAX_MS,
  clearWorkspaceSwitching,
  readWorkspaceSwitching,
  removeBootWorkspaceSwitchOverlay,
  type WorkspaceSwitchingState,
} from '@/lib/workspace-switch-state'

function SwitchMark({
  name,
  logo,
  seed,
}: {
  name: string
  logo: string | null
  seed: string
}) {
  if (logo) {
    return (
      <img
        src={logo}
        alt=""
        width={56}
        height={56}
        className="size-14 rounded-xl object-cover shadow-sm"
      />
    )
  }
  const initial = name.trim().slice(0, 1).toUpperCase() || '?'
  return (
    <span
      aria-hidden
      className="inline-flex size-14 items-center justify-center rounded-xl text-xl font-semibold text-white shadow-sm"
      style={{ backgroundColor: stableLogoColor(seed) }}
    >
      {initial}
    </span>
  )
}

function OverlayChrome({ state }: { state: WorkspaceSwitchingState }) {
  const { t } = useI18n()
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
        overlayClassName="z-[300] bg-white/85 backdrop-blur-md dark:bg-neutral-950/90"
        className={cn(
          // Full-viewport blocking shell (ModalContent already supplies `fixed`).
          'bottom-0 left-0 right-0 top-0 z-[300] h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 rounded-none border-0 bg-transparent p-0 shadow-none',
          'sm:left-0 sm:top-0 sm:h-dvh sm:max-h-none sm:w-screen sm:max-w-none sm:translate-x-0 sm:translate-y-0 sm:rounded-none',
        )}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="flex h-full flex-col items-center justify-center gap-5">
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <DialogDescription className="sr-only">{title}</DialogDescription>
          <SwitchMark name={state.name} logo={state.logo} seed={state.tenantId} />
          <p
            aria-hidden
            className="max-w-[min(90vw,22rem)] px-4 text-center text-[15px] font-medium leading-6 tracking-[-0.01em] text-neutral-900 dark:text-neutral-50"
          >
            {title}
          </p>
          <div
            className="h-0.5 w-40 overflow-hidden rounded-full bg-neutral-200 dark:bg-white/10"
            aria-hidden
          >
            <div className="h-full w-1/3 animate-[ws-switch-bar_1.1s_ease-in-out_infinite] rounded-full bg-primary" />
          </div>
          <style>{`
            @keyframes ws-switch-bar {
              0% { transform: translateX(-120%); }
              100% { transform: translateX(360%); }
            }
          `}</style>
        </div>
      </ModalContent>
    </Modal>
  )
}

/**
 * Keeps a blocking full-screen overlay while a workspace switch is in flight,
 * including across the hard reload into /app.
 */
export function WorkspaceSwitchOverlayHost() {
  const { token, user } = useAuth()
  const [state, setState] = useState<WorkspaceSwitchingState | null>(() => readWorkspaceSwitching())

  // Sync if another part of the app writes the flag (click → API still pending).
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
  }, [state])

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
      // Skip auth bootstrap queries — wait for a tenant-scoped page query.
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
    // First tenant-scoped wave finished.
    if (sawFetch && fetching === 0) {
      setPageReady(true)
      return
    }
    // No page queries started (role redirect / empty) — don't block forever.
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
      setState(null)
      removeBootWorkspaceSwitchOverlay()
    }, remain)
    return () => window.clearTimeout(tmr)
  }, [state])

  useEffect(() => {
    if (!state) return
    if (!(meReady && wsReady && pageReady)) return
    clearWorkspaceSwitching()
    setState(null)
    removeBootWorkspaceSwitchOverlay()
  }, [state, meReady, wsReady, pageReady])

  if (!state) return null
  return <OverlayChrome state={state} />
}
