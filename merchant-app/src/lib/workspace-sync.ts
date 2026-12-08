/**
 * Cross-tab workspace switch sync.
 * When one tab switches workspace (shared localStorage tokens), other tabs soft-
 * remount into the new workspace — never keep A data with a B token (or vice versa).
 *
 * Self-ignore uses sessionStorage (per-tab). Do NOT key on sessionId: same-browser tabs
 * share one AuthSession until the switch, so sessionId cannot tell switcher from peers.
 */

import {
  storageGet,
  storagePlainGetEither,
  storagePlainRemove,
  storagePlainWrite,
  storageRemove,
  storageSet,
} from '@/lib/storage'

export const WORKSPACE_SWITCH_STORAGE_KEY = 'erp_workspace_switch'
export const WORKSPACE_SWITCH_TOAST_KEY = 'erp_workspace_switch_toast'
/** Per-tab flag: this tab initiated the switch and must not re-apply its own broadcast. */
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
    return (
      storageGet('workspaceSwitchSelf') === '1' ||
      storagePlainGetEither(WORKSPACE_SWITCH_SELF_KEY) === '1'
    )
  } catch {
    return false
  }
}

export function clearWorkspaceSwitchSelf(): void {
  try {
    storageRemove('workspaceSwitchSelf')
    storagePlainRemove('session', WORKSPACE_SWITCH_SELF_KEY)
  } catch {
    /* ignore */
  }
}

/** Call from the switching tab AFTER writing new tokens, BEFORE soft remount. */
export function broadcastWorkspaceSwitch(input: {
  tenantId: string
  name: string
  sessionId?: string
}) {
  try {
    storageSet('workspaceSwitchSelf', '1')
    storagePlainWrite('session', WORKSPACE_SWITCH_SELF_KEY, '1')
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
    storageSet('workspaceSwitch', payload)
    storagePlainWrite('local', WORKSPACE_SWITCH_STORAGE_KEY, JSON.stringify(payload))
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

/**
 * Other tabs: on BroadcastChannel or storage event, soft-remount into the new workspace.
 * The switching tab sets WORKSPACE_SWITCH_SELF_KEY and ignores its own events.
 */
export function installWorkspaceSwitchListener(opts: {
  /** Soft remount (preferred). Receives the broadcast payload. */
  onSwitch?: (msg: WorkspaceSwitchBroadcast) => void
  /** @deprecated Prefer onSwitch. Kept for tests / fallback. */
  onReload?: (name: string) => void
}): () => void {
  const handle = (msg: WorkspaceSwitchBroadcast) => {
    if (isSelfSwitchingTab()) return
    if (opts.onSwitch) {
      opts.onSwitch(msg)
      return
    }
    if (opts.onReload) {
      opts.onReload(msg.name)
      return
    }
    // Last-resort fallback if no soft handler was registered.
    try {
      storageSet('workspaceSwitchToast', msg.name)
      storageSet('workspaceSwitching', {
        tenantId: msg.tenantId || 'peer',
        name: msg.name,
        logo: null,
        startedAt: Date.now(),
      })
    } catch {
      /* ignore */
    }
    window.location.reload()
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
    if (ev.key !== WORKSPACE_SWITCH_STORAGE_KEY && !ev.key?.startsWith('erp.workspaceSwitch.')) return
    if (!ev.newValue) return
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

/** After peer soft remount / legacy reload, show “Vous êtes dans X” once. */
export function consumeWorkspaceSwitchToast(): string | null {
  try {
    const name = storageGet<string>('workspaceSwitchToast') ?? storagePlainGetEither(WORKSPACE_SWITCH_TOAST_KEY)
    if (!name) return null
    storageRemove('workspaceSwitchToast')
    storagePlainRemove('session', WORKSPACE_SWITCH_TOAST_KEY)
    return name
  } catch {
    return null
  }
}

export function stashWorkspaceSwitchToast(name: string): void {
  try {
    storageSet('workspaceSwitchToast', name)
    storagePlainWrite('session', WORKSPACE_SWITCH_TOAST_KEY, name)
  } catch {
    /* ignore */
  }
}