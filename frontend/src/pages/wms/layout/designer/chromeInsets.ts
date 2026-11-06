/** Floating chrome insets used to fit/center the floor plan in the usable canvas. */

export const CHROME = {
  /** Space below the top floating toolbar before content should start. */
  top: 72,
  /** Left tool rail width + margin when visible. */
  tools: 68,
  /** Right inspector width + margin when visible. */
  inspector: 312,
  /** Bottom status bar height + margin when visible. */
  status: 52,
  /** Minimal edge padding when a panel is closed. */
  edge: 16,
  /** Extra breathing room inside the usable rect (scale factor < 1). */
  fitSlack: 0.92,
} as const

export function usableCanvasRect(
  stageW: number,
  stageH: number,
  opts: { leftTools: boolean; rightInspector: boolean; statusBar: boolean },
) {
  const left = opts.leftTools ? CHROME.tools : CHROME.edge
  const right = opts.rightInspector ? CHROME.inspector : CHROME.edge
  const top = CHROME.top
  const bottom = opts.statusBar ? CHROME.status : CHROME.edge
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(120, stageW - left - right),
    height: Math.max(120, stageH - top - bottom),
  }
}
