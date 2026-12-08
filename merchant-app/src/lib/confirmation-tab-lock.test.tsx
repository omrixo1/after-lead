// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { storageRemove, __storageTestReset } from '@/lib/storage'

import { useConfirmationOrderTabLock } from './confirmation-tab-lock'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = []
  name: string
  listeners: Array<(ev: MessageEvent) => void> = []
  constructor(name: string) {
    this.name = name
    FakeBroadcastChannel.instances.push(this)
  }
  addEventListener(_type: string, listener: (ev: MessageEvent) => void) {
    this.listeners.push(listener)
  }
  removeEventListener(_type: string, listener: (ev: MessageEvent) => void) {
    this.listeners = this.listeners.filter((l) => l !== listener)
  }
  postMessage(data: unknown) {
    for (const other of FakeBroadcastChannel.instances) {
      if (other === this || other.name !== this.name) continue
      for (const listener of other.listeners) listener({ data } as MessageEvent)
    }
  }
  close() {
    FakeBroadcastChannel.instances = FakeBroadcastChannel.instances.filter((c) => c !== this)
  }
}

function probe(orderId: string | null) {
  // Each “tab” in this test shares one window: clear the shared tab id so getTabId() mints a new one.
  try {
    storageRemove('confirmationTabId')
    // Drop the in-memory cache entry so the next getTabId() does not reuse the previous tab.
    __storageTestReset()
    sessionStorage.setItem('al_confirmation_tab_id', `tab-${Math.random().toString(36).slice(2)}`)
  } catch {
    /* ignore */
  }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const state: { foreign: boolean; takeOver: () => void } = { foreign: false, takeOver: () => undefined }
  function Probe() {
    const lock = useConfirmationOrderTabLock(orderId)
    state.foreign = lock.foreign
    state.takeOver = lock.takeOver
    return null
  }
  act(() => {
    root.render(<Probe />)
  })
  return { state, unmount: () => act(() => root.unmount()) }
}

describe('useConfirmationOrderTabLock', () => {
  const originalBc = globalThis.BroadcastChannel

  beforeEach(() => {
    FakeBroadcastChannel.instances = []
    __storageTestReset()
    globalThis.BroadcastChannel = FakeBroadcastChannel as unknown as typeof BroadcastChannel
  })

  afterEach(() => {
    document.body.innerHTML = ''
    FakeBroadcastChannel.instances = []
    globalThis.BroadcastChannel = originalBc
  })

  it('marks the second tab read-only and takeOver resumes control', () => {
    const a = probe('order-1')
    // Ensure the second claim is strictly later than the first.
    const now = Date.now
    let t = now() + 5
    globalThis.Date.now = () => t++
    const b = probe('order-1')
    globalThis.Date.now = now
    act(() => undefined)
    expect(a.state.foreign).toBe(false)
    expect(b.state.foreign).toBe(true)
    act(() => {
      b.state.takeOver()
    })
    expect(b.state.foreign).toBe(false)
    expect(a.state.foreign).toBe(true)
    a.unmount()
    b.unmount()
  })
})