import { describe, expect, it } from 'vitest'

import {
  buildSparkBuckets,
  layoutMetricSpark,
  pickSparkAggregate,
  type MetricSparkPoint,
} from '@/components/analytics/metric-spark-path'

function days(n: number, fill: (i: number) => number | null): MetricSparkPoint[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(2026, 0, 1 + i))
    return {
      day: d.toISOString().slice(0, 10),
      value: fill(i),
      compare: null,
    }
  })
}

describe('pickSparkAggregate', () => {
  it('stays on day when most buckets have values', () => {
    const pts = days(30, (i) => (i % 5 === 0 ? 0 : i + 1))
    expect(pickSparkAggregate(pts)).toBe('day')
  })

  it('rolls to week when more than half are empty (30d)', () => {
    const pts = days(30, (i) => (i % 4 === 0 ? i + 1 : 0))
    expect(pickSparkAggregate(pts)).toBe('week')
  })

  it('rolls to month when sparse over 60+ days', () => {
    const pts = days(90, (i) => (i % 10 === 0 ? 5 : 0))
    expect(pickSparkAggregate(pts)).toBe('month')
  })
})

describe('buildSparkBuckets', () => {
  it('keeps null gaps for ratio days (no invented zeros)', () => {
    const pts: MetricSparkPoint[] = [
      { day: '2026-01-01', value: 40, compare: null },
      { day: '2026-01-02', value: null, compare: null },
      { day: '2026-01-03', value: 60, compare: null },
    ]
    const { buckets } = buildSparkBuckets(pts, 'ratio', 'day')
    expect(buckets.map((b) => b.value)).toEqual([40, null, 60])
  })

  it('averages ratio weeks without inventing empty days', () => {
    const pts = days(14, (i) => (i === 0 || i === 7 ? 50 : null))
    const { aggregate, buckets } = buildSparkBuckets(pts, 'ratio')
    expect(aggregate).toBe('week')
    expect(buckets.every((b) => b.value === 50 || b.value == null)).toBe(true)
    expect(buckets.some((b) => b.value === 50)).toBe(true)
  })
})

describe('layoutMetricSpark', () => {
  it('uses bars for sparse count metrics and a line path for dense counts', () => {
    const sparse = days(30, (i) => (i % 5 === 0 ? 3 : 0))
    const dense = days(30, (i) => i + 1)
    const sparseLayout = layoutMetricSpark(sparse, 'bars')
    const denseLayout = layoutMetricSpark(dense, 'bars')
    expect(sparseLayout.aggregate).toBe('week')
    expect(sparseLayout.bars.length).toBeGreaterThan(0)
    expect(sparseLayout.linePath).toBeNull()
    expect(denseLayout.aggregate).toBe('day')
    expect(denseLayout.linePath).toBeTruthy()
    expect(denseLayout.bars).toEqual([])
  })

  it('never draws bars for ratio kind', () => {
    const sparse = days(30, (i) => (i % 5 === 0 ? 40 : null))
    const layout = layoutMetricSpark(sparse, 'ratio')
    expect(layout.bars).toEqual([])
    expect(layout.linePath).toBeTruthy()
  })

  it('always smooths few points (no linear segments) and flats a single point', () => {
    const few = days(4, (i) => i + 1)
    const fewLayout = layoutMetricSpark(few, 'line')
    expect(fewLayout.linePath).toBeTruthy()
    expect(fewLayout.singleDot).toBeNull()
    // monotoneX uses cubic Beziers (C), never only L segments between the 4 points.
    expect(fewLayout.linePath).toMatch(/C/)

    const one = days(1, () => 12)
    const oneLayout = layoutMetricSpark(one, 'line')
    expect(oneLayout.singleDot).not.toBeNull()
    expect(oneLayout.linePath).toMatch(/^M0,/)
    expect(oneLayout.linePath).toContain(`L${oneLayout.vb.w},`)
  })

  it('fades the stroke when the series starts mid-period', () => {
    const pts: MetricSparkPoint[] = [
      { day: '2026-01-01', value: null, compare: null },
      { day: '2026-01-02', value: null, compare: null },
      { day: '2026-01-03', value: 10, compare: null },
      { day: '2026-01-04', value: 20, compare: null },
    ]
    const layout = layoutMetricSpark(pts, 'line')
    expect(layout.strokeFadeFromX).not.toBeNull()
    expect(layout.strokeFadeFromX!).toBeGreaterThan(0)
  })
})
