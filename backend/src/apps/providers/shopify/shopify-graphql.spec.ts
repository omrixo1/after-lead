import { ProviderAuthError } from '../../core/provider-auth-error'
import {
  collectGraphqlUserErrors,
  isShopifyGraphqlError,
  shopifyGraphqlRequest,
  ShopifyGraphqlError,
} from './shopify-graphql'

describe('shopifyGraphqlRequest', () => {
  const base = {
    shop: 'demo.myshopify.com',
    accessToken: 'tok',
    apiVersion: '2026-10',
    operation: 'ProductsPage',
    query: 'query { products(first: 1) { edges { node { id } } } }',
  }

  it('échoue quand GraphQL renvoie errors[]', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({
        errors: [{ message: "Field 'extensions' doesn't exist on type 'QueryRoot'" }],
        data: null,
      }),
    })

    await expect(
      shopifyGraphqlRequest({ ...base, fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toMatchObject({
      name: 'ShopifyGraphqlError',
      operation: 'ProductsPage',
      kind: 'graphql',
    })

    try {
      await shopifyGraphqlRequest({ ...base, fetchImpl: fetchImpl as unknown as typeof fetch })
    } catch (err) {
      expect(isShopifyGraphqlError(err)).toBe(true)
      expect(String(err)).toContain('extensions')
      expect(String(err)).toContain('ProductsPage')
    }
  })

  it('échoue quand userErrors est non vide', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({
        data: {
          webhookSubscriptionCreate: {
            userErrors: [{ field: ['callbackUrl'], message: 'Address is invalid' }],
            webhookSubscription: null,
          },
        },
      }),
    })

    await expect(
      shopifyGraphqlRequest({
        ...base,
        operation: 'webhookSubscriptionCreate',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(ShopifyGraphqlError)

    await expect(
      shopifyGraphqlRequest({
        ...base,
        operation: 'webhookSubscriptionCreate',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ kind: 'userErrors', messages: ['Address is invalid'] })
  })

  it('surface 401 comme ProviderAuthError', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers(),
      json: async () => ({}),
      text: async () => '',
    })
    await expect(
      shopifyGraphqlRequest({ ...base, fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toBeInstanceOf(ProviderAuthError)
  })

  it('surface 403 avec le corps Shopify, l’opération et x-request-id, sans token', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      headers: new Headers({ 'x-request-id': 'rid-403' }),
      text: async () =>
        JSON.stringify({
          errors: 'Required access: `read_orders` access scope.',
          access_token: 'shpat_should_not_leak',
        }),
    })
    try {
      await shopifyGraphqlRequest({
        ...base,
        operation: 'webhookSubscriptions',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      })
      throw new Error('expected 403')
    } catch (err) {
      expect(err).toBeInstanceOf(ProviderAuthError)
      const message = String(err)
      expect(message).toMatch(/Shopify 403/)
      expect(message).toMatch(/webhookSubscriptions/)
      expect(message).toMatch(/missing scope/)
      expect(message).toMatch(/read_orders/)
      expect(message).toMatch(/x-request-id=rid-403/)
      expect(message).not.toMatch(/shpat_should_not_leak/)
    }
  })

  it('retourne data si succès', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'Retry-After': '0' }),
      json: async () => ({
        data: { products: { edges: [] } },
        extensions: { cost: { throttleStatus: { currentlyAvailable: 1000 } } },
      }),
    })
    const res = await shopifyGraphqlRequest<{ products: { edges: unknown[] } }>({
      ...base,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(res.data.products.edges).toEqual([])
    expect(res.extensions?.cost?.throttleStatus?.currentlyAvailable).toBe(1000)
  })
})

describe('collectGraphqlUserErrors', () => {
  it('parcourt les userErrors imbriqués', () => {
    expect(
      collectGraphqlUserErrors({
        webhookSubscriptionUpdate: {
          userErrors: [{ message: 'A' }, { message: 'B' }],
        },
      }),
    ).toEqual(['A', 'B'])
  })
})
