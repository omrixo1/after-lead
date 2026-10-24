import { useEffect, useRef } from 'react'

import { useMotionEnabled } from '@afterlead/ui'

type AskAiDotsCanvasProps = {
  active: boolean
  className?: string
}

/**
 * Grille de points GPU-friendly (un canvas, DPR-aware).
 * Masque radial derrière le hero, respiration, dérive lente, glow curseur.
 */
export function AskAiDotsCanvas({ active, className }: AskAiDotsCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const motionEnabled = useMotionEnabled()
  const ptr = useRef({ x: -9999, y: -9999, tx: -9999, ty: -9999, touch: false })
  const rafRef = useRef(0)
  const t0 = useRef(performance.now())

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true })
    if (!ctx) return

    let w = 0
    let h = 0
    let dpr = 1
    let running = false
    let visible = !document.hidden
    let dark = document.documentElement.classList.contains('dark')
    let frame = 0

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const rect = parent.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = Math.max(1, Math.floor(rect.width))
      h = Math.max(1, Math.floor(rect.height))
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      dark = document.documentElement.classList.contains('dark')
    }

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        ptr.current.touch = true
        ptr.current.tx = -9999
        ptr.current.ty = -9999
        return
      }
      ptr.current.touch = false
      const rect = canvas.getBoundingClientRect()
      ptr.current.tx = e.clientX - rect.left
      ptr.current.ty = e.clientY - rect.top
    }
    const onLeave = () => {
      ptr.current.tx = -9999
      ptr.current.ty = -9999
    }

    const draw = (now: number) => {
      if (!running) return
      frame++
      const elapsed = (now - t0.current) / 1000
      ptr.current.x += (ptr.current.tx - ptr.current.x) * 0.14
      ptr.current.y += (ptr.current.ty - ptr.current.y) * 0.14

      // Skip alternate frames when idle (no cursor glow) — ambient is slow
      const glowOn =
        motionEnabled && !ptr.current.touch && ptr.current.x > -1000
      if (!glowOn && frame % 2 === 1) {
        rafRef.current = requestAnimationFrame(draw)
        return
      }

      ctx.clearRect(0, 0, w, h)

      const baseAlpha = dark ? 0.14 : 0.1
      const breath = motionEnabled
        ? 0.35 + 0.075 * (1 + Math.sin(elapsed * ((Math.PI * 2) / 6)))
        : 0.42
      const driftX = motionEnabled ? Math.sin(elapsed * ((Math.PI * 2) / 20)) * 28 : 0
      const driftY = motionEnabled ? Math.cos(elapsed * ((Math.PI * 2) / 20)) * 18 : 0
      const cx = w * 0.5 + driftX
      const cy = h * 0.22 + driftY
      const maskR = Math.max(w, h) * 0.55
      const maskR2 = maskR * maskR
      const gap = 16
      const px = ptr.current.x
      const py = ptr.current.y
      const fill = dark ? '255,255,255' : '13,13,13'
      const bottomDenom = h * 0.92
      const size = 1

      for (let y = gap / 2; y < h; y += gap) {
        const bottom = Math.max(0, 1 - y / bottomDenom)
        if (bottom < 0.04) continue
        const dy = y - cy
        for (let x = gap / 2; x < w; x += gap) {
          const dx = x - cx
          const dist2 = dx * dx + dy * dy
          if (dist2 > maskR2) continue
          const radial = 1 - Math.sqrt(dist2) / maskR
          let a = baseAlpha * breath * radial * bottom

          if (glowOn) {
            const gx = x - px
            const gy = y - py
            const gd2 = gx * gx + gy * gy
            if (gd2 < 14400) {
              a = Math.min(0.85, a + (1 - Math.sqrt(gd2) / 120) * 0.45 * breath)
            }
          }

          if (a < 0.02) continue
          ctx.fillStyle = `rgba(${fill},${a.toFixed(3)})`
          ctx.fillRect(x, y, size, size)
        }
      }

      rafRef.current = requestAnimationFrame(draw)
    }

    const start = () => {
      if (running || !active || !visible) return
      running = true
      rafRef.current = requestAnimationFrame(draw)
    }
    const stop = () => {
      running = false
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      ctx.clearRect(0, 0, w, h)
    }

    const onVis = () => {
      visible = !document.hidden
      if (visible && active) start()
      else stop()
    }

    resize()
    const ro = new ResizeObserver(resize)
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    window.addEventListener('pointermove', onPointer, { passive: true })
    canvas.addEventListener('pointerleave', onLeave)
    document.addEventListener('visibilitychange', onVis)

    if (active && visible) start()
    else stop()

    return () => {
      stop()
      ro.disconnect()
      window.removeEventListener('pointermove', onPointer)
      canvas.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [active, motionEnabled])

  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-hidden
    />
  )
}
