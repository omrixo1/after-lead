import { useLayoutEffect, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

function anchorBox(anchorRef: RefObject<HTMLElement | null>) {
  const el = anchorRef.current
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { top: r.bottom + 6, left: r.left, width: r.width }
}

/**
 * Results list as a fixed overlay: never pushes the page, max height + scroll, anchored to the input.
 * Inside a Radix dialog / sheet it portals into that dialog node: outside it the modal would block pointer events and
 * treat a click on an option as an outside click.
 */
export function AddressSearchOverlay({
  open,
  anchorRef,
  id,
  children,
}: {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  id: string
  children: ReactNode
}) {
  const [, setTick] = useState(0)

  useLayoutEffect(() => {
    if (!open) return
    const update = () => setTick((n) => n + 1)
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [open, anchorRef])

  const box = open ? anchorBox(anchorRef) : null
  if (!open || !box) return null
  return createPortal(
    <div
      id={id}
      data-testid="address-search-overlay"
      className="fixed z-[80] max-h-64 overflow-y-auto overflow-x-hidden rounded-xl border border-surface-border bg-card p-1 shadow-lg"
      style={{ top: box.top, left: box.left, width: box.width }}
    >
      {children}
    </div>,
    anchorRef.current?.closest('[data-slot="dialog-content"]') ??
      anchorRef.current?.closest('[data-slot="sheet-content"]') ??
      document.body,
  )
}
