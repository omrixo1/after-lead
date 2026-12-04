import type { QueryClient } from '@tanstack/react-query'

import type { LoginResponse } from '@/auth/types'
import {
  setStoredAuthUser,
  setStoredRefreshToken,
  setStoredToken,
} from '@/auth/token-storage'
import { appNavigate } from '@/lib/app-navigate'
import { wipeClientCaches } from '@/lib/cache-lifecycle'
import { broadcastWorkspaceSwitch } from '@/lib/workspace-sync'
import {
  WORKSPACE_SWITCHING_KEY,
  readWorkspaceSwitching,
  writeWorkspaceSwitching,
} from '@/lib/workspace-switch-state'
import { PREPARE_RESUME_KEY } from '@/pages/orders/prepare-dialog-logic'

const ASK_AI_KEYS = ['afterlead.askAi.open', 'afterlead.askAi.returnPath'] as const

/** Keys that must not survive a workspace switch. */
const SESSION_KEYS_TO_CLEAR = [
  PREPARE_RESUME_KEY,
  ...ASK_AI_KEYS,
  'erp_wms_last_warehouse_id',
  'erp_sidebar_modules_v1',
  'erp_confirmation_sound',
] as const

/** Session keys kept so the switch skeleton survives the soft remount. */
const SESSION_KEYS_TO_KEEP = new Set([WORKSPACE_SWITCHING_KEY])

export type ApplyWorkspaceSession = (res: LoginResponse, rememberMe: boolean) => void

/**
 * After POST /auth/switch-workspace (or create): replace tokens, wipe client
 * state, notify other tabs, apply session in React, soft-navigate to /app.
 * Remount is driven by key={tenantId} on the app tree — no hard reload.
 */
export function applyWorkspaceSwitch(
  queryClient: QueryClient,
  res: LoginResponse,
  applySession: ApplyWorkspaceSession,
  rememberMe = true,
) {
  const t0 = performance.now()
  const pending = readWorkspaceSwitching()
  const overlayName = res.user.tenantName?.trim() || pending?.name || res.user.tenantId || ''
  const overlayLogo = pending?.logo ?? res.user.tenantLogo ?? null
  const overlayStartedAt = pending?.startedAt ?? Date.now()

  console.info(`[workspace-switch] wipe:start +${Math.round(performance.now() - t0)}ms`)
  wipeClientCaches(queryClient)
  for (const key of SESSION_KEYS_TO_CLEAR) {
    try {
      sessionStorage.removeItem(key)
      localStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  }
  try {
    const doomed: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i)
      if (
        k &&
        (k.startsWith('erp_') || k.startsWith('afterlead.')) &&
        !SESSION_KEYS_TO_KEEP.has(k)
      ) {
        doomed.push(k)
      }
    }
    for (const k of doomed) sessionStorage.removeItem(k)
  } catch {
    /* ignore */
  }
  console.info(`[workspace-switch] wipe:end +${Math.round(performance.now() - t0)}ms`)

  setStoredToken(res.access_token, rememberMe)
  if (res.refresh_token) setStoredRefreshToken(res.refresh_token, rememberMe)
  setStoredAuthUser(res.user, rememberMe)

  if (res.user.tenantId) {
    writeWorkspaceSwitching({
      tenantId: res.user.tenantId,
      name: overlayName || res.user.tenantId,
      logo: overlayLogo,
      startedAt: overlayStartedAt,
    })
    try {
      window.dispatchEvent(new Event('erp-workspace-switching'))
    } catch {
      /* ignore */
    }
    broadcastWorkspaceSwitch({
      tenantId: res.user.tenantId,
      name: overlayName || res.user.tenantId,
      sessionId: res.user.sessionId,
    })
  }

  console.info(`[workspace-switch] session:apply +${Math.round(performance.now() - t0)}ms`)
  applySession(res, rememberMe)
  // Soft land on Accueil; remount key={tenantId} tears down old SSE / React trees.
  appNavigate('/app')
  console.info(`[workspace-switch] navigate +${Math.round(performance.now() - t0)}ms`)
  console.info(
    `[workspace-switch] click→applied ${Math.round(Date.now() - overlayStartedAt)}ms (tenant=${res.user.tenantId})`,
  )
}
