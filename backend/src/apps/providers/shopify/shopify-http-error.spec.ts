import {
  classifyShopify403,
  formatShopifyHttpError,
  parseShopifyErrorBody,
  redactShopifySecrets,
} from './shopify-http-error'

describe('shopify HTTP error details', () => {
  it('extrait errors / message du JSON Shopify', () => {
    expect(parseShopifyErrorBody('{"errors":"[API] This action requires merchant approval for write_orders"}')).toMatch(
      /write_orders/,
    )
    expect(parseShopifyErrorBody('{"error":"invalid_request","error_description":"code expired"}')).toMatch(
      /code expired/,
    )
  })

  it('classe un 403 (allowlist, scope, protected customer data)', () => {
    expect(classifyShopify403('Access denied from this IP address')).toBe('IP allowlist')
    expect(classifyShopify403('This app is not approved to access protected customer data')).toBe(
      'protected customer data',
    )
    expect(classifyShopify403('Required access: read_orders scope')).toBe('missing scope')
    expect(
      classifyShopify403('[API] Non-expiring access tokens are no longer accepted for the Admin API'),
    ).toBe('non-expiring token rejected')
  })

  it('ne journalise jamais le token', () => {
    const raw = 'access_token=shpat_abc123XYZ refresh_token=shprt_abc123XYZ and {"errors":"nope"}'
    expect(redactShopifySecrets(raw)).not.toMatch(/shpat_/)
    expect(redactShopifySecrets(raw)).not.toMatch(/shprt_/)
    expect(
      formatShopifyHttpError({
        operation: 'webhookSubscriptions',
        status: 403,
        body: '{"errors":"Required access: `read_orders` access scope.","access_token":"shpat_secret"}',
        requestId: 'req-1',
      }),
    ).toMatch(/Shopify 403 · webhookSubscriptions · missing scope/)
    expect(
      formatShopifyHttpError({
        operation: 'webhookSubscriptions',
        status: 403,
        body: '{"access_token":"shpat_secret"}',
        requestId: 'req-1',
      }),
    ).not.toMatch(/shpat_secret/)
  })
})
