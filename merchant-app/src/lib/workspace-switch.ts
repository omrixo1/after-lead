import type { QueryClient } from '@tanstack/react-query'

import type { LoginResponse } from '@/auth/types'
import {
  setStoredAuthUser,
  setStoredRefreshToken,
  setStoredToken,
} from '@/auth/token-storage'
import { wipeClientCaches } from '@/lib/cache-lifecycle'
import { broadcastWorkspaceSwitch } from '@/lib/workspace-sync'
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

/**
 * After POST /auth/switch-workspace (or create): replace tokens, wipe all client
 * state, notify other tabs, then hard-navigate so no previous workspace data stays in memory.
 */
export function applyWorkspaceSwitch(queryClient: QueryClient, res: LoginResponse, rememberMe = true) {
  wipeClientCaches(queryClient)
  for (const key of SESSION_KEYS_TO_CLEAR) {
    try {
      sessionStorage.removeItem(key)
      localStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  }
  // Expedition board drafts are keyed per path — clear any erp_* session leftovers that look like scans.
  try {
    const doomed: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i)
      if (k && (k.startsWith('erp_') || k.startsWith('afterlead.'))) doomed.push(k)
    }
    for (const k of doomed) sessionStorage.removeItem(k)
  } catch {
    /* ignore */
  }

  setStoredToken(res.access_token, rememberMe)
  if (res.refresh_token) setStoredRefreshToken(res.refresh_token, rememberMe)
  setStoredAuthUser(res.user, rememberMe)

  if (res.user.tenantId) {
    broadcastWorkspaceSwitch({
      tenantId: res.user.tenantId,
      name: res.user.tenantName?.trim() || res.user.tenantId,
      sessionId: res.user.sessionId,
    })
  }

  // Hard navigation tears down SSE / React trees; Accueil = /app.
  window.location.assign('/app')
}
