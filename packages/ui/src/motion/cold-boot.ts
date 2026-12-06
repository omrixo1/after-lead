/**
 * Cold boot = the first page load (or reload) until the user first interacts.
 *
 * `index.html` puts `data-boot` on `<html>`; while it is there skeletons paint from the very
 * first frame (`--skeleton-delay: 0ms`, see motion.css), because a cold load takes seconds and
 * an empty panel reads as broken. The first pointer / key press ends it: from then on loads are
 * in-app and keep the 250 ms hold (fast refetches show no skeleton).
 */
const BOOT_ATTR = 'data-boot'

export function isColdBoot(): boolean {
  return typeof document !== 'undefined' && document.documentElement.hasAttribute(BOOT_ATTR)
}

export function endColdBoot(): void {
  if (typeof document === 'undefined') return
  document.documentElement.removeAttribute(BOOT_ATTR)
}

/** Ends the cold boot on the first user interaction. Returns a cleanup. */
export function installColdBootEnd(): () => void {
  if (typeof window === 'undefined' || !isColdBoot()) return () => {}
  const events = ['pointerdown', 'keydown'] as const
  const end = () => {
    endColdBoot()
    events.forEach((e) => window.removeEventListener(e, end, true))
  }
  events.forEach((e) => window.addEventListener(e, end, true))
  return () => events.forEach((e) => window.removeEventListener(e, end, true))
}
