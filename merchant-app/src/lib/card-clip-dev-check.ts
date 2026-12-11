/* i18n-ignore-file — dev-only console diagnostics, not user-facing UI. */
import { useEffect } from 'react'

import { findCardClipRisks } from '@/lib/card-clip-check'

const LOG_PREFIX = '[card-clip]'

/**
 * Dev-only: after paint, log any rounded (≥12px) + soft-shadowed element whose
 * rect touches its nearest overflow-clipping ancestor (≤2px gap).
 */
export function useCardClipDevCheck(enabled = import.meta.env.DEV) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return

    let timer = 0
    let lastKey = ''
    const run = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const hits = findCardClipRisks(2)
        const key = hits
          .map((h) => `${h.tag}|${h.className}|${h.gap.left},${h.gap.right},${h.gap.top},${h.gap.bottom}`)
          .join(';')
        if (key === lastKey) return
        lastKey = key
        if (hits.length === 0) {
          console.info(`${LOG_PREFIX} ok — no clipped card shadows`)
          return
        }
        console.warn(
          `${LOG_PREFIX} ${hits.length} element(s) risk clipped card shadow (radius≥12 + outer shadow ≤2px from overflow clip):`,
          hits,
        )
      }, 400)
    }

    run()
    const mo = new MutationObserver(run)
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', run)
    return () => {
      window.clearTimeout(timer)
      mo.disconnect()
      window.removeEventListener('resize', run)
    }
  }, [enabled])
}
