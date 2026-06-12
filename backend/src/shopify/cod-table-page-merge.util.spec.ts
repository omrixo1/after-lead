import {
  prependManualCodTableOrders,
  sliceCodTableMergedPage,
} from './cod-table-page-merge.util'

type Row = { id: number; created_at: string }

function row(id: number, created_at: string): Row {
  return { id, created_at }
}

describe('prependManualCodTableOrders — zero manual (regression)', () => {
  it('returns universal rows unchanged when manual list is empty', () => {
    const universal = [row(1, '2026-05-18'), row(2, '2026-05-17')]
    expect(prependManualCodTableOrders([], universal)).toEqual(universal)
  })
})

describe('sliceCodTableMergedPage — zero manual (regression)', () => {
  it('matches universal-only page when count <= perPage and no universalHasMore', () => {
    const sorted = [row(1, '2026-05-18'), row(2, '2026-05-17')]
    const r = sliceCodTableMergedPage(sorted, 25, false)
    expect(r.pageOrders).toEqual(sorted)
    expect(r.mergedHasMore).toBe(false)
  })

  it('preserves universalHasMore when sorted length equals perPage', () => {
    const sorted = Array.from({ length: 25 }, (_, i) => row(i + 1, '2026-05-18'))
    const r = sliceCodTableMergedPage(sorted, 25, true)
    expect(r.pageOrders).toHaveLength(25)
    expect(r.mergedHasMore).toBe(true)
  })
})

describe('prepend + slice — manual interleave', () => {
  it('prepends manual rows before universal rows', () => {
    const merged = prependManualCodTableOrders(
      [row(-1, '2026-06-01')],
      [row(1, '2026-05-01')],
    )
    expect(merged.map((r) => r.id)).toEqual([-1, 1])
  })

  it('truncates after sort when combined length exceeds perPage', () => {
    const sorted = prependManualCodTableOrders(
      [row(-1, '2026-06-01'), row(-2, '2026-05-30')],
      Array.from({ length: 25 }, (_, i) => row(i + 1, '2026-05-01')),
    )
    const r = sliceCodTableMergedPage(sorted, 25, false)
    expect(sorted).toHaveLength(27)
    expect(r.pageOrders).toHaveLength(25)
    expect(r.mergedHasMore).toBe(true)
  })

  it('manual rows can occupy all first-page slots at perPage=1', () => {
    const sorted = prependManualCodTableOrders(
      [row(-99, '2026-06-01')],
      [row(100, '2026-05-01')],
    )
    const r = sliceCodTableMergedPage(sorted, 1, true)
    expect(r.pageOrders).toEqual([sorted[0]])
    expect(r.mergedHasMore).toBe(true)
  })
})
