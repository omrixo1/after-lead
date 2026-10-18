import { ConnectionRequestStatus } from '@prisma/client'

import { hashInstallToken, installLinkExpiresAt } from './install-link-token'
import { ConnectionRequestsService } from './connection-requests.service'

describe('ConnectionRequestsService stable install link', () => {
  const connection = {
    id: 'conn_1',
    tenantId: 't1',
    provider: 'shopify',
    name: 'shop',
    externalAccountId: 'demo.myshopify.com',
    credentialsEnc: 'enc',
    status: 'PENDING',
    settings: {},
  }

  function makeService(overrides: {
    findFirst?: jest.Mock
    update?: jest.Mock
    refreshAuthorizeUrl?: jest.Mock
  }) {
    const prisma = {
      connectionRequest: {
        findFirst: overrides.findFirst ?? jest.fn(),
        update: overrides.update ?? jest.fn(),
        findUnique: jest.fn(),
      },
    }
    const registry = {
      get: () => ({
        refreshAuthorizeUrl: overrides.refreshAuthorizeUrl ?? jest.fn().mockResolvedValue('https://shopify/authorize?fresh=1'),
        connect: jest.fn(),
      }),
    }
    return new ConnectionRequestsService(
      prisma as never,
      {} as never,
      registry as never,
      { notifyTenantManagers: jest.fn() } as never,
      { getBaseUrl: () => 'https://api.example.com', webhookCallbackUrl: () => 'https://api.example.com/webhooks/shopify' } as never,
    )
  }

  it('après 1h : token encore valide → authorize URL fraîche (nouveau state)', async () => {
    const plain = 'stable-token-plain'
    const issuedAt = Date.now() - 60 * 60 * 1000 // 1h ago
    const expiresAt = installLinkExpiresAt(issuedAt)
    const refreshAuthorizeUrl = jest.fn().mockResolvedValue('https://shop.myshopify.com/admin/oauth/authorize?state=fresh')
    const svc = makeService({
      findFirst: jest.fn().mockResolvedValue({
        id: 'req_1',
        status: ConnectionRequestStatus.READY_TO_INSTALL,
        installTokenHash: hashInstallToken(plain),
        installTokenExpiresAt: expiresAt,
        connection,
      }),
      refreshAuthorizeUrl,
    })

    const result = await svc.beginInstallFromStableToken(plain)
    expect(result).toEqual({ authorizeUrl: 'https://shop.myshopify.com/admin/oauth/authorize?state=fresh' })
    expect(refreshAuthorizeUrl).toHaveBeenCalledWith(connection)
  })

  it('token expiré → 410', async () => {
    const plain = 'expired-token'
    const svc = makeService({
      findFirst: jest.fn().mockResolvedValue({
        id: 'req_1',
        status: ConnectionRequestStatus.READY_TO_INSTALL,
        installTokenHash: hashInstallToken(plain),
        installTokenExpiresAt: new Date(Date.now() - 1000),
        connection,
      }),
    })
    const result = await svc.beginInstallFromStableToken(plain)
    expect(result).toMatchObject({ status: 410 })
    expect('error' in result && result.error).toMatch(/expiré/i)
  })

  it('token inconnu → 410', async () => {
    const svc = makeService({
      findFirst: jest.fn().mockResolvedValue(null),
    })
    const result = await svc.beginInstallFromStableToken('nope')
    expect(result).toMatchObject({ status: 410 })
  })

  it('demande pas READY_TO_INSTALL → 409', async () => {
    const plain = 'tok'
    const svc = makeService({
      findFirst: jest.fn().mockResolvedValue({
        id: 'req_1',
        status: ConnectionRequestStatus.IN_PROGRESS,
        installTokenHash: hashInstallToken(plain),
        installTokenExpiresAt: installLinkExpiresAt(),
        connection,
      }),
    })
    const result = await svc.beginInstallFromStableToken(plain)
    expect(result).toMatchObject({ status: 409 })
  })
})
