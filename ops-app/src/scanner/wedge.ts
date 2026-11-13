/**
 * Keyboard-wedge scanners type the code then (usually) Enter. Same rules as merchant-app
 * useScanWedge: flush on Enter, or after an idle gap when the scanner sends no suffix.
 */
export const WEDGE_IDLE_MS = 120
export const WEDGE_MIN_LEN = 3

export type WedgeBuffer = {
  /** Feed the full current text of the capture input; returns a code when Enter ends it. */
  onText(text: string): string | null
  /** Idle timer fired: returns the pending code if long enough. */
  onIdle(): string | null
  readonly pending: string
}

export function createWedgeBuffer(minLen = WEDGE_MIN_LEN): WedgeBuffer {
  let pending = ''
  const take = () => {
    const code = pending.trim()
    pending = ''
    return code.length >= minLen ? code : null
  }
  return {
    onText(text) {
      const nl = text.search(/[\r\n]/)
      if (nl >= 0) {
        pending = text.slice(0, nl)
        return take()
      }
      pending = text
      return null
    },
    onIdle() {
      return take()
    },
    get pending() {
      return pending
    },
  }
}
