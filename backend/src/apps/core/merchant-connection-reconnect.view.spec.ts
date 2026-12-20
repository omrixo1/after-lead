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

  it('CONNECTED + lastBootResyncError → action_required, not reconnect', () => {
    const card = buildMerchantConnectionCard(
      {
        id: 'c1',
        name: 'Shop',
        externalAccountId: 'rdyxjm-b0.myshopify.com',
        status: 'CONNECTED',
        lastSyncAt: null,
        lastError: 'Shopify 403 · webhookSubscriptions · missing scope',
        lastBootResyncError: 'Shopify 403 · webhookSubscriptions · missing scope',
        authFailureCount: 0,
        settings: {},
      },
      { ordersToday: 0, ordersTotal: 0, productsSynced: 0 },
    )
    expect(card.needsReconnect).toBe(false)
    expect(card.health).toBe('action_required')
    expect(card.webhookWarning).toMatch(/Shopify 403/)
    expect(card.healthMessage).toMatch(/notifications Shopify/)
  })

  it('ERROR + Reconnexion requise → needsReconnect + message clair', () => {
    const card = buildMerchantConnectionCard(
      {
        id: 'c1',
        name: 'Shop',
        externalAccountId: 'rdyxjm-b0.myshopify.com',
        status: 'ERROR',
        lastSyncAt: null,
        lastError: 'Reconnexion requise — le jeton Shopify a expiré ou a été refusé. Reconnectez la boutique.',
        authFailureCount: 1,
        settings: {},
      },
      { ordersToday: 0, ordersTotal: 0, productsSynced: 0 },
    )
    expect(card.needsReconnect).toBe(true)
    expect(card.healthMessage).toMatch(/Reconnexion requise/)
  })
})
