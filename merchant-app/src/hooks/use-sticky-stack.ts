/* i18n-ignore-file — dev-only console diagnostics, never rendered in UI */
import { useLayoutEffect, type RefObject } from 'react'

const SCROLL_SEL = '[data-sticky-scroll], [data-orders-scroll]'
const HEADER_SEL = '[data-sticky-page-header], [data-orders-page-header]'

type StickyStackOpts = {
  /** Scrollport that owns vertical sticky (`[data-sticky-scroll]` / orders). */
  rootRef?: RefObject<HTMLElement | null>
  /** Optional in-page sticky header (tabs). Absent → `--sticky-header-h: 0`. */
  headerRef?: RefObject<HTMLElement | null>
  /**
   * Sticky block under the page header (toolbar + column header chrome).
   * When set without root/header refs, discovers the scroll root / page header
   * from this element.
   */
  toolbarRef?: RefObject<HTMLElement | null>
}

function writeVar(el: HTMLElement, name: string, px: number) {
  // Exact CSS px — no Math.round / Math.max floors (those caused thead gap).
  el.style.setProperty(name, `${px}px`)
}

/**
 * Single source of truth for sticky offsets on a scroll root.
 * Writes `--sticky-header-h` / `--sticky-toolbar-h` from real getBoundingClientRect()
 * heights. Re-runs on resize, font load, and appearance / text-size class changes.
 */
export function useStickyStack({ rootRef, headerRef, toolbarRef }: StickyStackOpts) {
  useLayoutEffect(() => {
    const resolve = () => {
      const toolbar = toolbarRef?.current ?? null
      const root =
        rootRef?.current ?? (toolbar?.closest(SCROLL_SEL) as HTMLElement | null) ?? null
      const header =
        headerRef?.current ?? (root?.querySelector(HEADER_SEL) as HTMLElement | null) ?? null
      return { root, header, toolbar }
    }

    const observed = new Set<Element>()
    let ro: ResizeObserver
    const ensureObserved = (el: Element | null) => {
      if (!el || observed.has(el)) return
      observed.add(el)
      ro.observe(el)
    }

    const measure = () => {
      const { root, header, toolbar } = resolve()
      if (!root) return
      if (header) {
        writeVar(root, '--sticky-header-h', header.getBoundingClientRect().height)
        ensureObserved(header)
      } else if (headerRef === undefined && !root.querySelector(HEADER_SEL)) {
        // No in-page header: chrome sticks at the top of the scrollport (under shell topbar).
        writeVar(root, '--sticky-header-h', 0)
      }
      if (toolbar) {
        writeVar(root, '--sticky-toolbar-h', toolbar.getBoundingClientRect().height)
        ensureObserved(toolbar)
      }
    }
    ro = new ResizeObserver(measure)

    // No synchronous measure: it would force a layout inside the route's commit. Chrome may also
    // mount one frame later (OrdersRichPage inside the scroll root), so measure from a frame.
    const boot = window.requestAnimationFrame(measure)
    // Reading `fonts.ready` flushes styles; only needed while a font is still loading.
    if (document.fonts?.status === 'loading') void document.fonts.ready.then(() => measure())

    const mo = new MutationObserver(measure)
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style', 'data-text-size', 'data-appearance'],
    })

    window.addEventListener('resize', measure)
    return () => {
      window.cancelAnimationFrame(boot)
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', measure)
      const { root } = resolve()
      // Only clear vars this effect owns.
      if (headerRef) root?.style.removeProperty('--sticky-header-h')
      if (toolbarRef) root?.style.removeProperty('--sticky-toolbar-h')
    }
  }, [rootRef, headerRef, toolbarRef])
}

/**
 * Dev-only: while the sticky chrome is pinned, warn if:
 * - dual sticky: thead.top - toolbar.bottom != 0
 * - unified chrome: any body row peeks above the chrome bottom (rows in the gap)
 */
export function useStickyGapDevCheck(opts: {
  enabled: boolean
  scrollRoot: RefObject<HTMLElement | null>
  /** Toolbar row (tabs) — used for dual-sticky gap math. */
  toolbar: RefObject<HTMLElement | null>
  /** Unified sticky chrome (`[data-dt-sticky-chrome]`) when present. */
  chrome?: RefObject<HTMLElement | null>
  columnHeader: RefObject<HTMLElement | null>
}) {
  useLayoutEffect(() => {
    if (!opts.enabled || !import.meta.env.DEV) return

    let last = ''
    const check = () => {
      const chrome =
        opts.chrome?.current ??
        (opts.toolbar.current?.closest('[data-dt-sticky-chrome]') as HTMLElement | null)
      const root =
        opts.scrollRoot.current ??
        (chrome?.closest(SCROLL_SEL) as HTMLElement | null) ??
        (opts.toolbar.current?.closest(SCROLL_SEL) as HTMLElement | null)
      const toolbar = opts.toolbar.current
      const header =
        opts.columnHeader.current ??
        (chrome?.querySelector('[data-dt-column-header]') as HTMLElement | null)
      if (!root || !toolbar || !header) return

      const headerH = Number.parseFloat(getComputedStyle(root).getPropertyValue('--sticky-header-h')) || 0
      const rootTop = root.getBoundingClientRect().top
      const tr = toolbar.getBoundingClientRect()
      const pinned = Math.abs(tr.top - (rootTop + headerH)) < 1.5
      if (!pinned) return

      if (chrome) {
        // Unified chrome: thead is inside the same sticky block as the toolbar.
        // Positive gap = chips/banner between them (ok). Negative = overlap (bug).
        const hr = header.getBoundingClientRect()
        const gap = hr.top - tr.bottom
        if (gap < -0.5) {
          const msg = `[sticky-gap] thead overlaps toolbar by ${(-gap).toFixed(2)}px (toolbarBottom=${tr.bottom.toFixed(1)} theadTop=${hr.top.toFixed(1)})`
          if (msg !== last) {
            last = msg
            console.warn(msg)
          }
        }
        return
      }

      const hr = header.getBoundingClientRect()
      const gap = hr.top - tr.bottom
      if (Math.abs(gap) > 0.5) {
        const msg = `[sticky-gap] thead.top - toolbar.bottom = ${gap.toFixed(2)}px (toolbarBottom=${tr.bottom.toFixed(1)} theadTop=${hr.top.toFixed(1)})`
        if (msg !== last) {
          last = msg
          console.warn(msg)
        }
      }
    }

    const root =
      opts.scrollRoot.current ?? (opts.toolbar.current?.closest(SCROLL_SEL) as HTMLElement | null)
    root?.addEventListener('scroll', check, { passive: true })
    const ro = new ResizeObserver(check)
    if (opts.toolbar.current) ro.observe(opts.toolbar.current)
    if (opts.chrome?.current) ro.observe(opts.chrome.current)
    check()
    return () => {
      root?.removeEventListener('scroll', check)
      ro.disconnect()
    }
  }, [opts.enabled, opts.scrollRoot, opts.toolbar, opts.chrome, opts.columnHeader])
}
