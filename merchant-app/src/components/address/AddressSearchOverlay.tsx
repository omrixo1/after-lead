import { useLayoutEffect, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

/** Results list as a fixed overlay: never pushes the page, max height + scroll, anchored to the input. */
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
  const [box, setBox] = useState<{ top: number; left: number; width: number } | null>(null)

  useLayoutEffect(() => {
    if (!open) {
      setBox(null)
      return
    }
    const update = () => {
      const el = anchorRef.current
      if (!el) return
      const r = el.getBoundingClientRect()
      setBox({ top: r.bottom + 6, left: r.left, width: r.width })
    }
    update()
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [open, anchorRef])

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
    document.body,
  )
}
