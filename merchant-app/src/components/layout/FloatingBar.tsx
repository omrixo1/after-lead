import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/lib/utils'

/**
 * Bar pinned to the bottom of the *viewport* (never scrolls with the page or
 * the table), horizontally centred on its parent card — so it stays clear of
 * the sidebar. Render it as a child of a `relative` container; the bar itself
 * is portalled to <body> so no ancestor transform/overflow can clip or move it.
 * Children must opt in to pointer events (`pointer-events-auto`).
 */
export function FloatingBar({
  children,
  className,
}: {
  children: ReactNode
  /** Vertical offset from the viewport bottom (default clears a table footer). */
  className?: string
}) {
  const anchorRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ left: number; width: number } | null>(null)

  useLayoutEffect(() => {
    const el = anchorRef.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      setBox((prev) =>
        prev && prev.left === r.left && prev.width === r.width ? prev : { left: r.left, width: r.width },
      )
    }
    // No synchronous measure: it would force a layout inside the route's commit. The observer
    // reports once, after layout and before paint.
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  return (
    <>
      {/* Measures the parent card; renders nothing visible. */}
      <div ref={anchorRef} aria-hidden className="pointer-events-none absolute inset-0" />
      {createPortal(
        <div
          className={cn('pointer-events-none fixed bottom-[72px] z-30 flex justify-center', className)}
          style={box ? { left: box.left, width: box.width } : { insetInline: 0 }}
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  )
}
