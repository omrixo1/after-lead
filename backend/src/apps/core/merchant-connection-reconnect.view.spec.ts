import { buildMerchantConnectionCard } from './merchant-connection.view'

describe('merchant connection card — reconnect', () => {
  it('DISCONNECTED → needsReconnect + message de reconnexion', () => {
    const card = buildMerchantConnectionCard(
      {
        id: 'c1',
        name: 'Shop',
        externalAccountId: 'afterlead-test.myshopify.com',
        status: 'DISCONNECTED',
        lastSyncAt: null,
        lastError: null,
        authFailureCount: 0,
        settings: {},
      },
      { ordersToday: 0, ordersTotal: 0, productsSynced: 0 },
    )
    expect(card.needsReconnect).toBe(true)
    expect(card.displayStatus).toBe('disconnected')
    expect(card.healthMessage).toMatch(/reconnectez/i)
  })
})
