/**
 * Cross-tab workspace switch sync.
 * When one tab switches workspace (shared localStorage tokens), other tabs must
 * hard-reload into the new workspace — never keep A data with a B token (or vice versa).
 *
 * Self-ignore uses sessionStorage (per-tab). Do NOT key on sessionId: same-browser tabs
 * share one AuthSession until the switch, so sessionId cannot tell switcher from peers.
 */

export const WORKSPACE_SWITCH_STORAGE_KEY = 'erp_workspace_switch'
export const WORKSPACE_SWITCH_TOAST_KEY = 'erp_workspace_switch_toast'
/** Per-tab flag: this tab initiated the switch and must not reload on its own broadcast. */
export const WORKSPACE_SWITCH_SELF_KEY = 'erp_workspace_switch_self'
const CHANNEL_NAME = 'afterlead-workspace'

export type WorkspaceSwitchBroadcast = {
  type: 'workspace-switch'
  tenantId: string
  name: string
  sessionId?: string
  at: number
}

function parseBroadcast(raw: unknown): WorkspaceSwitchBroadcast | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (o.type !== 'workspace-switch') return null
  if (typeof o.tenantId !== 'string' || typeof o.name !== 'string') return null
  return {
    type: 'workspace-switch',
    tenantId: o.tenantId,
    name: o.name,
    sessionId: typeof o.sessionId === 'string' ? o.sessionId : undefined,
    at: typeof o.at === 'number' ? o.at : Date.now(),
  }
}

function isSelfSwitchingTab(): boolean {
  try {
    return sessionStorage.getItem(WORKSPACE_SWITCH_SELF_KEY) === '1'
  } catch {
    return false
  }
}

/** Call from the switching tab AFTER writing new tokens, BEFORE hard nav. */
export function broadcastWorkspaceSwitch(input: {
  tenantId: string
  name: string
  sessionId?: string
}) {
  try {
    sessionStorage.setItem(WORKSPACE_SWITCH_SELF_KEY, '1')
  } catch {
    /* ignore */
  }
  const payload: WorkspaceSwitchBroadcast = {
    type: 'workspace-switch',
    tenantId: input.tenantId,
    name: input.name,
    sessionId: input.sessionId,
    at: Date.now(),
  }
  try {
    localStorage.setItem(WORKSPACE_SWITCH_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    /* ignore */
  }
  try {
    const bc = new BroadcastChannel(CHANNEL_NAME)
    bc.postMessage(payload)
    bc.close()
  } catch {
    /* BroadcastChannel unsupported */
  }
}

function scheduleHardReload(workspaceName: string, tenantId?: string) {
  try {
    sessionStorage.setItem(WORKSPACE_SWITCH_TOAST_KEY, workspaceName)
  } catch {
    /* ignore */
  }
  try {
    // Same overlay as the initiating tab so peers never flash the old workspace.
    sessionStorage.setItem(
      'erp_workspace_switching_v1',
      JSON.stringify({
        tenantId: tenantId || 'peer',
        name: workspaceName,
        logo: null,
        startedAt: Date.now(),
      }),
    )
  } catch {
    /* ignore */
  }
  // Hard reload so in-memory JWT / React Query / SSE cannot keep the old workspace.
  window.location.reload()
}

/**
 * Other tabs: on BroadcastChannel or storage event, hard-reload into the new workspace.
 * The switching tab sets WORKSPACE_SWITCH_SELF_KEY and ignores its own events.
 */
export function installWorkspaceSwitchListener(opts: {
  onReload?: (name: string) => void
}): () => void {
  const handle = (msg: WorkspaceSwitchBroadcast) => {
    if (isSelfSwitchingTab()) return
    if (opts.onReload) {
      opts.onReload(msg.name)
      return
    }
    scheduleHardReload(msg.name, msg.tenantId)
  }

  let bc: BroadcastChannel | null = null
  try {
    bc = new BroadcastChannel(CHANNEL_NAME)
    bc.onmessage = (ev) => {
      const msg = parseBroadcast(ev.data)
      if (msg) handle(msg)
    }
  } catch {
    bc = null
  }

  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== WORKSPACE_SWITCH_STORAGE_KEY || !ev.newValue) return
    try {
      const msg = parseBroadcast(JSON.parse(ev.newValue) as unknown)
      if (msg) handle(msg)
    } catch {
      /* ignore */
    }
  }
  window.addEventListener('storage', onStorage)

  return () => {
    window.removeEventListener('storage', onStorage)
    try {
      bc?.close()
    } catch {
      /* ignore */
    }
  }
}

/** After reload, show “Espace changé : X” once. */
export function consumeWorkspaceSwitchToast(): string | null {
  try {
    const name = sessionStorage.getItem(WORKSPACE_SWITCH_TOAST_KEY)
    if (!name) return null
    sessionStorage.removeItem(WORKSPACE_SWITCH_TOAST_KEY)
    return name
  } catch {
    return null
  }
}
