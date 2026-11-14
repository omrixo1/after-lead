import { useCallback, useRef, useState } from 'react'

import {
  completeWmsPack,
  confirmWmsPackLine,
  markWmsPackMissing,
  resetWmsPack,
  scanWmsPack,
  startWmsPack,
  type WmsPackVerification,
} from '@/lib/inventory-api'
import { apiMessageText } from '@/lib/api-text'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { scanBeep } from '@/lib/scan-sounds'

export type WmsPackMissingReason = 'RUPTURE' | 'DAMAGED' | 'NOT_FOUND'

const MISSING_KEYS: Record<WmsPackMissingReason, MessageKey> = {
  RUPTURE: 'wms.pack.missing.rupture',
  DAMAGED: 'wms.pack.missing.damaged',
  NOT_FOUND: 'wms.pack.missing.notFound',
}

type Options = {
  token: string | null
  /** Modal batch : clôture auto quand allDone. Station : manuel. */
  autoCompleteOnAllDone?: boolean
  onPassed?: (pack: WmsPackVerification) => void
}

export function useWmsPackSession({
  token,
  autoCompleteOnAllDone = false,
  onPassed,
}: Options) {
  const { locale, t } = useI18n()
  const [pack, setPack] = useState<WmsPackVerification | null>(null)
  const [orderId, setOrderId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)
  const [wrongFlash, setWrongFlash] = useState(false)

  const clearMessages = () => {
    setError(null)
    setOkMsg(null)
    setWrongFlash(false)
  }

  const startInFlight = useRef<{ id: string; promise: Promise<WmsPackVerification | null> } | null>(null)

  const start = useCallback(
    (id: string): Promise<WmsPackVerification | null> => {
      if (!token || !id) return Promise.resolve(null)
      // One request per order (StrictMode / effect + click double fire).
      if (startInFlight.current?.id === id) return startInFlight.current.promise
      setBusy(true)
      clearMessages()
      const entry: { id: string; promise: Promise<WmsPackVerification | null> } = {
        id,
        promise: Promise.resolve(null),
      }
      entry.promise = (async () => {
        try {
          const v = await startWmsPack(token, id)
          setPack(v)
          setOrderId(id)
          if (v.status === 'PASSED') onPassed?.(v)
          return v
        } catch (e) {
          setError(e instanceof Error ? e.message : t('wms.st.err.load'))
          setPack(null)
          setOrderId('')
          return null
        } finally {
          setBusy(false)
          if (startInFlight.current === entry) startInFlight.current = null
        }
      })()
      startInFlight.current = entry
      return entry.promise
    },
    [token, onPassed, t],
  )

  const complete = useCallback(async () => {
    if (!token || !orderId) return null
    setBusy(true)
    clearMessages()
    try {
      const v = await completeWmsPack(token, orderId)
      setPack(v)
      if (v.status === 'PASSED') {
        scanBeep('ok')
        setOkMsg(t('wms.st.pack.validated'))
        onPassed?.(v)
      } else {
        scanBeep('err')
        setOkMsg(t('wms.st.pack.wrongQty'))
      }
      return v
    } catch (e) {
      scanBeep('warn')
      setError(e instanceof Error ? e.message : t('wms.st.err.confirm'))
      return null
    } finally {
      setBusy(false)
    }
  }, [token, orderId, onPassed, t])

  const scanLine = useCallback(
    async (code: string) => {
      if (!token || !orderId || !code.trim()) return null
      setBusy(true)
      clearMessages()
      try {
        const res = await scanWmsPack(token, orderId, code.trim())
        setPack(res.pack)
        if (res.ok && res.code === 'PREPACK') {
          scanBeep('ok')
          setOkMsg(apiMessageText(res, locale, t))
          if (res.pack.status === 'PASSED') onPassed?.(res.pack)
          return res
        }
        if (res.ok) {
          scanBeep('ok')
          setOkMsg(t('wms.st.pack.scanOk'))
          if (autoCompleteOnAllDone && res.pack.allDone && res.pack.status !== 'PASSED') {
            const done = await completeWmsPack(token, orderId)
            setPack(done)
            if (done.status === 'PASSED') {
              setOkMsg(t('wms.st.pack.validated'))
              onPassed?.(done)
            }
            return { ok: true as const, pack: done, code: res.code, message: apiMessageText(res, locale, t) }
          }
        } else {
          scanBeep('err')
          setWrongFlash(res.code === 'WRONG_ITEM')
          setError(apiMessageText(res, locale, t))
        }
        return res
      } catch (e) {
        scanBeep('err')
        setError(e instanceof Error ? e.message : t('wms.st.err.scan'))
        return null
      } finally {
        setBusy(false)
      }
    },
    [token, orderId, autoCompleteOnAllDone, onPassed, t, locale],
  )

  const markMissing = useCallback(
    async (lineId: string, reason: WmsPackMissingReason) => {
      if (!token || !orderId) return null
      setBusy(true)
      try {
        const v = await markWmsPackMissing(token, orderId, lineId, reason)
        setPack(v)
        setOkMsg(t('wms.st.pack.markedMissing', { reason: t(MISSING_KEYS[reason]) }))
        return v
      } catch (e) {
        setError(e instanceof Error ? e.message : t('wms.st.err.confirm'))
        return null
      } finally {
        setBusy(false)
      }
    },
    [token, orderId, t],
  )

  const confirmLine = useCallback(
    async (lineId: string) => {
      if (!token || !orderId) return null
      setBusy(true)
      clearMessages()
      try {
        const v = await confirmWmsPackLine(token, orderId, lineId)
        setPack(v)
        const line = v.lines.find((l) => l.id === lineId)
        scanBeep('ok')
        setOkMsg(t('wms.st.pack.manualConfirmed', { item: line?.variant?.productTitle || line?.variant?.sku || '' }))
        return v
      } catch (e) {
        scanBeep('warn')
        setError(e instanceof Error ? e.message : t('wms.st.err.confirm'))
        return null
      } finally {
        setBusy(false)
      }
    },
    [token, orderId, t],
  )

  const reset = useCallback(async () => {
    if (!token || !orderId) return null
    setBusy(true)
    try {
      const v = await resetWmsPack(token, orderId)
      setPack(v)
      setOkMsg(t('wms.st.pack.reset'))
      return v
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wms.st.err.confirm'))
      return null
    } finally {
      setBusy(false)
    }
  }, [token, orderId, t])

  const clear = useCallback(() => {
    setPack(null)
    setOrderId('')
    clearMessages()
  }, [])

  return {
    pack,
    orderId,
    busy,
    error,
    okMsg,
    wrongFlash,
    start,
    scanLine,
    markMissing,
    confirmLine,
    complete,
    reset,
    clear,
    setError,
    setOkMsg,
  }
}
