import { IntigoService } from './intigo.service'

/**
 * Contract: POST /api/v3/parcels/batch-by-name parcel fields vs Partner V3 OpenAPI
 * ParcelByNameCreateRequest (required + documented optional keys).
 */

const REQUIRED = ['recipient_name', 'phone1', 'destination_address', 'city_name'] as const

const DOCUMENTED = new Set([
  ...REQUIRED,
  'phone2',
  'district_name',
  'neighborhood_name',
  'client_email',
  'price',
  'package_size',
  'description',
  'additional_info',
  'can_open',
  'is_exchange',
  'pickup_index',
  'cid',
  'source',
])

function cryptoStub() {
  return {
    encryptJson: (value: unknown) => `enc:${JSON.stringify(value)}`,
    decryptJson: (value: string) => JSON.parse(value.replace(/^enc:/, '')),
    encryptUtf8: (value: string) => `enc:${value}`,
    decryptUtf8: (value: string) => value.replace(/^enc:/, ''),
  }
}

const ACCOUNT = {
  id: 'acc-1',
  tenantId: 't1',
  credentialsEnc: 'enc:{"apiKey":"test-key"}',
  settingsJson: { pickupByWarehouse: { 'wh-1': 3 }, packageSize: 1 },
}

function orderRow() {
  return {
    id: 'ord-contract-1',
    tenantId: 't1',
    externalNumber: '#1042',
    customerName: 'Amine Ben Salah',
    customerPhone: '+216 98 123 456',
    customerPhone2: '20111222',
    customerEmail: 'amine@example.tn',
    shippingAddress: '12 rue des Jasmins',
    shippingCity: 'La Marsa',
    shippingGov: 'Tunis',
    deliveryNote: 'Appeler avant de passer',
    internalNote: 'SECRET_INTERNAL_NOTE',
    deliveryNotBefore: null,
    packageOpen: true,
    total: 129.5,
    shippingFee: 7,
    isCod: true,
    lines: [{ title: 'Robe été', quantity: 2 }],
    warehouseId: 'wh-1',
    connectionId: null,
    exchangeOfOrderId: null,
    shipmentLastError: null,
    trackingNumber: null,
  }
}

describe('Intigo batch-by-name contract (Partner V3)', () => {
  it('request parcel includes required fields and only documented keys', () => {
    const svc = new IntigoService(
      {} as never,
      cryptoStub() as never,
      { transition: jest.fn() } as never,
      { resolveStageId: jest.fn() } as never,
      {} as never,
      {} as never,
    )
    const item = svc.buildParcelItem(orderRow() as never, svc.settingsOf(ACCOUNT as never), {
      platform: 'afterlead',
      version: '0.1.0',
      shop_url: 'boutique.tn',
    })
    for (const key of REQUIRED) {
      expect(item[key]).toEqual(expect.any(String))
      expect(String(item[key]).trim().length).toBeGreaterThan(0)
    }
    for (const key of Object.keys(item)) {
      expect(DOCUMENTED.has(key)).toBe(true)
    }
    expect(item.cid).toBe('AL-ord-contract-1')
    expect(item.cid!.length).toBeLessThanOrEqual(50)
    expect(item.pickup_index).toBe(3)
    expect(item.is_exchange).toBeUndefined()
    expect(item.price).toBe(129.5)
    expect(item.additional_info).toContain('Appeler avant de passer')
    expect(JSON.stringify(item)).not.toContain('SECRET_INTERNAL_NOTE')
  })
})
