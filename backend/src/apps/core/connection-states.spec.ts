import { buildConnectionStates } from './connection-states'

describe('buildConnectionStates', () => {
  const providers = ['shopify', 'intigo', 'shipper', 'woocommerce']

  it('marks Shopify CONNECTED with count and lastSyncAt', () => {
    const sync = new Date('2026-01-15T10:00:00.000Z')
    const result = buildConnectionStates({
      providers,
      apps: [
        {
          provider: 'shopify',
          status: 'CONNECTED',
          name: 'Ma boutique',
          lastSyncAt: sync,
          authFailureCount: 0,
        },
      ],
      requests: [],
      carriers: [],
      fulfillments: [],
    })
    expect(result.shopify).toEqual({
      state: 'CONNECTED',
      count: 1,
      label: 'Ma boutique',
      lastSyncAt: sync.toISOString(),
    })
    expect(result.intigo.state).toBe('NOT_REQUESTED')
  })

  it('marks Intigo from CarrierAccount and Shipper from FulfillmentAccount', () => {
    const updated = new Date('2026-02-01T08:00:00.000Z')
    const stockSync = new Date('2026-02-02T09:00:00.000Z')
    const result = buildConnectionStates({
      providers,
      apps: [],
      requests: [],
      carriers: [
        {
          carrierKey: 'intigo',
          name: 'Intigo principal',
          active: true,
          updatedAt: updated,
          hasCredentials: true,
        },
      ],
      fulfillments: [
        {
          provider: 'shipper',
          status: 'CONNECTED',
          name: 'Shipper',
          lastProductSyncAt: null,
          lastStockSyncAt: stockSync,
          lastReconcileAt: null,
        },
      ],
    })
    expect(result.intigo).toMatchObject({
      state: 'CONNECTED',
      count: 1,
      label: 'Intigo principal',
      lastSyncAt: updated.toISOString(),
    })
    expect(result.shipper).toMatchObject({
      state: 'CONNECTED',
      count: 1,
      label: 'Shipper',
      lastSyncAt: stockSync.toISOString(),
    })
  })

  it('does not count an Intigo shell account without API credentials as connected', () => {
    const updated = new Date('2026-02-01T08:00:00.000Z')
    const result = buildConnectionStates({
      providers,
      apps: [],
      requests: [],
      carriers: [
        {
          carrierKey: 'intigo',
          name: 'Intigo',
          active: true,
          updatedAt: updated,
          hasCredentials: false,
        },
      ],
      fulfillments: [],
    })
    expect(result.intigo).toMatchObject({ state: 'DISCONNECTED', count: 0, label: null })
  })

  it('counts Shipper once when it is a carrier (DELIVERY_ONLY): the CarrierAccount is the account', () => {
    const updated = new Date('2026-02-01T08:00:00.000Z')
    const reconcile = new Date('2026-02-03T08:00:00.000Z')
    const result = buildConnectionStates({
      providers,
      apps: [],
      requests: [],
      carriers: [{ carrierKey: 'shipper', name: 'Shipper', active: true, updatedAt: updated }],
      fulfillments: [
        {
          provider: 'shipper',
          status: 'CONNECTED',
          name: 'Shipper',
          serviceMode: 'DELIVERY_ONLY',
          lastProductSyncAt: null,
          lastStockSyncAt: null,
          lastReconcileAt: reconcile,
        },
      ],
    })
    expect(result.shipper).toMatchObject({
      state: 'CONNECTED',
      count: 1,
      label: 'Shipper',
      lastSyncAt: reconcile.toISOString(),
    })
  })

  it('marks EXPIRED when authFailureCount >= 3 and no healthy account', () => {
    const result = buildConnectionStates({
      providers,
      apps: [
        {
          provider: 'shopify',
          status: 'CONNECTED',
          name: 'Old',
          lastSyncAt: null,
          authFailureCount: 3,
        },
      ],
      requests: [],
      carriers: [],
      fulfillments: [],
    })
    expect(result.shopify.state).toBe('EXPIRED')
    expect(result.shopify.count).toBe(1)
  })

  it('prefers CONNECTED when one shop is healthy and another expired', () => {
    const result = buildConnectionStates({
      providers,
      apps: [
        {
          provider: 'shopify',
          status: 'CONNECTED',
          name: 'A',
          lastSyncAt: null,
          authFailureCount: 3,
        },
        {
          provider: 'shopify',
          status: 'CONNECTED',
          name: 'B',
          lastSyncAt: null,
          authFailureCount: 0,
        },
      ],
      requests: [],
      carriers: [],
      fulfillments: [],
    })
    expect(result.shopify.state).toBe('CONNECTED')
    expect(result.shopify.count).toBe(2)
    expect(result.shopify.label).toBeNull()
  })
})
