import { useEffect, useState } from 'react'
import { useMotionEnabled, useRevealOnMount } from '@afterlead/ui'

/**
 * Drives a chart's load reveal (docs/design/loading-spec-shopify.md §4).
 *
 * - On mount it plays only when the chart replaces a skeleton (`useRevealOnMount`); a chart painted
 *   from cache shows its final state.
 * - It replays when `datasetKey` changes (a new period / filter / grouping), never on re-render,
 *   resize or theme change.
 * - Reduced motion: never plays.
 *
 * `run` increments per reveal — key the animated node on it so the CSS animation restarts.
 */
export function useChartReveal(datasetKey: string, durationMs: number): { run: number; revealing: boolean } {
  const motion = useMotionEnabled()
  const revealOnMount = useRevealOnMount()
  const [state, setState] = useState(() => ({ key: datasetKey, run: motion && revealOnMount ? 1 : 0 }))
  const [doneRun, setDoneRun] = useState(0)

  let run = state.run
  if (state.key !== datasetKey) {
    run = motion ? state.run + 1 : state.run
    setState({ key: datasetKey, run })
  }
  const revealing = run > doneRun

  useEffect(() => {
    if (!revealing) return
    const id = setTimeout(() => setDoneRun(run), durationMs + 50)
    return () => clearTimeout(id)
  }, [revealing, run, durationMs])

  return { run, revealing }
}

/** Identity of a chart dataset: its x-domain and series set — not the values, which may refresh in place. */
export function chartDatasetKey(
  data: ReadonlyArray<Record<string, unknown>>,
  xKey: string,
  seriesKeys: readonly string[],
): string {
  const first = data.length ? String(data[0]?.[xKey] ?? '') : ''
  const last = data.length ? String(data[data.length - 1]?.[xKey] ?? '') : ''
  return `${data.length}|${first}|${last}|${seriesKeys.join(',')}`
}

/** CSS-safe id for an SVG `url(#…)` reference. */
export function svgSafeId(reactId: string): string {
  return reactId.replace(/[^a-zA-Z0-9_-]/g, '')
}
