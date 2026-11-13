import { providerWarehouseRole } from './provider-warehouse'

describe('providerWarehouseRole', () => {
  const external = { kind: 'EXTERNAL_FULFILLMENT' as const }

  it('own warehouses are never provider-managed', () => {
    expect(providerWarehouseRole({ kind: 'INTERNAL' }, null)).toBe('own')
    expect(providerWarehouseRole({ kind: 'INTERNAL' }, { status: 'CONNECTED', serviceMode: 'FULFILLMENT' })).toBe('own')
  })

  it('no account or disconnected account: hidden', () => {
    expect(providerWarehouseRole(external, null)).toBe('hidden')
    expect(providerWarehouseRole(external, { status: 'DISCONNECTED', serviceMode: 'FULFILLMENT' })).toBe('hidden')
  })

  it('DELIVERY_ONLY: hidden (carrier only)', () => {
    expect(providerWarehouseRole(external, { status: 'CONNECTED', serviceMode: 'DELIVERY_ONLY' })).toBe('hidden')
  })

  it('FULFILLMENT: managed, also while the account is in error', () => {
    expect(providerWarehouseRole(external, { status: 'CONNECTED', serviceMode: 'FULFILLMENT' })).toBe('managed')
    expect(providerWarehouseRole(external, { status: 'ERROR', serviceMode: 'FULFILLMENT' })).toBe('managed')
  })
})
