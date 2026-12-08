import { ApiError, apiFetch } from '@/lib/api'
import { notifyAccessTokenChange } from '@/auth/token-events'
import {
  getStoredToken,
  isRememberedSession,
  setStoredAuthUser,
  setStoredToken,
} from '@/auth/token-storage'
import type { AuthUser } from '@/auth/types'
import { CSRF_HEADER_NAME, readCsrfCookie } from '@/lib/csrf-cookie'

type RefreshResponse = {
  access_token: string
  expiresIn: number
  user: AuthUser
}

/** The refresh could not be checked (server / database unreachable): the session is NOT over. */
export const REFRESH_UNAVAILABLE = 'unavailable' as const
/** New access token, `null` = session really over (log out), or {@link REFRESH_UNAVAILABLE}. */
export type RefreshResult = string | null | typeof REFRESH_UNAVAILABLE

const REFRESH_LOCK = 'afterlead-auth-refresh'
const REFRESH_CHANNEL = 'afterlead-auth-refresh-v1'
const PEER_RESULT_TTL_MS = 2_500

type PeerMsg = { type: 'result'; result: RefreshResult; at: number }

let refreshInFlight: Promise<RefreshResult> | null = null
let peerResult: { at: number; result: RefreshResult } | null = null
let peerListenerReady = false

function ensurePeerListener(): void {
  if (peerListenerReady || typeof BroadcastChannel === 'undefined') return
  peerListenerReady = true
  try {
    const bc = new BroadcastChannel(REFRESH_CHANNEL)
    bc.addEventListener('message', (ev: MessageEvent<PeerMsg>) => {
      const data = ev.data
      if (!data || data.type !== 'result') return
      if (typeof data.result === 'string' && data.result.length > 0) {
        peerResult = { at: data.at, result: data.result }
        const remember = isRememberedSession()
        setStoredToken(data.result, remember)
        notifyAccessTokenChange(data.result)
      } else if (data.result === null) {
        peerResult = null
        notifyAccessTokenChange(null)
      }
    })
  } catch {
    /* BroadcastChannel unsupported */
  }
}

function takePeerResult(): string | undefined {
  if (!peerResult) return undefined
  if (Date.now() - peerResult.at > PEER_RESULT_TTL_MS) {
    peerResult = null
    return undefined
  }
  // Only reuse a peer's fresh access token — never a cached null/unavailable.
  return typeof peerResult.result === 'string' ? peerResult.result : undefined
}

function publishPeerResult(result: RefreshResult): void {
  // Never cache "unavailable" — a transient outage must not skip the next real attempt.
  if (result === REFRESH_UNAVAILABLE) return
  if (typeof result === 'string') {
    peerResult = { at: Date.now(), result }
  } else {
    peerResult = null
  }
  try {
    const bc = new BroadcastChannel(REFRESH_CHANNEL)
    const msg: PeerMsg = { type: 'result', result, at: Date.now() }
    bc.postMessage(msg)
    bc.close()
  } catch {
    /* BroadcastChannel unsupported */
  }
}

async function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  // Vitest/happy-dom may expose a non-functional LockManager that never runs the callback.
  if (import.meta.env.MODE === 'test') return fn()
  if (typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function') {
    return navigator.locks.request(REFRESH_LOCK, fn)
  }
  return fn()
}

async function performRefresh(): Promise<RefreshResult> {
  try {
    const accessToken = getStoredToken() ?? undefined
    const csrf = readCsrfCookie()
    const headers = new Headers()
    if (csrf) headers.set(CSRF_HEADER_NAME, csrf)
    const res = await apiFetch<RefreshResponse>('/auth/refresh', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...(accessToken ? { accessToken } : {}) }),
      credentials: 'include',
    })
    const remember = isRememberedSession()
    setStoredToken(res.access_token, remember)
    setStoredAuthUser(res.user, remember)
    notifyAccessTokenChange(res.access_token)
    return res.access_token
  } catch (e) {
    if (e instanceof ApiError && (e.status === 400 || e.status === 401 || e.status === 403)) {
      return null
    }
    return REFRESH_UNAVAILABLE
  }
}

/**
 * Silent refresh from the httpOnly `erp_rt` cookie.
 * Always attempts when invoked — do not gate on `document.cookie` (erp_rt is httpOnly).
 * Cross-tab: one network refresh at a time (`navigator.locks`) + BroadcastChannel result share.
 */
export async function refreshAccessToken(): Promise<RefreshResult> {
  ensurePeerListener()
  if (refreshInFlight) return refreshInFlight

  refreshInFlight = (async () => {
    try {
      return await withRefreshLock(async () => {
        const fromPeer = takePeerResult()
        if (fromPeer !== undefined) return fromPeer
        const result = await performRefresh()
        publishPeerResult(result)
        return result
      })
    } finally {
      refreshInFlight = null
    }
  })()

  return refreshInFlight
}
