/* i18n-ignore-file — dev/e2e DOM scanner; strings are selectors and console diagnostics only. */
/**
 * Detects rounded + soft-shadowed elements whose box touches a scrollport
 * (overflow:auto|scroll) — soft outer shadows get clipped at the edges.
 * Shared by the dev overlay and Playwright e2e.
 *
 * Layout `overflow:hidden` wrappers (shell panel, MetricCard chrome) are ignored:
 * they are not scrollports and are not the bug class we fixed (Confirmation /
 * Analytique overflow-auto flush cards).
 */

export type CardClipHit = {
  tag: string
  className: string
  radius: number
  gap: { top: number; right: number; bottom: number; left: number }
  clipOverflow: string
  clipTag: string
  clipClass: string
}

/** True scrollports only — not layout overflow:hidden. */
const SCROLLPORT = new Set(['auto', 'scroll', 'overlay'])

function parseRadiusPx(value: string): number {
  // Use the largest corner (e.g. "20px" or "12px 12px 0 0").
  let max = 0
  for (const part of value.trim().split(/\s+/)) {
    const n = Number.parseFloat(part)
    if (Number.isFinite(n) && n > max) max = n
  }
  return max
}

function hasOuterShadow(shadow: string): boolean {
  const s = shadow.trim()
  if (!s || s === 'none') return false
  // Ignore pure inset stacks (ring-only). Outer soft shadows still count.
  const parts = s.split(/,(?![^(]*\))/)
  return parts.some((p) => !/^\s*inset\b/i.test(p.trim()))
}

function nearestScrollport(el: Element): HTMLElement | null {
  let node: HTMLElement | null = el.parentElement
  while (node && node !== document.documentElement) {
    const style = getComputedStyle(node)
    if (SCROLLPORT.has(style.overflowX) || SCROLLPORT.has(style.overflowY)) return node
    node = node.parentElement
  }
  return null
}

/** Pure DOM scan — safe to `page.evaluate`. */
export function findCardClipRisks(gapTol = 2): CardClipHit[] {
  const hits: CardClipHit[] = []
  const all = document.querySelectorAll<HTMLElement>('body *')
  for (const el of all) {
    if (!el.getClientRects().length) continue
    // Sidebar nav pills live in a scrollport by design — not page cards.
    if (el.closest('.sidebar-nav-scroll, [data-al-sidebar], nav[aria-label]')) continue
    const style = getComputedStyle(el)
    const radius = parseRadiusPx(style.borderRadius)
    // Cards are 12–20px; ignore pills (`rounded-full` → 9999px).
    if (radius < 12 || radius > 48) continue
    if (!hasOuterShadow(style.boxShadow)) continue

    const clip = nearestScrollport(el)
    if (!clip) continue
    const er = el.getBoundingClientRect()
    const cr = clip.getBoundingClientRect()
    const gap = {
      top: er.top - cr.top,
      right: cr.right - er.right,
      bottom: cr.bottom - er.bottom,
      left: er.left - cr.left,
    }
    const touches =
      gap.top <= gapTol || gap.right <= gapTol || gap.bottom <= gapTol || gap.left <= gapTol
    if (!touches) continue

    hits.push({
      tag: el.tagName.toLowerCase(),
      className: (el.className?.toString?.() ?? '').slice(0, 160),
      radius,
      gap: {
        top: Math.round(gap.top * 10) / 10,
        right: Math.round(gap.right * 10) / 10,
        bottom: Math.round(gap.bottom * 10) / 10,
        left: Math.round(gap.left * 10) / 10,
      },
      clipOverflow: `${getComputedStyle(clip).overflowX}/${getComputedStyle(clip).overflowY}`,
      clipTag: clip.tagName.toLowerCase(),
      clipClass: (clip.className?.toString?.() ?? '').slice(0, 120),
    })
  }
  return hits
}

/** Stringified for Playwright `page.evaluate` (no module imports). */
export const FIND_CARD_CLIP_RISKS_SOURCE = String(findCardClipRisks)
