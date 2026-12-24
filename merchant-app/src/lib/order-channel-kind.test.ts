import { describe, expect, it } from 'vitest'

import { resolveChannelKind } from './order-channel-kind'

describe('resolveChannelKind', () => {
  it('manual source wins over a Shopify boutique', () => {
    expect(
      resolveChannelKind({
        source: 'manual',
        connection: { provider: 'shopify' },
        salesChannel: { integration: 'shopify' },
      }),
    ).toBe('manual')
  })

  it('still marks Shopify and Woo when the order came from the store', () => {
    expect(resolveChannelKind({ source: 'shopify', connection: { provider: 'shopify' } })).toBe('shopify')
    expect(resolveChannelKind({ source: 'woocommerce' })).toBe('woocommerce')
  })
})
