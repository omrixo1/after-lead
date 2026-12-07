/** Ignore popover dismiss while the status dropdown is still closing. */
export function shouldIgnoreSchedulePopoverOutsideClick(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[data-slot="dropdown-menu-content"]'))
}