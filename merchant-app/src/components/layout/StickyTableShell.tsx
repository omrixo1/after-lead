import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react'

import { useStickyGapDevCheck, useStickyStack } from '@/hooks/use-sticky-stack'
import { PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { cn } from '@/lib/utils'

export const STICKY_SCROLL_ATTR = 'data-sticky-scroll'
export const STICKY_PAGE_HEADER_ATTR = 'data-sticky-page-header'

/**
 * One vertical scrollport for list pages (same pattern as Commandes).
 * Optional sticky `header` (tabs) at top:0; DataTable chrome uses
 * `top: var(--sticky-header-h)` measured by `useStickyStack`.
 */
export function StickyTableShell({
  header,
  children,
  className,
  contentClassName,
  style,
  scrollRef: scrollRefProp,
  /** When false, skip PAGE_SCROLL_PAD (parent workspace already owns gutters). */
  padded = true,
}: {
  /** Sticky row under the shell topbar (e.g. workspace tabs). */
  header?: ReactNode
  children: ReactNode
  className?: string
  contentClassName?: string
  style?: CSSProperties
  /** Optional ref to the shell scrollport (`[data-sticky-scroll]`). */
  scrollRef?: RefObject<HTMLDivElement | null>
  padded?: boolean
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const headerRef = useRef<HTMLElement | null>(null)

  const setScrollRef = useCallback(
    (node: HTMLDivElement | null) => {
      scrollRef.current = node
      if (scrollRefProp) scrollRefProp.current = node
    },
    [scrollRefProp],
  )

  useStickyStack({ rootRef: scrollRef, headerRef: header ? headerRef : undefined })

  // No in-page header → publish 0 so chrome sticks under the shell topbar.
  useLayoutEffect(() => {
    if (header) return
    const root = scrollRef.current
    if (!root) return
    root.style.setProperty('--sticky-header-h', '0px')
  }, [header])

  return (
    <div className={cn('flex h-full min-h-0 flex-col overflow-hidden', className)} style={style}>
      <div
        ref={setScrollRef}
        {...{ [STICKY_SCROLL_ATTR]: '' }}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
      >
        {header ? (
          <header
            ref={headerRef}
            {...{ [STICKY_PAGE_HEADER_ATTR]: '' }}
            className="sticky top-0 z-30 shrink-0 border-b border-surface-border-subtle bg-surface-1"
          >
            {header}
          </header>
        ) : null}
        {/* Pad INSIDE the overflow scroller so card soft shadows never clip at edges. */}
        <div
          data-page-scroll=""
          className={cn('flex min-h-0 flex-col', padded && PAGE_SCROLL_PAD, contentClassName)}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

export type StickyTableChrome = {
  /** Pass to DataTable `stickyTop` — always from measured `--sticky-header-h`. */
  stickyTop: string
  stickyChromeRef: RefObject<HTMLDivElement | null>
  stickyChromeStuck: boolean
  toolbarRowRef: RefObject<HTMLDivElement | null>
}

/**
 * Unified sticky frame for custom / Finance tables (toolbar + column header).
 * Prefer DataTable `stickyAddon` when the page already uses DataTable.
 */
export function StickyChromeFrame({
  chrome,
  toolbar,
  children,
  className,
}: {
  chrome: StickyTableChrome
  toolbar: ReactNode
  /** Column header row(s) — typically a thead chrome strip (prefer DataTable). */
  children: ReactNode
  className?: string
}) {
  return (
    <div
      ref={chrome.stickyChromeRef}
      data-dt-sticky-chrome
      className={cn(
        'sticky z-20 bg-card transition-[box-shadow,border-color] duration-150',
        chrome.stickyChromeStuck &&
          'shadow-[0_1px_0_rgba(0,0,0,0.06)] dark:shadow-[0_1px_0_rgba(0,0,0,0.35)]',
        className,
      )}
      style={{ top: chrome.stickyTop }}
    >
      {toolbar}
      {children}
    </div>
  )
}

/**
 * Wire DataTable unified sticky chrome (toolbar slot + column header).
 * Page must live under `[data-sticky-scroll]` or `[data-orders-scroll]`.
 */
export function useStickyTableChrome(): StickyTableChrome {
  const stickyChromeRef = useRef<HTMLDivElement | null>(null)
  const toolbarRowRef = useRef<HTMLDivElement | null>(null)
  const columnHeaderRef = useRef<HTMLElement | null>(null)
  const scrollRootRef = useRef<HTMLElement | null>(null)
  const [stuck, setStuck] = useState(false)

  useStickyStack({ toolbarRef: stickyChromeRef })

  useLayoutEffect(() => {
    const chrome = stickyChromeRef.current
    scrollRootRef.current =
      (chrome?.closest(`[${STICKY_SCROLL_ATTR}], [data-orders-scroll]`) as HTMLElement | null) ?? null
    columnHeaderRef.current =
      (chrome?.querySelector('[data-dt-column-header]') as HTMLElement | null) ?? null
  })

  useStickyGapDevCheck({
    enabled: true,
    scrollRoot: scrollRootRef,
    toolbar: toolbarRowRef,
    chrome: stickyChromeRef,
    columnHeader: columnHeaderRef,
  })

  useEffect(() => {
    const root = scrollRootRef.current
    const chrome = stickyChromeRef.current
    if (!root || !chrome) return
    const headerH = () => {
      const raw = getComputedStyle(root).getPropertyValue('--sticky-header-h').trim()
      const n = Number.parseFloat(raw)
      return Number.isFinite(n) ? n : 0
    }
    const check = () => {
      const top = chrome.getBoundingClientRect().top
      const expected = root.getBoundingClientRect().top + headerH()
      setStuck(Math.abs(top - expected) < 1.5)
    }
    check()
    root.addEventListener('scroll', check, { passive: true })
    const ro = new ResizeObserver(check)
    ro.observe(chrome)
    return () => {
      root.removeEventListener('scroll', check)
      ro.disconnect()
    }
  }, [])

  return {
    stickyTop: 'var(--sticky-header-h, 0px)',
    stickyChromeRef,
    stickyChromeStuck: stuck,
    toolbarRowRef,
  }
}
