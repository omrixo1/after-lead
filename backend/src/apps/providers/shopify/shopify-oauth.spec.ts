import { BadRequestException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createHmac } from 'crypto'

import { buildOAuthState } from '../../core/oauth-state'
import { OAUTH_STATE_SECRET, ShopifyAdapter, verifyShopifyOAuthQuery } from './shopify.adapter'

const SECRET = 'oauth-unit-secret'

function makeAdapter(deps: {
  getById: jest.Mock
  decryptJson: jest.Mock
  markConnected?: jest.Mock
  /** Workspaces merged into another one: merged id → target id. */
  mergedInto?: Record<string, string>
}) {
  const connections = {
    getById: deps.getById,
    isSameOrMergedTenant: async (connectionTenantId: string, otherTenantId: string) =>
      connectionTenantId === otherTenantId || deps.mergedInto?.[otherTenantId] === connectionTenantId,
    markConnected: deps.markConnected ?? jest.fn(),
    decryptCredentials: jest.fn(),
    createPending: jest.fn(),
    findByProviderAccount: jest.fn(),
  }
  const crypto = {
    decryptJson: deps.decryptJson,
    encryptJson: jest.fn(),
  }
  const config = {
    get: (key: string) => (key === OAUTH_STATE_SECRET ? SECRET : undefined),
  } as unknown as ConfigService
  return new ShopifyAdapter(connections as never, crypto as never, config)
}

function signQuery(query: Record<string, string>, secret: string) {
  const entries = Object.entries(query)
    .filter(([k]) => k !== 'hmac' && k !== 'signature')
    .sort(([a], [b]) => a.localeCompare(b))
  const message = entries.map(([k, v]) => `${k}=${v}`).join('&')
  return createHmac('sha256', secret).update(message).digest('hex')
}

describe('Shopify OAuth callback', () => {
  const shop = 'demo.myshopify.com'
  const connection = {
    id: 'conn_1',
    tenantId: 'tenant_1',
    provider: 'shopify',
    externalAccountId: shop,
    credentialsEnc: 'enc',
    settings: { frontendPath: '/platform/apps/shopify' },
  }
  const creds = {
    clientId: 'cid',
    clientSecret: 'csecret',
    shop,
    oauthState: 'nonce-1',
  }

  it('rejette un state altéré', async () => {
    const adapter = makeAdapter({
      getById: jest.fn(),
      decryptJson: jest.fn(),
    })
    await expect(
      adapter.handleOAuthCallback({
        shop,
        code: 'code',
        state: 'not-a-valid-state',
        hmac: 'x',
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('rejette un state expiré', async () => {
    const adapter = makeAdapter({
      getById: jest.fn(),
      decryptJson: jest.fn(),
    })
    const state = buildOAuthState({
      tenantId: 'tenant_1',
      connectionId: 'conn_1',
      nonce: 'nonce-1',
      secret: SECRET,
      now: Date.now() - 20 * 60 * 1000,
    })
    await expect(
      adapter.handleOAuthCallback({ shop, code: 'code', state, hmac: 'x' }),
    ).rejects.toThrow(/expiré/)
  })

  it('rejette un HMAC Shopify incorrect', async () => {
    const adapter = makeAdapter({
      getById: jest.fn().mockResolvedValue(connection),
      decryptJson: jest.fn().mockReturnValue(creds),
    })
    const state = buildOAuthState({
      tenantId: 'tenant_1',
      connectionId: 'conn_1',
      nonce: 'nonce-1',
      secret: SECRET,
    })
    await expect(
      adapter.handleOAuthCallback({
        shop,
        code: 'code',
        state,
        hmac: '0000000000000000000000000000000000000000000000000000000000000000',
      }),
    ).rejects.toThrow(/HMAC/)
  })

  it("rejects a state signed in another workspace", async () => {
    const adapter = makeAdapter({
      getById: jest.fn().mockResolvedValue(connection),
      decryptJson: jest.fn().mockReturnValue(creds),
    })
    const state = buildOAuthState({ tenantId: 'tenant_other', connectionId: 'conn_1', nonce: 'nonce-1', secret: SECRET })
    await expect(adapter.handleOAuthCallback({ shop, code: 'code', state, hmac: 'x' })).rejects.toThrow(
      BadRequestException,
    )
    await expect(adapter.handleOAuthCallback({ shop, code: 'code', state, hmac: 'x' })).rejects.not.toThrow(/HMAC/)
  })

  it('accepts a state signed in a workspace merged into the connection workspace (goes on to the HMAC check)', async () => {
    const adapter = makeAdapter({
      getById: jest.fn().mockResolvedValue(connection),
      decryptJson: jest.fn().mockReturnValue(creds),
      mergedInto: { tenant_old: 'tenant_1' },
    })
    const state = buildOAuthState({ tenantId: 'tenant_old', connectionId: 'conn_1', nonce: 'nonce-1', secret: SECRET })
    await expect(
      adapter.handleOAuthCallback({ shop, code: 'code', state, hmac: '0'.repeat(64) }),
    ).rejects.toThrow(/HMAC/)
  })

  it('verifyShopifyOAuthQuery accepte un HMAC valide', () => {
    const query: Record<string, string> = {
      shop,
      code: 'abc',
      state: 's',
      timestamp: '123',
    }
    query.hmac = signQuery(query, 'secret')
    expect(verifyShopifyOAuthQuery(query, 'secret')).toBe(true)
    expect(verifyShopifyOAuthQuery({ ...query, hmac: 'bad' }, 'secret')).toBe(false)
  })
})
