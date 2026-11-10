import { useEffect } from "react"

type Side = "top" | "right" | "bottom" | "left"

const CLOSE_RATIO = 0.33
const CLOSE_VELOCITY_PX_PER_MS = 0.5
const INTENT_PX = 10

/** Un élément qui défile déjà dans l’axe du geste garde la main (tableaux, listes). */
function scrollsAlong(target: EventTarget | null, root: HTMLElement, horizontal: boolean): boolean {
  let el = target instanceof Element ? target : null
  while (el && el !== root) {
    if (el instanceof HTMLElement) {
      const style = getComputedStyle(el)
      const overflow = horizontal ? style.overflowX : style.overflowY
      if (overflow === "auto" || overflow === "scroll") {
        if (horizontal && el.scrollWidth > el.clientWidth) return true
        if (!horizontal && el.scrollTop > 0) return true
      }
    }
    el = el.parentElement
  }
  return false
}

/**
 * Glisser-pour-fermer (toucher uniquement) d’un panneau : le panneau suit le
 * doigt (transform), le fond s’estompe (opacity). Relâché au-delà d’un tiers
 * ou vite : fermeture — l’animation CSS de sortie repart de la position
 * courante. Sinon retour en place.
 */
export function useSwipeToClose(node: HTMLElement | null, side: Side, onClose: (() => void) | null) {
  useEffect(() => {
    if (!node || !onClose) return
    const horizontal = side === "left" || side === "right"
    const sign = side === "right" || side === "bottom" ? 1 : -1
    const overlay = () =>
      node.parentElement?.querySelector<HTMLElement>('[data-slot="sheet-overlay"]') ?? null
    let start: { x: number; y: number; t: number } | null = null
    let dragging = false
    let offset = 0

    const onStart = (event: TouchEvent) => {
      start = null
      if (event.touches.length !== 1) return
      const target = event.target
      if (
        target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable="true"], [data-no-swipe]')
      ) {
        return
      }
      if (scrollsAlong(target, node, horizontal)) return
      const touch = event.touches[0]!
      start = { x: touch.clientX, y: touch.clientY, t: performance.now() }
      dragging = false
      offset = 0
    }

    const onMove = (event: TouchEvent) => {
      if (!start) return
      const touch = event.touches[0]!
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y
      const along = horizontal ? dx : dy
      const across = horizontal ? dy : dx
      if (!dragging) {
        if (Math.abs(along) < INTENT_PX) return
        if (Math.abs(along) < Math.abs(across) * 1.5 || along * sign <= 0) {
          start = null
          return
        }
        dragging = true
        node.style.transition = "none"
      }
      offset = Math.max(0, along * sign)
      const px = offset * sign
      node.style.transform = horizontal ? `translate3d(${px}px,0,0)` : `translate3d(0,${px}px,0)`
      const backdrop = overlay()
      const size = horizontal ? node.offsetWidth : node.offsetHeight
      if (backdrop && size > 0) backdrop.style.opacity = String(1 - Math.min(1, offset / size))
      if (event.cancelable) event.preventDefault()
    }

    const onEnd = () => {
      if (!start) return
      const elapsed = performance.now() - start.t
      start = null
      if (!dragging) return
      dragging = false
      const size = horizontal ? node.offsetWidth : node.offsetHeight
      const velocity = offset / Math.max(elapsed, 1)
      node.style.transition = ""
      if (offset > size * CLOSE_RATIO || velocity > CLOSE_VELOCITY_PX_PER_MS) {
        onClose()
        return
      }
      const backdrop = overlay()
      node.style.transition = "transform var(--motion-duration-base) var(--motion-ease-standard)"
      node.style.transform = ""
      if (backdrop) {
        backdrop.style.transition = "opacity var(--motion-duration-base) var(--motion-ease-standard)"
        backdrop.style.opacity = ""
      }
      window.setTimeout(() => {
        node.style.transition = ""
        if (backdrop) backdrop.style.transition = ""
      }, 260)
    }

    node.addEventListener("touchstart", onStart, { passive: true })
    node.addEventListener("touchmove", onMove, { passive: false })
    node.addEventListener("touchend", onEnd)
    node.addEventListener("touchcancel", onEnd)
    return () => {
      node.removeEventListener("touchstart", onStart)
      node.removeEventListener("touchmove", onMove)
      node.removeEventListener("touchend", onEnd)
      node.removeEventListener("touchcancel", onEnd)
    }
  }, [node, side, onClose])
}
