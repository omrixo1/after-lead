import { useEffect, useRef, useState } from 'react'

import { createFrameReader, drawMirrored, scanFrame } from '@/components/scan/camera-decode'
import { useI18n } from '@/lib/i18n'

type Props = {
  /** Caméra uniquement quand l’utilisateur a activé le bouton. */
  active: boolean
  elementId: string
  onDecode: (text: string) => void
  className?: string
}

/** Longest side of the picture given to the decoder: enough for a label barcode, light for a laptop. */
const MAX_WIDTH = 1280
/** Pause between two readings (the loop never overlaps itself). */
const TICK_MS = 140

/**
 * Caméra de scan : lit le code-barres (Code 128) ET le QR de l’étiquette sur toute l’image (code-barres prioritaire
 * si les deux sont visibles), y compris quand la caméra frontale d’un portable renvoie une image en miroir.
 * Démarre seulement si `active`; `onDecode` passe par une ref : la douchette ne relance pas la caméra.
 */
export function QrCameraPane({ active, elementId, onDecode, className }: Props) {
  const { t } = useI18n()
  const onDecodeRef = useRef(onDecode)
  onDecodeRef.current = onDecode
  const videoRef = useRef<HTMLVideoElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [startError, setStartError] = useState(false)

  useEffect(() => {
    if (!active) return
    const video = videoRef.current
    if (!video) return

    let disposed = false
    let stream: MediaStream | null = null
    let timer: number | undefined
    setStartError(false)

    const stopStream = () => {
      stream?.getTracks().forEach((track) => track.stop())
      stream = null
    }

    void (async () => {
      try {
        const opened = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
        if (disposed) {
          opened.getTracks().forEach((track) => track.stop())
          return
        }
        stream = opened
        video.srcObject = opened
        await video.play()
        const reader = await createFrameReader()
        if (disposed) return

        const canvas = document.createElement('canvas')
        const flipped = document.createElement('canvas')
        let tick = 0

        const loop = async () => {
          if (disposed) return
          try {
            if (video.readyState >= 2 && video.videoWidth > 0) {
              const scale = Math.min(1, MAX_WIDTH / video.videoWidth)
              canvas.width = Math.round(video.videoWidth * scale)
              canvas.height = Math.round(video.videoHeight * scale)
              canvas.getContext('2d', { willReadFrequently: true })?.drawImage(video, 0, 0, canvas.width, canvas.height)
              const text = await scanFrame((mirrored) => {
                if (!mirrored) return reader(canvas)
                drawMirrored(canvas, flipped)
                return reader(flipped)
              }, tick)
              tick += 1
              if (text && !disposed) onDecodeRef.current(text)
            }
          } catch {
            /* one bad frame never stops the camera */
          }
          if (!disposed) timer = window.setTimeout(() => void loop(), TICK_MS)
        }
        void loop()
      } catch {
        if (!disposed) setStartError(true)
      }
    })()

    return () => {
      disposed = true
      if (timer !== undefined) window.clearTimeout(timer)
      stopStream()
      video.srcObject = null
    }
  }, [active, attempt])

  if (!active) return null

  return (
    <div className={className} id={elementId}>
      <video ref={videoRef} playsInline muted autoPlay className="block max-h-64 w-full bg-black object-cover" />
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
