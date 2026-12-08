// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { __storageTestReset, storageSet } from '@/lib/storage'
import {
  WORKSPACE_SWITCH_SELF_KEY,
  WORKSPACE_SWITCH_STORAGE_KEY,
  broadcastWorkspaceSwitch,
  consumeWorkspaceSwitchToast,
  installWorkspaceSwitchListener,
} from '@/lib/workspace-sync'

class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = []
  name: string
  onmessage: ((ev: MessageEvent) => void) | null = null
  constructor(name: string) {
    this.name = name
    FakeBroadcastChannel.instances.push(this)
  }
  postMessage(data: unknown) {
    for (const other of FakeBroadcastChannel.instances) {
      if (other === this) continue
      other.onmessage?.({ data } as MessageEvent)
    }
  }
  close() {
    FakeBroadcastChannel.instances = FakeBroadcastChannel.instances.filter((c) => c !== this)
  }
}

describe('workspace-sync cross-tab', () => {
  const originalBC = globalThis.BroadcastChannel

  beforeEach(() => {
    FakeBroadcastChannel.instances = []
    // @ts-expect-error test double
    globalThis.BroadcastChannel = FakeBroadcastChannel
    sessionStorage.clear()
    localStorage.clear()
    __storageTestReset()
  })

  afterEach(() => {
    globalThis.BroadcastChannel = originalBC
    vi.restoreAllMocks()
  })

  it('broadcast writes storage + notifies other channel subscribers', () => {
    const seen: unknown[] = []
    const bc = new BroadcastChannel('afterlead-workspace')
    bc.onmessage = (ev) => seen.push(ev.data)

    broadcastWorkspaceSwitch({
      tenantId: 't-b',
      name: 'WMS Demo',
      sessionId: 'sid-new',
    })

    expect(JSON.parse(localStorage.getItem(WORKSPACE_SWITCH_STORAGE_KEY) ?? '{}')).toMatchObject({
      type: 'workspace-switch',
      tenantId: 't-b',
      name: 'WMS Demo',
      sessionId: 'sid-new',
    })
    expect(sessionStorage.getItem(WORKSPACE_SWITCH_SELF_KEY)).toBe('1')
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ type: 'workspace-switch', tenantId: 't-b', name: 'WMS Demo' })
    bc.close()
  })

  it('other tab listener soft-switches; switching tab ignores via sessionStorage', () => {
    sessionStorage.clear()
    const onSwitchPeer = vi.fn()
    const unsubPeer = installWorkspaceSwitchListener({ onSwitch: onSwitchPeer })

    const payload = {
      type: 'workspace-switch',
      tenantId: 't-b',
      name: 'WMS Demo (test)',
      sessionId: 'sid-new',
      at: Date.now(),
    }
    const bc = new BroadcastChannel('afterlead-workspace')
    bc.postMessage(payload)
    expect(onSwitchPeer).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 't-b', name: 'WMS Demo (test)' }),
    )
    unsubPeer()
    bc.close()

    sessionStorage.setItem(WORKSPACE_SWITCH_SELF_KEY, '1')
    const onSwitchSelf = vi.fn()
    const unsubSelf = installWorkspaceSwitchListener({ onSwitch: onSwitchSelf })
    broadcastWorkspaceSwitch({
      tenantId: 't-b',
      name: 'WMS Demo (test)',
      sessionId: 'sid-new',
    })
    expect(onSwitchSelf).not.toHaveBeenCalled()
    unsubSelf()
  })

  it('storage event also triggers soft switch for other tabs', () => {
    const onSwitch = vi.fn()
    const unsub = installWorkspaceSwitchListener({ onSwitch })

    const payload = {
      type: 'workspace-switch',
      tenantId: 't-b',
      name: 'Espace B',
      sessionId: 'sid-new',
      at: Date.now(),
    }
    localStorage.setItem(WORKSPACE_SWITCH_STORAGE_KEY, JSON.stringify(payload))
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: WORKSPACE_SWITCH_STORAGE_KEY,
        newValue: JSON.stringify(payload),
      }),
    )
    expect(onSwitch).toHaveBeenCalledWith(expect.objectContaining({ name: 'Espace B' }))
    unsub()
  })

  it('legacy onReload still works when onSwitch is absent', () => {
    const reload = vi.fn()
    const unsub = installWorkspaceSwitchListener({ onReload: reload })
    const bc = new BroadcastChannel('afterlead-workspace')
    bc.postMessage({
      type: 'workspace-switch',
      tenantId: 't-b',
      name: 'Legacy',
      at: Date.now(),
    })
    expect(reload).toHaveBeenCalledWith('Legacy')
    unsub()
    bc.close()
  })

  it('consumeWorkspaceSwitchToast reads once', () => {
    storageSet('workspaceSwitchToast', 'Vea')
    expect(consumeWorkspaceSwitchToast()).toBe('Vea')
    expect(consumeWorkspaceSwitchToast()).toBeNull()
  })
})
