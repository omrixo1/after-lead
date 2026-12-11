import { useEffect, useState } from 'react'
import { useMotionEnabled } from '@afterlead/ui'

/**
 * Drives a chart's load reveal (docs/design/loading-spec-shopify.md §4).
 *
 * - First paint of this chart instance (tab/page mount): clip wipe left → right,
 *   even when data came from cache.
 * - Later dataset changes (period / filter): morph paths (no clip redraw).
 * - Background refetch with the same domain: neither.
 * - prefers-reduced-motion: neither.
 */
export function useChartReveal(
  datasetKey: string,
  durationMs: number,
  morphMs = 400,
): { run: number; revealing: boolean; morphing: boolean } {
  const motion = useMotionEnabled()
  const [state, setState] = useState(() => ({
    key: datasetKey,
    clipRun: motion ? 1 : 0,
    morphRun: 0,
    /** True once the chart has been shown (clip finished or painted without motion). */
    shown: !motion,
  }))
  const [doneClip, setDoneClip] = useState(0)
  const [doneMorph, setDoneMorph] = useState(0)

  let { clipRun, morphRun, shown } = state
  if (state.key !== datasetKey) {
    if (!motion) {
      setState({ key: datasetKey, clipRun, morphRun, shown: true })
    } else if (shown || clipRun > 0) {
      morphRun += 1
      setState({ key: datasetKey, clipRun, morphRun, shown: true })
    } else {
      clipRun += 1
      setState({ key: datasetKey, clipRun, morphRun, shown: false })
    }
  }

  const revealing = clipRun > doneClip
  const morphing = morphRun > doneMorph

  useEffect(() => {
    if (!revealing) return
    const id = setTimeout(() => {
      setDoneClip(clipRun)
      setState((s) => ({ ...s, shown: true }))
    }, durationMs + 50)
    return () => clearTimeout(id)
  }, [revealing, clipRun, durationMs])

  useEffect(() => {
    if (!morphing) return
    const id = setTimeout(() => setDoneMorph(morphRun), morphMs + 50)
    return () => clearTimeout(id)
  }, [morphing, morphRun, morphMs])

  return { run: clipRun, revealing, morphing }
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
