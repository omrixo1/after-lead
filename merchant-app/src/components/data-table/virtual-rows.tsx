import { useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'

/** Lists longer than this are virtualized. */
export const VIRTUAL_ROWS_MIN = 50

/**
 * Renders only the `<tr>` elements near the viewport (inside the table's own `<tbody>`), with spacer rows
 * keeping the full scroll height. The rows are passed as ready elements: unchanged rows keep their element
 * identity, so a scroll re-render only mounts/unmounts the rows crossing the edges.
 */
export function VirtualTableRows({
  rows,
  colSpan,
  getScrollElement,
  estimateSize,
  overscan = 10,
}: {
  rows: ReactElement[]
  colSpan: number
  /** The vertical scrollport the table lives in. */
  getScrollElement: () => HTMLElement | null
  estimateSize: number
  overscan?: number
}) {
  const topRef = useRef<HTMLTableRowElement>(null)
  const bottomRef = useRef<HTMLTableRowElement>(null)
  const [scrollMargin, setScrollMargin] = useState(0)
  const [noScrollport, setNoScrollport] = useState(false)
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual is not compiler-memoisable; this component is the only consumer.
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement,
    estimateSize: () => estimateSize,
    overscan,
    scrollMargin,
    initialRect: { width: 0, height: typeof window === 'undefined' ? 800 : window.innerHeight },
    getItemKey: (index) => rows[index]?.key ?? index,
  })

  // Offset of the first body row inside the scrollport (page header, KPIs and sticky chrome sit above it);
  // re-measured whenever the scrollport content resizes.
  useLayoutEffect(() => {
    const scroller = getScrollElement()
    if (!scroller) {
      setNoScrollport(true)
      return
    }
    const measure = () => {
      const top = topRef.current
      if (!top) return
      const margin = Math.round(top.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop)
      setScrollMargin((current) => (Math.abs(margin - current) > 1 ? margin : current))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller.firstElementChild ?? scroller)
    return () => observer.disconnect()
  }, [getScrollElement])

  // Real row heights (a row can wrap to two lines of chips).
  useLayoutEffect(() => {
    let el = topRef.current?.nextElementSibling ?? null
    for (const item of virtualizer.getVirtualItems()) {
      if (!el || el === bottomRef.current) break
      el.setAttribute('data-index', String(item.index))
      virtualizer.measureElement(el)
      el = el.nextElementSibling
    }
  })

  if (noScrollport) return <>{rows}</>

  const items = virtualizer.getVirtualItems()
  const first = items[0]
  const last = items[items.length - 1]
  const before = first ? Math.max(0, first.start - scrollMargin) : 0
  const after = last ? Math.max(0, virtualizer.getTotalSize() - (last.end - scrollMargin)) : 0

  return (
    <>
      <tr ref={topRef} aria-hidden data-virtual-spacer>
        <td colSpan={colSpan} style={{ height: before, padding: 0, border: 0 }} />
      </tr>
      {items.map((item) => rows[item.index])}
      <tr ref={bottomRef} aria-hidden data-virtual-spacer>
        <td colSpan={colSpan} style={{ height: after, padding: 0, border: 0 }} />
      </tr>
    </>
  )
}
