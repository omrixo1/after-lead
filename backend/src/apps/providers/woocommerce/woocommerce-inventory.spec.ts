import type { AppConnection } from '@prisma/client'

import { CredentialsCryptoService } from '../../core/credentials-crypto'
import {
  wooDefaultLocation,
  wooFetchCatalog,
  wooFetchInventoryAvailable,
  WOO_DEFAULT_LOCATION_ID,
} from './woocommerce-catalog'

function mockConnection(siteUrl = 'https://shop.example.com'): AppConnection {
  return {
    id: 'woo-1',
    tenantId: 't1',
    provider: 'woocommerce',
    name: 'Ma boutique Woo',
    externalAccountId: siteUrl,
    status: 'CONNECTED',
    credentialsEnc: 'enc',
    settings: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    lastError: null,
    lastSyncAt: null,
    lastReconciledAt: null,
    lastReconcileError: null,
    lastWebhookAt: null,
    lastBootResyncError: null,
    lastRegisteredCallbackUrl: null,
    authFailureCount: 0,
  } as unknown as AppConnection
}

describe('WooCommerce catalog / inventory (mocked REST)', () => {
  const crypto = {
    decryptJson: () => ({
      siteUrl: 'https://shop.example.com',
      consumerKey: 'ck',
      consumerSecret: 'cs',
      webhookSecret: 'sec',
    }),
  } as unknown as CredentialsCryptoService

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('fetchCatalog mappe un produit simple + stock', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: 42,
          name: 'T-shirt',
          status: 'publish',
          type: 'simple',
          sku: 'TS-1',
          price: '29.90',
          manage_stock: true,
          stock_quantity: 12,
          images: [{ src: 'https://cdn/t.jpg' }],
          variations: [],
        },
      ],
    } as Response)

    const products = await wooFetchCatalog({ connection: mockConnection(), crypto })
    expect(fetchMock).toHaveBeenCalled()
    expect(products).toHaveLength(1)
    expect(products[0]!.externalProductId).toBe('42')
    expect(products[0]!.variants[0]!.onHand).toBe(12)
    expect(products[0]!.variants[0]!.onHandByLocation?.[WOO_DEFAULT_LOCATION_ID]).toBe(12)
  })

  it('fetchInventoryAvailable lit stock_quantity', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ id: 42, manage_stock: true, stock_quantity: 7 }),
    } as Response)

    const qty = await wooFetchInventoryAvailable({
      connection: mockConnection(),
      crypto,
      inventoryItemId: '42',
    })
    expect(qty).toBe(7)
  })

  it('locations = emplacement unique synthétique', () => {
    const loc = wooDefaultLocation(mockConnection())
    expect(loc.id).toBe(WOO_DEFAULT_LOCATION_ID)
    expect(loc.name).toContain('Woo')
  })
})
