/** Inlined card-clip scan for Playwright (mirrors src/lib/card-clip-check.ts). */

export type ClipHit = {
  tag: string
  className: string
  radius: number
  gap: { top: number; right: number; bottom: number; left: number }
  clipOverflow: string
  clipTag: string
  clipClass: string
}

/** Runs in the browser via page.evaluate. */
export function browserScanClips(gapTol = 2): ClipHit[] {
  const SCROLLPORT = new Set(['auto', 'scroll', 'overlay'])
  function parseRadiusPx(value: string): number {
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
  const hits: ClipHit[] = []
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
    if (!el.getClientRects().length) continue
    if (el.closest('.sidebar-nav-scroll, [data-al-sidebar], nav[aria-label]')) continue
    const style = getComputedStyle(el)
    const radius = parseRadiusPx(style.borderRadius)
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
    if (!(gap.top <= gapTol || gap.right <= gapTol || gap.bottom <= gapTol || gap.left <= gapTol)) continue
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
