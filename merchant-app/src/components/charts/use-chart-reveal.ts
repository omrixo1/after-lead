import { useEffect, useRef, useState, type RefObject } from 'react'
import { useMotionEnabled } from '@afterlead/ui'

import { CHART_MOTION, applyChartMotionCssVars } from '@/components/charts/chart-tokens'

/** Double-rAF so the reveal never races the first paint / long tasks. */
function afterNextPaint(cb: () => void): () => void {
  let id1 = 0
  let id2 = 0
  let cancelled = false
  id1 = requestAnimationFrame(() => {
    id2 = requestAnimationFrame(() => {
      if (!cancelled) cb()
    })
  })
  return () => {
    cancelled = true
    cancelAnimationFrame(id1)
    cancelAnimationFrame(id2)
  }
}

/**
 * Drives a chart's load reveal (docs/design/loading-spec-shopify.md §4).
 *
 * - First paint of this chart instance (tab/page mount): clip wipe left → right,
 *   even when data came from cache — started after IntersectionObserver (0.2) +
 *   requestAnimationFrame ×2 so it never runs while the page is still painting.
 * - Later dataset changes (period / filter): morph paths (no clip redraw).
 * - Background refetch with the same domain: neither.
 * - prefers-reduced-motion: neither.
 *
 * Attach `hostRef` to the chart root so offscreen charts wait for the viewport.
 */
export function useChartReveal(
  datasetKey: string,
  durationMs: number = CHART_MOTION.lineMs,
  morphMs: number = CHART_MOTION.morphMs,
): {
  run: number
  revealing: boolean
  morphing: boolean
  hostRef: RefObject<HTMLDivElement | null>
} {
  applyChartMotionCssVars()
  const motion = useMotionEnabled()
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [gate, setGate] = useState(!motion)
  const [state, setState] = useState(() => ({
    key: datasetKey,
    clipRun: motion ? 1 : 0,
    morphRun: 0,
    /** True once the chart has been shown (clip finished or painted without motion). */
    shown: !motion,
  }))
  const [doneClip, setDoneClip] = useState(0)
  const [doneMorph, setDoneMorph] = useState(0)

  let { clipRun, morphRun, shown } = state
  if (state.key !== datasetKey) {
    if (!motion) {
      setState({ key: datasetKey, clipRun, morphRun, shown: true })
    } else if (shown || clipRun > 0) {
      morphRun += 1
      setState({ key: datasetKey, clipRun, morphRun, shown: true })
    } else {
      clipRun += 1
      setState({ key: datasetKey, clipRun, morphRun, shown: false })
    }
  }

  // Arm the gate once: in-view (or no host) → double-rAF → reveal.
  useEffect(() => {
    if (!motion) {
      setGate(true)
      return
    }
    let cancelPaint: (() => void) | undefined
    let io: IntersectionObserver | undefined
    let cancelled = false

    const arm = () => {
      cancelPaint?.()
      cancelPaint = afterNextPaint(() => {
        if (!cancelled) setGate(true)
      })
    }

    const el = hostRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      arm()
      return () => {
        cancelled = true
        cancelPaint?.()
      }
    }

    io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io?.disconnect()
          arm()
        }
      },
      { threshold: 0.2 },
    )
    io.observe(el)
    return () => {
      cancelled = true
      io?.disconnect()
      cancelPaint?.()
    }
    // Re-run when a new clip starts so a remounted chart re-arms if needed.
  }, [motion, clipRun])

  const revealing = gate && clipRun > doneClip
  const morphing = morphRun > doneMorph

  useEffect(() => {
    if (!revealing) return
    const id = setTimeout(() => {
      setDoneClip(clipRun)
      setState((s) => ({ ...s, shown: true }))
    }, durationMs + 50)
    return () => clearTimeout(id)
  }, [revealing, clipRun, durationMs])

  useEffect(() => {
    if (!morphing) return
    const id = setTimeout(() => setDoneMorph(morphRun), morphMs + 50)
    return () => clearTimeout(id)
  }, [morphing, morphRun, morphMs])

  return { run: clipRun, revealing, morphing, hostRef }
}

/** Identity of a chart dataset: its x-domain and series set — not the values, which may refresh in place. */
export function chartDatasetKey(
  data: ReadonlyArray<Record<string, unknown>>,
  xKey: string,
  seriesKeys: readonly string[],
): string {
  const first = data.length ? String(data[0]?.[xKey] ?? '') : ''
  const last = data.length ? String(data[data.length - 1]?.[xKey] ?? '') : ''
  return `${data.length}|${first}|${last}|${seriesKeys.join(',')}`
}

/** CSS-safe id for an SVG `url(#…)` reference. */
export function svgSafeId(reactId: string): string {
  return reactId.replace(/[^a-zA-Z0-9_-]/g, '')
}

/** Drop `will-change` after the CSS animation ends (keeps the layer cheap). */
export function clearWillChangeOnEnd(el: Element | null) {
  if (!el || !(el instanceof HTMLElement || el instanceof SVGElement)) return
  el.style.willChange = 'auto'
}
