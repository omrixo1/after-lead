/* i18n-ignore-file — dev-only console diagnostics, not user-facing UI. */
import { useEffect } from 'react'

const LOG_PREFIX = '[skeleton-align]'
const BLOCK_IDS = ['header', 'tabs', 'kpi', 'table'] as const
type BlockId = (typeof BLOCK_IDS)[number]

type BlockMetrics = { top: number; height: number }

/**
 * Dev-only: when a route skeleton is replaced by content, assert the first
 * four blocks (header, tabs, KPI, table head) match top AND height (±1 px).
 */
export function useSkeletonAlignDevCheck(enabled = import.meta.env.DEV) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return

    const main = () => document.querySelector('main')
    let lastSkeleton: Map<BlockId, BlockMetrics> | null = null
    let lastPath = location.pathname

    const measureBlocks = (root: Element | null): Map<BlockId, BlockMetrics> => {
      const out = new Map<BlockId, BlockMetrics>()
      if (!root) return out
      for (const id of BLOCK_IDS) {
        const el = root.querySelector(`[data-skeleton-block="${id}"]`) as HTMLElement | null
        if (!el) continue
        const r = el.getBoundingClientRect()
        if (r.height <= 0) continue
        out.set(id, { top: r.top, height: r.height })
      }
      return out
    }

    const pageName = () => location.pathname.replace(/\/+$/, '') || '/app'

    const tick = () => {
      const el = main()
      if (!el) return
      if (location.pathname !== lastPath) {
        lastPath = location.pathname
        lastSkeleton = null
      }
      const busy = Boolean(
        el.querySelector('[aria-busy="true"], [class*="skeleton-root"]:not(.skeleton-crossfade-out)'),
      )
      const blocks = measureBlocks(el)
      if (blocks.size === 0) return
      if (busy) {
        lastSkeleton = blocks
        return
      }
      if (lastSkeleton == null || lastSkeleton.size === 0) return

      const name = pageName()
      let ok = true
      for (const id of BLOCK_IDS) {
        const sk = lastSkeleton.get(id)
        const ct = blocks.get(id)
        if (!sk || !ct) continue
        const dTop = Math.abs(ct.top - sk.top)
        const dH = Math.abs(ct.height - sk.height)
        if (dTop > 1 || dH > 1) {
          ok = false
          console.warn(
            `${LOG_PREFIX} ${name} block="${id}": skeleton top=${sk.top.toFixed(1)} h=${sk.height.toFixed(1)} → content top=${ct.top.toFixed(1)} h=${ct.height.toFixed(1)} (Δtop=${dTop.toFixed(1)} Δh=${dH.toFixed(1)}; expected ≤1)`,
          )
        }
      }
      if (ok && import.meta.env.DEV) {
        const ids = BLOCK_IDS.filter((id) => lastSkeleton!.has(id) && blocks.has(id))
        console.info(`${LOG_PREFIX} ok ${name}: ${ids.join(', ') || 'no shared blocks'}`)
      }
      lastSkeleton = null
    }

    const mo = new MutationObserver(() => {
      requestAnimationFrame(tick)
    })
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-busy', 'class'],
    })
    window.addEventListener('popstate', tick)
    return () => {
      mo.disconnect()
      window.removeEventListener('popstate', tick)
    }
  }, [enabled])
}
