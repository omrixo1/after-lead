import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useMotionEnabled } from '@afterlead/ui'

const HEIGHT_MS = 200
const FADE_MS = 120

/**
 * Summary ↔ edit: measured height over 200 ms ease-out, content crossfade 120 ms.
 * Reduced motion switches instantly. Height returns to auto after the tween so the cards below do not jump.
 */
export function AddressCardMode({ mode, children }: { mode: string; children: ReactNode }) {
  const motionOn = useMotionEnabled()
  const innerRef = useRef<HTMLDivElement>(null)
  const prevHeight = useRef<number | null>(null)
  const prevMode = useRef(mode)
  const [height, setHeight] = useState<number | null>(null)
  const [fade, setFade] = useState(1)

  useLayoutEffect(() => {
    const inner = innerRef.current
    if (!inner) return
    const next = inner.scrollHeight
    const modeChanged = prevMode.current !== mode
    prevMode.current = mode
    if (!motionOn || !modeChanged || prevHeight.current == null) {
      prevHeight.current = next
      setHeight(null)
      setFade(1)
      return
    }
    const from = prevHeight.current
    prevHeight.current = next
    setHeight(from)
    setFade(0)
    const frame = window.requestAnimationFrame(() => {
      setFade(1)
      setHeight(next)
    })
    const done = window.setTimeout(() => {
      setHeight(null)
      prevHeight.current = innerRef.current?.scrollHeight ?? next
    }, HEIGHT_MS)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(done)
    }
  }, [mode, motionOn])

  return (
    <div
      style={{
        height: height ?? undefined,
        overflow: height != null ? 'hidden' : undefined,
        transition: motionOn && height != null ? `height ${HEIGHT_MS}ms ease-out` : undefined,
      }}
    >
      <div
        ref={innerRef}
        style={{
          opacity: fade,
          transition: motionOn ? `opacity ${FADE_MS}ms ease-out` : undefined,
        }}
      >
        {children}
      </div>
    </div>
  )
}
