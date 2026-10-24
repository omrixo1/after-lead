import { useEffect, useRef } from 'react'

import { useMotionEnabled } from '@afterlead/ui'

type AskAiDotsCanvasProps = {
  active: boolean
  className?: string
  /** Fractions 0–1 — glow idle près du logo (bas-gauche du hero). */
  idleAnchor?: { x: number; y: number }
}

const GAP = 22
const POINTER_GLOW_R = 140
const IDLE_GLOW_R = 110
const LERP = 0.12
const FADE_MS = 400
const POINTER_STOP_MS = 2000
const IDLE_DRIFT_R = 20
const IDLE_PERIOD_S = 12
const ORANGE = { r: 252, g: 90, b: 49 }
const TEXT_MASK_SEL = '.ask-ai-hero-copy'

/**
 * Grille 1px @ 22px, alphas bas (0.06 / 0.07), DPR crisp.
 * Warm glow idle (~110px) + pointeur (~140px). Masque radial sous le titre.
 */
export function AskAiDotsCanvas({
  active,
  className,
  idleAnchor = { x: 0.42, y: 0.22 },
}: AskAiDotsCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const motionEnabled = useMotionEnabled()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: false })
    if (!ctx) return

    let w = 0
    let h = 0
    let dpr = 1
    let running = false
    let visible = !document.hidden
    let dark = document.documentElement.classList.contains('dark')
    let base: HTMLCanvasElement | null = null
    let baseCtx: CanvasRenderingContext2D | null = null
    let prevDirty: { x: number; y: number; w: number; h: number } | null = null
    let t0 = performance.now()
    let raf = 0
    let lastFrame = performance.now()
    let mask = { cx: 0, cy: 0, rx: 0, ry: 0, active: false }

    const coarse =
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches
    const followOk = motionEnabled && !coarse

    const ptr = {
      x: 0,
      y: 0,
      tx: 0,
      ty: 0,
      strength: 0.85,
      targetStrength: 0.85,
      lastMoveAt: 0,
      mode: 'idle' as 'idle' | 'pointer',
      seeded: false,
      glowR: IDLE_GLOW_R,
    }

    const baseChannel = () => (dark ? 255 : 0)
    const baseAlpha = () => (dark ? 0.06 : 0.07)

    const idlePos = (now: number) => {
      const ax = idleAnchor.x * w
      const ay = idleAnchor.y * h
      if (!motionEnabled) return { x: ax, y: ay }
      const t = ((now - t0) / 1000) * ((Math.PI * 2) / IDLE_PERIOD_S)
      return {
        x: ax + Math.cos(t) * IDLE_DRIFT_R,
        y: ay + Math.sin(t * 0.85) * IDLE_DRIFT_R * 0.7,
      }
    }

    const updateMask = () => {
      const root = canvas.parentElement
      const el = root?.querySelector(TEXT_MASK_SEL) as HTMLElement | null
      if (!el || !root) {
        mask.active = false
        return
      }
      const pr = root.getBoundingClientRect()
      const er = el.getBoundingClientRect()
      mask = {
        cx: er.left - pr.left + er.width / 2,
        cy: er.top - pr.top + er.height / 2,
        // Ellipse large : aucun point sur titre / sous-titre / chip
        rx: Math.max(er.width * 0.85 + 48, 150),
        ry: Math.max(er.height * 1.15 + 36, 72),
        active: true,
      }
    }

    /** 0 sous le titre → 1 hors zone (ellipse). */
    const maskFactor = (x: number, y: number) => {
      if (!mask.active || mask.rx < 1 || mask.ry < 1) return 1
      const nx = (x - mask.cx) / mask.rx
      const ny = (y - mask.cy) / mask.ry
      const d = Math.sqrt(nx * nx + ny * ny)
      if (d <= 0.78) return 0
      if (d >= 1) return 1
      return (d - 0.78) / 0.22
    }

    /**
     * Point crisp en pixels device (pas d’AA qui grossit).
     * Diamètre CSS `sizePx` → arrondi à ≥1 px device.
     */
    const fillDot = (
      target: CanvasRenderingContext2D,
      x: number,
      y: number,
      sizePx: number,
      fill: string,
    ) => {
      const diam = Math.max(1, Math.round(sizePx * dpr))
      const cx = Math.round(x * dpr)
      const cy = Math.round(y * dpr)
      const left = cx - Math.floor(diam / 2)
      const top = cy - Math.floor(diam / 2)
      target.save()
      target.setTransform(1, 0, 0, 1, 0, 0)
      target.fillStyle = fill
      // Carré 1×1 (ou N×N) = look « point » net ; pas d’arc anti-aliasé.
      target.fillRect(left, top, diam, diam)
      target.restore()
    }

    const paintBase = () => {
      if (!base || !baseCtx || w < 1 || h < 1) return
      updateMask()
      base.width = Math.floor(w * dpr)
      base.height = Math.floor(h * dpr)
      baseCtx.setTransform(1, 0, 0, 1, 0, 0)
      baseCtx.clearRect(0, 0, base.width, base.height)
      const ch = baseChannel()
      const a = baseAlpha()
      for (let y = GAP / 2; y < h; y += GAP) {
        for (let x = GAP / 2; x < w; x += GAP) {
          const mf = maskFactor(x, y)
          if (mf < 0.04) continue
          fillDot(baseCtx, x, y, 1, `rgba(${ch},${ch},${ch},${(a * mf).toFixed(4)})`)
        }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(base, 0, 0)
      prevDirty = null
    }

    const blitBase = (rx: number, ry: number, rw: number, rh: number) => {
      if (!base) return
      const x = Math.max(0, Math.floor(rx))
      const y = Math.max(0, Math.floor(ry))
      const ww = Math.min(w - x, Math.ceil(rw))
      const hh = Math.min(h - y, Math.ceil(rh))
      if (ww <= 0 || hh <= 0) return
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(
        base,
        Math.floor(x * dpr),
        Math.floor(y * dpr),
        Math.ceil(ww * dpr),
        Math.ceil(hh * dpr),
        Math.floor(x * dpr),
        Math.floor(y * dpr),
        Math.ceil(ww * dpr),
        Math.ceil(hh * dpr),
      )
    }

    const glowBounds = (cx: number, cy: number, r: number) => {
      const pad = r + 6
      return { x: cx - pad, y: cy - pad, w: pad * 2, h: pad * 2 }
    }

    const drawGlow = (cx: number, cy: number, strength: number, rMax: number) => {
      if (strength < 0.02) return
      const r2 = rMax * rMax
      const ch = baseChannel()
      const ba = baseAlpha()
      const x0 = Math.floor((cx - rMax) / GAP) * GAP + GAP / 2
      const y0 = Math.floor((cy - rMax) / GAP) * GAP + GAP / 2

      for (let y = y0; y <= cy + rMax + GAP; y += GAP) {
        if (y < -1 || y > h + 1) continue
        for (let x = x0; x <= cx + rMax + GAP; x += GAP) {
          if (x < -1 || x > w + 1) continue
          const mf = maskFactor(x, y)
          if (mf < 0.04) continue
          const dx = x - cx
          const dy = y - cy
          const d2 = dx * dx + dy * dy
          if (d2 > r2) continue
          const falloff = 1 - Math.sqrt(d2) / rMax
          const glowA = 0.5 * falloff * strength
          if (glowA < 0.01) continue
          const mix = Math.min(1, falloff * strength)
          const size = 1 + 0.6 * mix // 1 → 1.6 CSS px
          const r = Math.round(ch + (ORANGE.r - ch) * mix)
          const g = Math.round(ch + (ORANGE.g - ch) * mix)
          const b = Math.round(ch + (ORANGE.b - ch) * mix)
          const alpha = (ba + (glowA - ba) * mix) * mf
          fillDot(
            ctx,
            x,
            y,
            size,
            `rgba(${r},${g},${b},${Math.min(0.55, Math.max(0, alpha)).toFixed(4)})`,
          )
        }
      }
    }

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const rect = parent.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2.5)
      w = Math.max(1, Math.floor(rect.width))
      h = Math.max(1, Math.floor(rect.height))
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      dark = document.documentElement.classList.contains('dark')
      if (!base) {
        base = document.createElement('canvas')
        baseCtx = base.getContext('2d', { alpha: true })
      }
      paintBase()
      if (!ptr.seeded) {
        const p = idlePos(performance.now())
        ptr.x = ptr.tx = p.x
        ptr.y = ptr.ty = p.y
        ptr.seeded = true
      }
    }

    const onPointer = (e: PointerEvent) => {
      if (!followOk) return
      if (e.pointerType === 'touch') return
      const rect = canvas.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      if (x < 0 || y < 0 || x > w || y > h) {
        if (ptr.mode === 'pointer') {
          ptr.mode = 'idle'
          ptr.targetStrength = 0
          ptr.lastMoveAt = performance.now()
        }
        return
      }
      ptr.tx = x
      ptr.ty = y
      ptr.mode = 'pointer'
      ptr.glowR = POINTER_GLOW_R
      ptr.lastMoveAt = performance.now()
      ptr.targetStrength = 1
      if (!running && active && visible) start()
    }

    const onLeave = () => {
      if (!followOk) return
      ptr.mode = 'idle'
      ptr.targetStrength = 0
      ptr.lastMoveAt = performance.now()
    }

    const tick = (now: number) => {
      if (!running) return
      const dt = Math.min(40, now - lastFrame)
      lastFrame = now
      const fadeStep = dt / FADE_MS

      if (ptr.mode === 'idle' || !followOk) {
        const p = idlePos(now)
        ptr.tx = p.x
        ptr.ty = p.y
        ptr.glowR = IDLE_GLOW_R
        if (ptr.targetStrength < 0.1 && ptr.strength < 0.08) {
          ptr.targetStrength = 0.85
        }
      } else if (now - ptr.lastMoveAt > POINTER_STOP_MS) {
        ptr.targetStrength = 0
        if (ptr.strength < 0.05) {
          ptr.mode = 'idle'
          ptr.glowR = IDLE_GLOW_R
          ptr.targetStrength = 0.85
        }
      }

      if (ptr.strength < ptr.targetStrength) {
        ptr.strength = Math.min(ptr.targetStrength, ptr.strength + fadeStep)
      } else if (ptr.strength > ptr.targetStrength) {
        ptr.strength = Math.max(ptr.targetStrength, ptr.strength - fadeStep)
      }

      if (followOk || motionEnabled) {
        ptr.x += (ptr.tx - ptr.x) * LERP
        ptr.y += (ptr.ty - ptr.y) * LERP
      } else {
        ptr.x = ptr.tx
        ptr.y = ptr.ty
      }

      const activeR = ptr.mode === 'pointer' ? POINTER_GLOW_R : IDLE_GLOW_R
      const next = glowBounds(ptr.x, ptr.y, activeR)
      // Clear + restaure la base (évite l’accumulation alpha source-over)
      const union = prevDirty
        ? {
            x: Math.min(prevDirty.x, next.x),
            y: Math.min(prevDirty.y, next.y),
            w:
              Math.max(prevDirty.x + prevDirty.w, next.x + next.w) -
              Math.min(prevDirty.x, next.x),
            h:
              Math.max(prevDirty.y + prevDirty.h, next.y + next.h) -
              Math.min(prevDirty.y, next.y),
          }
        : next
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(
        Math.floor(union.x * dpr),
        Math.floor(union.y * dpr),
        Math.ceil(union.w * dpr) + 1,
        Math.ceil(union.h * dpr) + 1,
      )
      blitBase(union.x, union.y, union.w, union.h)
      drawGlow(ptr.x, ptr.y, ptr.strength, activeR)
      prevDirty = next

      const settled =
        !motionEnabled &&
        Math.abs(ptr.x - ptr.tx) < 0.5 &&
        Math.abs(ptr.strength - ptr.targetStrength) < 0.01
      if (settled) {
        running = false
        return
      }

      raf = requestAnimationFrame(tick)
    }

    const start = () => {
      if (running || !active || !visible) return
      running = true
      lastFrame = performance.now()
      t0 = performance.now()
      raf = requestAnimationFrame(tick)
    }
    const stop = () => {
      running = false
      if (raf) cancelAnimationFrame(raf)
    }

    const onVis = () => {
      visible = !document.hidden
      if (visible && active) start()
      else stop()
    }

    const onTheme = () => {
      dark = document.documentElement.classList.contains('dark')
      paintBase()
      if (!running && active && visible) start()
    }

    resize()
    // Masque texte après layout du hero
    requestAnimationFrame(() => {
      paintBase()
      if (!running && active && visible) start()
    })

    const ro = new ResizeObserver(() => {
      resize()
      if (!running && active && visible) start()
    })
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    const parent = canvas.parentElement
    parent?.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointermove', onPointer, { passive: true })
    parent?.addEventListener('pointerleave', onLeave)
    document.addEventListener('visibilitychange', onVis)
    const mo = new MutationObserver(onTheme)
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })

    if (active && visible) start()

    return () => {
      stop()
      ro.disconnect()
      mo.disconnect()
      parent?.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointermove', onPointer)
      parent?.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [active, motionEnabled, idleAnchor.x, idleAnchor.y])

  return <canvas ref={canvasRef} className={className} aria-hidden />
}
