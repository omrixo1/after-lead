import {
  assertApplyWorkspaceAllowed,
  estimateMergeDuration,
  formatDurationMs,
  TEST_WORKSPACE_SLUGS,
} from './workspace-merge-estimate'

describe('workspace-merge-estimate', () => {
  it('flags estimates over 60 s as resumable', () => {
    const small = estimateMergeDuration({
      appConnections: 0,
      connectionRequests: 0,
      boutiques: 1,
      salesChannels: 2,
      carriers: 1,
      products: 3,
      variants: 3,
      orders: 0,
      stockUnits: 45,
      stockLayers: 9,
      movements: 27,
      expenses: 0,
      members: 3,
      financeEmployees: 0,
      warehouses: 1,
    })
    expect(small.recommendResumableSteps).toBe(false)
    expect(small.totalEstimatedMs).toBeGreaterThan(0)

    const large = estimateMergeDuration({
      appConnections: 5,
      connectionRequests: 10,
      boutiques: 20,
      salesChannels: 20,
      carriers: 10,
      products: 5_000,
      variants: 20_000,
      orders: 80_000,
      stockUnits: 500_000,
      stockLayers: 100_000,
      movements: 200_000,
      expenses: 2_000,
      members: 50,
      financeEmployees: 40,
      warehouses: 8,
    })
    expect(large.recommendResumableSteps).toBe(true)
    expect(large.totalEstimatedMs).toBeGreaterThan(60_000)
    expect(formatDurationMs(large.totalEstimatedMs)).toMatch(/min|s/)
  })

  it('allows --apply on test workspaces without --confirm', () => {
    expect([...TEST_WORKSPACE_SLUGS].sort()).toEqual(['vea', 'wms-demo-test'])
    expect(() =>
      assertApplyWorkspaceAllowed({
        fromSlug: 'vea',
        intoSlug: 'wms-demo-test',
        confirmFromSlug: null,
      }),
    ).not.toThrow()
  })

  it('refuses --apply on a real workspace without matching --confirm', () => {
    expect(() =>
      assertApplyWorkspaceAllowed({
        fromSlug: 'client-a',
        intoSlug: 'vea',
        confirmFromSlug: null,
      }),
    ).toThrow(/--confirm=client-a/)
    expect(() =>
      assertApplyWorkspaceAllowed({
        fromSlug: 'client-a',
        intoSlug: 'vea',
        confirmFromSlug: 'wrong',
      }),
    ).toThrow(/must equal the source slug/)
    expect(() =>
      assertApplyWorkspaceAllowed({
        fromSlug: 'client-a',
        intoSlug: 'vea',
        confirmFromSlug: 'client-a',
      }),
    ).not.toThrow()
  })
})
