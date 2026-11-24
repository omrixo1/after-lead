import { WmsLayerInvariantCron } from './wms-layer-invariant.cron'

/** The nightly FIFO-layer check only looks at (and alerts) workspaces with WMS on. */
describe('WmsLayerInvariantCron', () => {
  const saved = { ...process.env }
  beforeEach(() => {
    process.env.DISABLE_BACKGROUND_JOBS = ''
    process.env.JOBS_TENANT_ALLOWLIST = ''
    delete process.env.WMS_LAYER_INVARIANT_CRON
  })
  afterEach(() => {
    process.env = { ...saved }
  })

  function make(settings: Array<{ tenantId: string; wmsEnabled: boolean }>, drifts: Array<{ tenantId: string }>) {
    const findMany = jest.fn(async ({ where }: { where: { wmsEnabled?: boolean } }) =>
      settings.filter((s) => where.wmsEnabled === undefined || s.wmsEnabled === where.wmsEnabled),
    )
    const prisma = { tenantInventorySettings: { findMany } }
    const layers = {
      findDrifts: jest.fn(async () =>
        drifts.map((d, i) => ({ ...d, variantId: `v${i}`, locationId: `l${i}`, onHand: 5, layerSum: 0 })),
      ),
    }
    const notifications = { notifyTenantManagers: jest.fn(async () => undefined) }
    const cron = new WmsLayerInvariantCron(prisma as never, layers as never, notifications as never)
    return { cron, findMany, layers, notifications }
  }

  it('alerts only WMS-on workspaces, never the WMS-off ones with the same drift', async () => {
    const { cron, findMany, notifications } = make(
      [
        { tenantId: 'off', wmsEnabled: false },
        { tenantId: 'on', wmsEnabled: true },
      ],
      [{ tenantId: 'off' }, { tenantId: 'on' }, { tenantId: 'on' }],
    )
    await cron.run()
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { wmsEnabled: true } }))
    expect(notifications.notifyTenantManagers).toHaveBeenCalledTimes(1)
    expect(notifications.notifyTenantManagers).toHaveBeenCalledWith('on', expect.objectContaining({ type: 'WMS_LAYER_DRIFT' }))
  })

  it('does not even scan layers when no workspace has WMS on', async () => {
    const { cron, layers, notifications } = make([{ tenantId: 'off', wmsEnabled: false }], [{ tenantId: 'off' }])
    await cron.run()
    expect(layers.findDrifts).not.toHaveBeenCalled()
    expect(notifications.notifyTenantManagers).not.toHaveBeenCalled()
  })
})
