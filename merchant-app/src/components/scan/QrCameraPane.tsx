import { useLayoutEffect, useRef, useState } from 'react'

import { releaseHtml5Scanner, type Html5ScannerHandle } from '@/components/scan/html5-qr-camera'
import { useI18n } from '@/lib/i18n'

type Props = {
  /** Caméra uniquement quand l’utilisateur a activé le bouton. */
  active: boolean
  elementId: string
  onDecode: (text: string) => void
  className?: string
}

/**
 * Démarre html5-qrcode seulement si `active`.
 * Le nœud reste en place jusqu’à la fin de stop() (y compris StrictMode).
 * `onDecode` passe par une ref : la douchette ne relance pas la caméra.
 */
export function QrCameraPane({ active, elementId, onDecode, className }: Props) {
  const { t } = useI18n()
  const onDecodeRef = useRef(onDecode)
  onDecodeRef.current = onDecode
  const hostRef = useRef<HTMLDivElement>(null)
  const mountedRef = useRef(true)
  const generation = useRef(0)
  const tailRef = useRef<Promise<void>>(Promise.resolve())
  const [hold, setHold] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [startError, setStartError] = useState(false)

  useLayoutEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useLayoutEffect(() => {
    if (!active) return
    const host = hostRef.current
    if (!host) return
    host.id = elementId

    const mine = ++generation.current
    setHold(true)
    setStartError(false)
    let disposed = false
    let scanner: Html5ScannerHandle | null = null
    let releasePromise: Promise<void> | null = null

    const release = () => {
      if (!releasePromise) {
        releasePromise = releaseHtml5Scanner(scanner).catch(() => undefined)
      }
      return releasePromise
    }

    const starting = tailRef.current.catch(() => undefined).then(async () => {
      if (disposed) return
      const { Html5Qrcode } = await import('html5-qrcode')
      if (disposed) return
      const created = new Html5Qrcode(elementId, false)
      scanner = created
      if (disposed) return
      await created.start(
        { facingMode: 'environment' },
        { fps: 8, qrbox: { width: 220, height: 220 } },
        (decoded) => {
          if (!disposed) onDecodeRef.current(decoded)
        },
        () => undefined,
      )
    })

    tailRef.current = starting.catch(() => undefined)

    void starting.catch(() => {
      if (!disposed && mountedRef.current && generation.current === mine) {
        setStartError(true)
      }
    })

    return () => {
      disposed = true
      const node = hostRef.current
      if (node && !node.isConnected) {
        node.hidden = true
        document.body.appendChild(node)
      }
      const done = starting.catch(() => undefined).then(() => release())
      tailRef.current = done
      void done.then(() => {
        if (node && node.parentElement === document.body) node.remove()
        if (mountedRef.current && generation.current === mine) setHold(false)
      })
    }
  }, [active, attempt, elementId])

  if (!active && !hold) return null

  return (
    <div className={className}>
      <div ref={hostRef} />
      {startError ? (
        <div className="flex flex-col items-center gap-2 bg-neutral-950 px-3 py-4 text-center">
          <p className="text-[13px] font-medium text-white">{t('scanUi.crashed')}</p>
          <button
            type="button"
            className="inline-flex h-8 items-center rounded-lg bg-white px-3 text-[12px] font-semibold text-neutral-900"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t('scanUi.retry')}
          </button>
        </div>
      ) : null}
    </div>
  )
}
