import { ConflictException } from '@nestjs/common'

import { ConnectionRequestsService } from './connection-requests.service'

describe('ConnectionRequestsService cross-tenant', () => {
  it('bloque REQUESTED si autre tenant a une demande active', async () => {
    const svc = new ConnectionRequestsService(
      {
        appConnection: {
          findFirst: jest.fn().mockResolvedValueOnce(null), // ownedElsewhere CONNECTED/PENDING
        },
        connectionRequest: {
          findFirst: jest.fn().mockResolvedValueOnce({ id: 'r-other', tenantId: 't2' }),
          create: jest.fn(),
        },
      } as never,
      {} as never,
      {} as never,
      {} as never,
      { getBaseUrl: () => 'https://api.example.com', webhookCallbackUrl: () => 'https://api.example.com/webhooks/shopify' } as never,
    )
    await expect(
      svc.createRequest({
        tenantId: 't1',
        userId: 'u1',
        provider: 'shopify',
        externalAccountId: 'demo.myshopify.com',
      }),
    ).rejects.toBeInstanceOf(ConflictException)
  })

  it('merchantView expose IN_PROGRESS', async () => {
    const svc = new ConnectionRequestsService(
      {
        appConnection: { findMany: jest.fn().mockResolvedValue([]) },
        connectionRequest: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'r1',
              tenantId: 't1',
              provider: 'shopify',
              externalAccountId: 'demo.myshopify.com',
              status: 'IN_PROGRESS',
              requestedById: 'u1',
              contactPhone: null,
              notes: null,
              rejectReason: null,
              installUrl: null,
              connectionId: null,
              createdAt: new Date(),
              updatedAt: new Date(),
              readyAt: null,
              completedAt: null,
              cancelledAt: null,
            },
          ]),
        },
      } as never,
      { toPublic: (c: unknown) => c } as never,
      {} as never,
      {} as never,
      { getBaseUrl: () => 'https://api.example.com', webhookCallbackUrl: () => 'https://api.example.com/webhooks/shopify' } as never,
    )
    const view = await svc.merchantView('t1', 'shopify')
    expect(view.state).toBe('IN_PROGRESS')
  })
})
