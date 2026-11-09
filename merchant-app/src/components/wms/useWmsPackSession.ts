import { useCallback, useState } from 'react'

import {
  completeWmsPack,
  markWmsPackMissing,
  resetWmsPack,
  scanWmsPack,
  startWmsPack,
  type WmsPackVerification,
} from '@/lib/inventory-api'
import { scanBeep } from '@/lib/scan-sounds'

export type WmsPackMissingReason = 'RUPTURE' | 'DAMAGED' | 'NOT_FOUND'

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

  const start = useCallback(
    async (id: string) => {
      if (!token || !id) return null
      setBusy(true)
      clearMessages()
      try {
        const v = await startWmsPack(token, id)
        setPack(v)
        setOrderId(id)
        if (v.status === 'PASSED') onPassed?.(v)
        return v
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Erreur')
        setPack(null)
        setOrderId('')
        return null
      } finally {
        setBusy(false)
      }
    },
    [token, onPassed],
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
        setOkMsg('Colisage validé')
        onPassed?.(v)
      } else {
        scanBeep('err')
        setOkMsg('Échec — quantités incorrectes')
      }
      return v
    } catch (e) {
      scanBeep('warn')
      setError(e instanceof Error ? e.message : 'Erreur clôture')
      return null
    } finally {
      setBusy(false)
    }
  }, [token, orderId, onPassed])

  const scanLine = useCallback(
    async (code: string) => {
      if (!token || !orderId || !code.trim()) return null
      setBusy(true)
      clearMessages()
      try {
        const res = await scanWmsPack(token, orderId, code.trim())
        setPack(res.pack)
        if (res.ok) {
          scanBeep('ok')
          setOkMsg('Scan OK')
          if (autoCompleteOnAllDone && res.pack.allDone && res.pack.status !== 'PASSED') {
            const done = await completeWmsPack(token, orderId)
            setPack(done)
            if (done.status === 'PASSED') {
              setOkMsg('Colisage validé')
              onPassed?.(done)
            }
            return { ok: true as const, pack: done, code: res.code, message: res.message }
          }
        } else {
          scanBeep('err')
          setWrongFlash(res.code === 'WRONG_ITEM')
          setError(res.message)
        }
        return res
      } catch (e) {
        scanBeep('err')
        setError(e instanceof Error ? e.message : 'Scan refusé')
        return null
      } finally {
        setBusy(false)
      }
    },
    [token, orderId, autoCompleteOnAllDone, onPassed],
  )

  const markMissing = useCallback(
    async (lineId: string, reason: WmsPackMissingReason) => {
      if (!token || !orderId) return null
      setBusy(true)
      try {
        const v = await markWmsPackMissing(token, orderId, lineId, reason)
        setPack(v)
        setOkMsg(`Manquant : ${reason}`)
        return v
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Erreur manquant')
        return null
      } finally {
        setBusy(false)
      }
    },
    [token, orderId],
  )

  const reset = useCallback(async () => {
    if (!token || !orderId) return null
    setBusy(true)
    try {
      const v = await resetWmsPack(token, orderId)
      setPack(v)
      setOkMsg('Réinitialisé')
      return v
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur reset')
      return null
    } finally {
      setBusy(false)
    }
  }, [token, orderId])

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
    complete,
    reset,
    clear,
    setError,
    setOkMsg,
  }
}
