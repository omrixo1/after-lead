/** True when a portaled popover / menu / select layer is open (`data-al-pop`). */
export function hasOpenAlPop(root: ParentNode = document): boolean {
  return root.querySelector('[data-al-pop][data-state="open"]') != null
}

/**
 * Call from drawer/modal Esc handlers (and page window shortcuts) so the first
 * Esc closes the floating layer only; a second Esc closes the sheet/dialog.
 */
export function deferEscapeIfFloatingOpen(event: {
  preventDefault(): void
  stopPropagation?(): void
}): boolean {
  if (!hasOpenAlPop()) return false
  event.preventDefault()
  event.stopPropagation?.()
  return true
}
