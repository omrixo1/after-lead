import { mergeClientPrefs, sanitizeClientPrefs } from './client-prefs-sanitize'

describe('sanitizeClientPrefs', () => {
  it('keeps allowed keys and drops junk', () => {
    expect(
      sanitizeClientPrefs({
        kpiPeriod: '7d',
        sidebarCollapsed: true,
        orderColumns: { all: ['id', 'status', 3] },
        savedViews: [{ id: 'v1', name: 'Mine', filters: { q: 'x' } }, { id: '', name: 'x' }],
        extra: true,
      }),
    ).toEqual({
      kpiPeriod: '7d',
      sidebarCollapsed: true,
      orderColumns: { all: ['id', 'status'] },
      savedViews: [{ id: 'v1', name: 'Mine', filters: { q: 'x' } }],
    })
  })

  it('mergeClientPrefs overlays partial updates', () => {
    expect(
      mergeClientPrefs(
        { kpiPeriod: 'today', orderTabs: { pinned: ['a'], order: ['a', 'b'] } },
        { kpiPeriod: 'month', sidebarCollapsed: false },
      ),
    ).toEqual({
      kpiPeriod: 'month',
      sidebarCollapsed: false,
      orderTabs: { pinned: ['a'], order: ['a', 'b'] },
    })
  })
})