import { useCallback, useEffect, useRef, type RefObject } from 'react'

import { cn } from '@/lib/utils'

const SPACING = 12
const DOT_RADIUS = 1.1
/** Rayon d'influence du survol (px) — zone large type Cloudflare */
const HOVER_SIGMA = 78
const HOVER_MAX_DIST = HOVER_SIGMA * 2.8
const POINTER_LERP = 0.11
const FADE_IN = 0.09
const FADE_OUT = 0.055
const MAX_ALPHA = 0.52
const ORANGE = { r: 252, g: 90, b: 49 }

type Dot = { x: number; y: number }

function buildDots(width: number, height: number): Dot[] {
  if (width <= 0 || height <= 0) return []
  const dots: Dot[] = []
  const offsetX = (width % SPACING) / 2
  const offsetY = (height % SPACING) / 2
  for (let y = offsetY; y < height; y += SPACING) {
    for (let x = offsetX; x < width; x += SPACING) {
      dots.push({ x, y })
    }
  }
  return dots
}

function readDotBaseColor(): { rgb: [number, number, number]; alpha: number } {
  const isDark = document.documentElement.classList.contains('dark')
  return isDark
    ? { rgb: [140, 140, 140], alpha: 0.045 }
    : { rgb: [148, 163, 184], alpha: 0.14 }
}

/** Dégradé gaussien doux — halo large et progressif */
function hoverMix(dist: number): number {
  if (dist >= HOVER_MAX_DIST) return 0
  const gaussian = Math.exp(-(dist * dist) / (2 * HOVER_SIGMA * HOVER_SIGMA))
  const edge = 1 - dist / HOVER_MAX_DIST
  const smoothEdge = edge * edge * (3 - 2 * edge)
  return gaussian * 0.85 + smoothEdge * 0.15
}

type AskAiDotBackgroundProps = {
  containerRef: RefObject<HTMLElement | null>
  className?: string
}

export function AskAiDotBackground({ containerRef, className }: AskAiDotBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dotsRef = useRef<Dot[]>([])
  const targetPointerRef = useRef({ x: -9999, y: -9999, active: false })
  const smoothPointerRef = useRef({ x: -9999, y: -9999 })
  const influenceRef = useRef(0)
  const frameRef = useRef(0)
  const sizeRef = useRef({ width: 0, height: 0 })

  const paint = useCallback(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const width = container.clientWidth
    const height = container.clientHeight
    if (width <= 0 || height <= 0) return

    if (sizeRef.current.width !== width || sizeRef.current.height !== height) {
      sizeRef.current = { width, height }
      dotsRef.current = buildDots(width, height)
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    const { rgb: baseRgb, alpha: baseAlpha } = readDotBaseColor()
    const { x: mx, y: my } = smoothPointerRef.current
    const influence = influenceRef.current

    for (const dot of dotsRef.current) {
      let mix = 0
      if (influence > 0.001) {
        const dx = dot.x - mx
        const dy = dot.y - my
        mix = hoverMix(Math.hypot(dx, dy)) * influence
      }

      const alpha = baseAlpha + mix * (MAX_ALPHA - baseAlpha)
      const r = Math.round(baseRgb[0] + mix * (ORANGE.r - baseRgb[0]))
      const g = Math.round(baseRgb[1] + mix * (ORANGE.g - baseRgb[1]))
      const b = Math.round(baseRgb[2] + mix * (ORANGE.b - baseRgb[2]))

      ctx.beginPath()
      ctx.arc(dot.x, dot.y, DOT_RADIUS, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`
      ctx.fill()
    }
  }, [containerRef])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const syncDots = () => {
      const width = container.clientWidth
      const height = container.clientHeight
      sizeRef.current = { width, height }
      dotsRef.current = buildDots(width, height)
    }

    syncDots()

    const resizeObserver = new ResizeObserver(syncDots)
    resizeObserver.observe(container)

    const onPointerMove = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect()
      targetPointerRef.current = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        active: true,
      }
    }

    const onPointerLeave = () => {
      targetPointerRef.current.active = false
    }

    container.addEventListener('pointermove', onPointerMove)
    container.addEventListener('pointerleave', onPointerLeave)

    const themeObserver = new MutationObserver(() => {
      /* repaint on next tick */
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })

    const tick = () => {
      const target = targetPointerRef.current
      const smooth = smoothPointerRef.current

      if (target.active) {
        influenceRef.current = Math.min(1, influenceRef.current + FADE_IN)
        smooth.x += (target.x - smooth.x) * POINTER_LERP
        smooth.y += (target.y - smooth.y) * POINTER_LERP
      } else {
        influenceRef.current = Math.max(0, influenceRef.current - FADE_OUT)
      }

      paint()
      frameRef.current = requestAnimationFrame(tick)
    }

    frameRef.current = requestAnimationFrame(tick)

    return () => {
      resizeObserver.disconnect()
      container.removeEventListener('pointermove', onPointerMove)
      container.removeEventListener('pointerleave', onPointerLeave)
      themeObserver.disconnect()
      cancelAnimationFrame(frameRef.current)
    }
  }, [containerRef, paint])

  return (
    <canvas
      ref={canvasRef}
      className={cn('pointer-events-none absolute inset-0 z-0 h-full w-full', className)}
      aria-hidden
    />
  )
}
