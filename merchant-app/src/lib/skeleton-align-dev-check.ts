/* i18n-ignore-file — dev-only console diagnostics, not user-facing UI. */
import { useEffect } from 'react'

const LOG_PREFIX = '[skeleton-align]'

/**
 * Dev-only: when a route skeleton is replaced by content, assert the first
 * skeleton block's top equals the first content block's top (±1 px).
 */
export function useSkeletonAlignDevCheck(enabled = import.meta.env.DEV) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return

    const main = () => document.querySelector('main')
    let lastSkeletonTop: number | null = null
    let lastPath = location.pathname

    const firstBlockTop = (root: Element | null): number | null => {
      if (!root) return null
      const busy = root.querySelector('[aria-busy="true"], [class*="skeleton-root"]') as HTMLElement | null
      if (busy) {
        const r = busy.getBoundingClientRect()
        return r.height > 0 ? r.top : null
      }
      const content = root.querySelector(
        '[data-page-scroll], [data-sticky-scroll], section, article',
      ) as HTMLElement | null
      if (!content) return null
      const r = content.getBoundingClientRect()
      return r.height > 0 ? r.top : null
    }

    const tick = () => {
      const el = main()
      if (!el) return
      if (location.pathname !== lastPath) {
        lastPath = location.pathname
        lastSkeletonTop = null
      }
      const busy = Boolean(el.querySelector('[aria-busy="true"], [class*="skeleton-root"]:not(.skeleton-crossfade-out)'))
      const top = firstBlockTop(el)
      if (top == null) return
      if (busy) {
        lastSkeletonTop = top
        return
      }
      if (lastSkeletonTop == null) return
      const delta = Math.abs(top - lastSkeletonTop)
      if (delta > 1) {
        console.warn(
          `${LOG_PREFIX} first block top mismatch on ${location.pathname}: skeleton=${lastSkeletonTop.toFixed(1)} content=${top.toFixed(1)} Δ=${delta.toFixed(1)}px (expected ≤1)`,
        )
      } else if (import.meta.env.DEV) {
        console.info(
          `${LOG_PREFIX} ok ${location.pathname}: skeleton=${lastSkeletonTop.toFixed(1)} content=${top.toFixed(1)}`,
        )
      }
      lastSkeletonTop = null
    }

    const mo = new MutationObserver(() => {
      requestAnimationFrame(tick)
    })
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy', 'class'] })
    window.addEventListener('popstate', tick)
    return () => {
      mo.disconnect()
      window.removeEventListener('popstate', tick)
    }
  }, [enabled])
}
