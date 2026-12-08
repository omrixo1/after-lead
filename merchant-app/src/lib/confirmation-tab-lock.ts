import { useCallback, useEffect, useRef, useState } from 'react'

import { storageGet, storageSet } from '@/lib/storage'

const CHANNEL_NAME = 'al-confirmation-order-lock'

type LockMsg =
  | { type: 'claim'; tabId: string; orderId: string; at: number }
  | { type: 'release'; tabId: string; orderId: string }
  | { type: 'takeover'; tabId: string; orderId: string; at: number }

function getTabId(): string {
  try {
    let id = storageGet<string>('confirmationTabId')
    if (!id) {
      id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `tab-${Date.now()}`
      storageSet('confirmationTabId', id)
    }
    return id
  } catch {
    return `tab-${Math.random().toString(36).slice(2)}`
  }
}

function parseMsg(raw: unknown): LockMsg | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (typeof o.tabId !== 'string' || typeof o.orderId !== 'string') return null
  if (o.type === 'release') return { type: 'release', tabId: o.tabId, orderId: o.orderId }
  if (o.type === 'claim' || o.type === 'takeover') {
    const at = typeof o.at === 'number' ? o.at : Date.now()
    return { type: o.type, tabId: o.tabId, orderId: o.orderId, at }
  }
  return null
}

/** BroadcastChannel: one tab owns the displayed confirmation order at a time. */
export function useConfirmationOrderTabLock(orderId: string | null) {
  const tabIdRef = useRef(getTabId())
  const claimAtRef = useRef(0)
  const [foreign, setForeign] = useState(false)
  const ownerRef = useRef<{ tabId: string; at: number } | null>(null)
  const chRef = useRef<BroadcastChannel | null>(null)

  const post = useCallback((msg: LockMsg) => {
    try {
      chRef.current?.postMessage(msg)
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    if (!orderId) {
      setForeign(false)
      ownerRef.current = null
      return
    }

    const myId = tabIdRef.current
    claimAtRef.current = Date.now()
    let ch: BroadcastChannel | null = null
    try {
      ch = new BroadcastChannel(CHANNEL_NAME)
    } catch {
      setForeign(false)
      return
    }
    chRef.current = ch

    const reclaim = () => {
      ch?.postMessage({ type: 'claim', tabId: myId, orderId, at: claimAtRef.current } satisfies LockMsg)
    }

    const onMsg = (ev: MessageEvent) => {
      const msg = parseMsg(ev.data)
      if (!msg || msg.orderId !== orderId) return
      if (msg.type === 'takeover') {
        ownerRef.current = { tabId: msg.tabId, at: msg.at }
        if (msg.tabId === myId) claimAtRef.current = msg.at
        setForeign(msg.tabId !== myId)
        return
      }
      if (msg.type === 'claim') {
        if (msg.tabId === myId) return
        // Strictly earlier claim wins. Same-ms: keep whoever already owns locally (no ping-pong).
        if (msg.at < claimAtRef.current) {
          ownerRef.current = { tabId: msg.tabId, at: msg.at }
          setForeign(true)
          return
        }
        if (msg.at > claimAtRef.current) {
          ownerRef.current = { tabId: myId, at: claimAtRef.current }
          setForeign(false)
          reclaim()
        }
        return
      }
      if (msg.type === 'release' && ownerRef.current?.tabId === msg.tabId) {
        ownerRef.current = { tabId: myId, at: claimAtRef.current }
        setForeign(false)
      }
    }

    ch.addEventListener('message', onMsg)
    ownerRef.current = { tabId: myId, at: claimAtRef.current }
    setForeign(false)
    reclaim()

    return () => {
      ch.removeEventListener('message', onMsg)
      ch.postMessage({ type: 'release', tabId: myId, orderId } satisfies LockMsg)
      ch.close()
      chRef.current = null
      if (ownerRef.current?.tabId === myId) ownerRef.current = null
    }
  }, [orderId])

  const takeOver = useCallback(() => {
    if (!orderId) return
    const myId = tabIdRef.current
    const at = Date.now()
    claimAtRef.current = at
    ownerRef.current = { tabId: myId, at }
    setForeign(false)
    // takeover only — a follow-up claim would make the previous owner reclaim and undo this.
    post({ type: 'takeover', tabId: myId, orderId, at })
  }, [orderId, post])

  return { foreign, takeOver }
}