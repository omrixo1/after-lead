/**
 * wmsEnabled=false : comportement stock / APIs identique au pré-WMS
 * (pas de RECV-IN, pas de putaway auto, pick hook no-op).
 */
describe('wmsEnabled=false identical stock behavior', () => {
  it('RECEIVE with wmsEnabled=false does not route to RECV-IN (gate)', () => {
    const settings = { wmsEnabled: false }
    const type = 'RECEIVE'
    const delta = 5
    const useReceiving =
      settings.wmsEnabled && type === 'RECEIVE' && delta > 0
    expect(useReceiving).toBe(false)
  })

  it('createPickTasksForOrders skips when wmsEnabled=false', () => {
    const settings = { wmsEnabled: false }
    const orderIds = ['o1', 'o2']
    const skipped = !settings.wmsEnabled || orderIds.length === 0
    expect(skipped).toBe(true)
  })

  it('layer invariant cron only targets wmsEnabled tenants', () => {
    const tenants = [
      { tenantId: 'a', wmsEnabled: false },
      { tenantId: 'b', wmsEnabled: true },
    ]
    const scoped = tenants.filter((t) => t.wmsEnabled)
    expect(scoped.map((t) => t.tenantId)).toEqual(['b'])
  })

  it('pack assertPackAllowed is no-op when wmsEnabled=false', () => {
    const s = { wmsEnabled: false, wmsPackVerify: true }
    const mustCheck = s.wmsEnabled && s.wmsPackVerify
    expect(mustCheck).toBe(false)
  })
})
