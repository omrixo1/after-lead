/**
 * Cross-reload workspace switch UI state.
 * Survives the hard nav after POST /auth/switch-workspace so the new page
 * can keep showing the same full-screen overlay until me + workspaces + first
 * page data are ready (or ~10 s max).
 */

export const WORKSPACE_SWITCHING_KEY = 'erp_workspace_switching_v1'
export const WORKSPACE_SWITCH_MAX_MS = 10_000

export type WorkspaceSwitchingState = {
  tenantId: string
  name: string
  logo: string | null
  startedAt: number
}

export function readWorkspaceSwitching(): WorkspaceSwitchingState | null {
  try {
    const raw = sessionStorage.getItem(WORKSPACE_SWITCHING_KEY)
    if (!raw) return null
    const o = JSON.parse(raw) as Partial<WorkspaceSwitchingState>
    if (typeof o.tenantId !== 'string' || typeof o.name !== 'string') return null
    if (typeof o.startedAt !== 'number') return null
    return {
      tenantId: o.tenantId,
      name: o.name,
      logo: typeof o.logo === 'string' ? o.logo : null,
      startedAt: o.startedAt,
    }
  } catch {
    return null
  }
}

export function writeWorkspaceSwitching(input: {
  tenantId: string
  name: string
  logo?: string | null
  startedAt?: number
}): WorkspaceSwitchingState {
  const state: WorkspaceSwitchingState = {
    tenantId: input.tenantId,
    name: input.name,
    logo: input.logo ?? null,
    startedAt: input.startedAt ?? Date.now(),
  }
  try {
    sessionStorage.setItem(WORKSPACE_SWITCHING_KEY, JSON.stringify(state))
  } catch {
    /* ignore */
  }
  return state
}

export function clearWorkspaceSwitching(): void {
  try {
    sessionStorage.removeItem(WORKSPACE_SWITCHING_KEY)
  } catch {
    /* ignore */
  }
}

export function isWorkspaceSwitchInFlight(): boolean {
  return readWorkspaceSwitching() != null
}

/** DOM id of the pre-React boot overlay painted from index.html. */
export const WORKSPACE_SWITCH_BOOT_ID = 'erp-ws-switch-boot'

export function removeBootWorkspaceSwitchOverlay(): void {
  try {
    document.getElementById(WORKSPACE_SWITCH_BOOT_ID)?.remove()
  } catch {
    /* ignore */
  }
}

/** Call on click: paint overlay before the network round-trip. */
export function beginWorkspaceSwitchOverlay(input: {
  tenantId: string
  name: string
  logo?: string | null
}): void {
  writeWorkspaceSwitching(input)
  try {
    window.dispatchEvent(new Event('erp-workspace-switching'))
  } catch {
    /* ignore */
  }
}

export function abortWorkspaceSwitchOverlay(): void {
  clearWorkspaceSwitching()
  removeBootWorkspaceSwitchOverlay()
  try {
    window.dispatchEvent(new Event('erp-workspace-switching'))
  } catch {
    /* ignore */
  }
}
