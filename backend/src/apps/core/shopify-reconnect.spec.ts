import { ConnectionRequestStatus } from '@prisma/client'

import { CredentialsCryptoService } from './credentials-crypto'
import { ConnectionRequestsService } from './connection-requests.service'
import { ConnectionsService } from './connections.service'

describe('Shopify reconnect after disconnect', () => {
  const crypto = new CredentialsCryptoService({
    get: (k: string) => (k === 'APP_CREDENTIALS_ENCRYPTION_KEY' ? 'unit-test-key' : undefined),
  } as never)

  function makeConnectionsService(prisma: Record<string, unknown>) {
    return new ConnectionsService(prisma as never, crypto, { notifyPlatformAdmins: jest.fn() } as never)
  }

  it('wipeAccessToken conserve clientId / clientSecret', async () => {
    const enc = crypto.encryptJson({
      clientId: 'cid-keep',
      clientSecret: 'sec-keep',
      accessToken: 'shpat_drop',
      oauthState: 'nonce',
      shop: 'afterlead-test.myshopify.com',
      mode: 'oauth',
    })
    const update = jest.fn(async ({ data }: { data: { credentialsEnc: string; status: string } }) => ({
      id: 'c1',
      ...data,
    }))
    const prisma = {
      appConnection: {
        findUnique: jest.fn(async () => ({
          id: 'c1',
          credentialsEnc: enc,
        })),
        update,
      },
    }
    const connections = makeConnectionsService(prisma)
    await connections.wipeAccessToken('c1')
    expect(update).toHaveBeenCalled()
    const nextEnc = update.mock.calls[0][0].data.credentialsEnc as string
    const next = crypto.decryptJson<{
      clientId?: string
      clientSecret?: string
      accessToken?: string
      oauthState?: string
    }>(nextEnc)
    expect(next.clientId).toBe('cid-keep')
    expect(next.clientSecret).toBe('sec-keep')
    expect(next.accessToken).toBeUndefined()
    expect(next.oauthState).toBeUndefined()
    expect(update.mock.calls[0][0].data.status).toBe('DISCONNECTED')
    expect(connections.hasAppCredentials({ credentialsEnc: nextEnc })).toBe(true)
  })

  it('beginMerchantReconnect avec credentials → installUrl stable', async () => {
    const enc = crypto.encryptJson({
      clientId: 'cid',
      clientSecret: 'sec',
      shop: 'afterlead-test.myshopify.com',
      mode: 'oauth',
    })
    const connection = {
      id: 'c1',
      tenantId: 't1',
      provider: 'shopify',
      name: 'afterlead-test',
      externalAccountId: 'afterlead-test.myshopify.com',
      status: 'DISCONNECTED',
      credentialsEnc: enc,
      settings: {},
    }
    const requestUpdate = jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'r1',
      tenantId: 't1',
      provider: 'shopify',
      externalAccountId: 'afterlead-test.myshopify.com',
      ...data,
    }))
    const prisma = {
      appConnection: {
        findFirst: jest.fn(async () => connection),
        findUnique: jest.fn(async () => connection),
      },
      connectionRequest: {
        findFirst: jest.fn(async () => ({
          id: 'r1',
          tenantId: 't1',
          provider: 'shopify',
          externalAccountId: 'afterlead-test.myshopify.com',
          status: ConnectionRequestStatus.COMPLETED,
          connectionId: 'c1',
        })),
        update: requestUpdate,
        create: jest.fn(),
      },
    }
    const connections = makeConnectionsService(prisma)
    jest.spyOn(connections, 'getOwned').mockResolvedValue(connection as never)
    const notifications = { notifyPlatformAdmins: jest.fn(), notifyTenantManagers: jest.fn() }
    const publicApi = { getBaseUrl: () => 'https://api.test' }
    const registry = { get: () => ({}) }
    const svc = new ConnectionRequestsService(
      prisma as never,
      connections,
      registry as never,
      notifications as never,
      publicApi as never,
    )
    const res = await svc.beginMerchantReconnect('t1', 'c1', 'u1')
    expect(res.needsAdminPrep).toBe(false)
    if (!res.needsAdminPrep) {
      expect(res.installUrl).toMatch(/^https:\/\/api\.test\/apps\/shopify\/start\//)
    }
    expect(requestUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: ConnectionRequestStatus.READY_TO_INSTALL,
          connectionId: 'c1',
        }),
      }),
    )
  })

  it('beginMerchantReconnect sans credentials → needsAdminPrep + REQUESTED (COMPLETED rouvert)', async () => {
    const enc = crypto.encryptJson({
      shop: 'afterlead-test.myshopify.com',
      mode: 'oauth',
      // pas de clientId / clientSecret
    })
    const connection = {
      id: 'c1',
      tenantId: 't1',
      provider: 'shopify',
      name: 'afterlead-test',
      externalAccountId: 'afterlead-test.myshopify.com',
      status: 'DISCONNECTED',
      credentialsEnc: enc,
      settings: {},
    }
    const requestUpdate = jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'r1',
      tenantId: 't1',
      provider: 'shopify',
      externalAccountId: 'afterlead-test.myshopify.com',
      tenant: { name: 'Tenant', slug: 't' },
      ...data,
    }))
    const prisma = {
      appConnection: {
        findFirst: jest.fn(async () => connection),
        findUnique: jest.fn(async () => connection),
      },
      connectionRequest: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(null) // no active
          .mockResolvedValueOnce({
            id: 'r1',
            tenantId: 't1',
            provider: 'shopify',
            externalAccountId: 'afterlead-test.myshopify.com',
            status: ConnectionRequestStatus.COMPLETED,
            connectionId: 'c1',
            requestedById: 'u0',
          }),
        update: requestUpdate,
        create: jest.fn(),
      },
    }
    const connections = makeConnectionsService(prisma)
    jest.spyOn(connections, 'getOwned').mockResolvedValue(connection as never)
    const notifications = { notifyPlatformAdmins: jest.fn(), notifyTenantManagers: jest.fn() }
    const svc = new ConnectionRequestsService(
      prisma as never,
      connections,
      { get: () => ({}) } as never,
      notifications as never,
      { getBaseUrl: () => 'https://api.test' } as never,
    )
    const res = await svc.beginMerchantReconnect('t1', 'c1', 'u1')
    expect(res.needsAdminPrep).toBe(true)
    if (res.needsAdminPrep) {
      expect(res.message).toBe('Reconnexion à préparer par notre équipe')
    }
    expect(requestUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: ConnectionRequestStatus.REQUESTED,
          connectionId: 'c1',
        }),
      }),
    )
    expect(notifications.notifyPlatformAdmins).toHaveBeenCalled()
  })

  it('createRequest n’est pas bloqué par une demande COMPLETED', async () => {
    const prisma = {
      appConnection: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      connectionRequest: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(null) // activeElsewhere
          .mockResolvedValueOnce(null) // active same tenant
          .mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'r-new',
          tenantId: 't1',
          provider: 'shopify',
          externalAccountId: data.externalAccountId,
          status: data.status,
          createdAt: new Date(),
          updatedAt: new Date(),
          installUrl: null,
          rejectReason: null,
          connectionId: null,
          contactPhone: null,
          readyAt: null,
          completedAt: null,
          cancelledAt: null,
          rejectedAt: null,
          tenant: { name: 'T', slug: 't' },
        })),
      },
    }
    // alreadyConnected check uses findFirst with CONNECTED — null
    // Simulate COMPLETED exists but active filter returns null (createRequest only checks ACTIVE)
    const connections = makeConnectionsService(prisma)
    const notifications = { notifyPlatformAdmins: jest.fn() }
    const svc = new ConnectionRequestsService(
      prisma as never,
      connections,
      { get: () => ({}) } as never,
      notifications as never,
      { getBaseUrl: () => 'https://api.test' } as never,
    )
    const created = await svc.createRequest({
      tenantId: 't1',
      userId: 'u1',
      provider: 'shopify',
      externalAccountId: 'afterlead-test.myshopify.com',
    })
    expect(created.status).toBe(ConnectionRequestStatus.REQUESTED)
    expect(prisma.connectionRequest.create).toHaveBeenCalled()
  })

  it('reconnect uses the card shop and does not rewrite another store request', async () => {
    const enc = crypto.encryptJson({
      clientId: 'cid',
      clientSecret: 'sec',
      shop: 'rdyxjm-b0.myshopify.com',
      mode: 'oauth',
    })
    const connection = {
      id: 'c-real',
      tenantId: 't1',
      provider: 'shopify',
      name: 'rdyxjm-b0',
      externalAccountId: 'rdyxjm-b0.myshopify.com',
      status: 'DISCONNECTED',
      credentialsEnc: enc,
      settings: {},
    }
    const requestUpdate = jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({
      id: where.id,
      tenantId: 't1',
      provider: 'shopify',
      externalAccountId: 'rdyxjm-b0.myshopify.com',
      ...data,
    }))
    const prisma = {
      appConnection: {
        findFirst: jest.fn(async () => connection),
        findUnique: jest.fn(async () => connection),
      },
      connectionRequest: {
        findFirst: jest.fn(async ({ where }: { where: { connectionId?: string; externalAccountId?: string } }) => {
          if (where.externalAccountId && where.externalAccountId !== 'rdyxjm-b0.myshopify.com') {
            return {
              id: 'r-typo',
              tenantId: 't1',
              provider: 'shopify',
              externalAccountId: 'rdyxjm-bo.myshopify.com',
              status: ConnectionRequestStatus.READY_TO_INSTALL,
              connectionId: 'c-typo',
              installTokenHash: 'keep-me',
            }
          }
          return {
            id: 'r-real',
            tenantId: 't1',
            provider: 'shopify',
            externalAccountId: 'rdyxjm-b0.myshopify.com',
            status: ConnectionRequestStatus.COMPLETED,
            connectionId: 'c-real',
          }
        }),
        update: requestUpdate,
        create: jest.fn(),
      },
    }
    const connections = makeConnectionsService(prisma)
    jest.spyOn(connections, 'getOwned').mockResolvedValue(connection as never)
    const svc = new ConnectionRequestsService(
      prisma as never,
      connections,
      { get: () => ({}) } as never,
      { notifyPlatformAdmins: jest.fn(), notifyTenantManagers: jest.fn() } as never,
      { getBaseUrl: () => 'https://api.test' } as never,
    )
    const res = await svc.beginMerchantReconnect('t1', 'c-real', 'u1')
    expect(res.needsAdminPrep).toBe(false)
    expect(requestUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'r-real' },
      }),
    )
    expect(requestUpdate.mock.calls.every((call) => call[0].where.id === 'r-real')).toBe(true)
  })

  it('createRequest refuse un domaine 0/o proche d’une boutique existante', async () => {
    const prisma = {
      appConnection: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([{ externalAccountId: 'rdyxjm-b0.myshopify.com' }]),
      },
      connectionRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
    }
    const svc = new ConnectionRequestsService(
      prisma as never,
      makeConnectionsService(prisma),
      { get: () => ({}) } as never,
      { notifyPlatformAdmins: jest.fn() } as never,
      { getBaseUrl: () => 'https://api.test' } as never,
    )
    await expect(
      svc.createRequest({
        tenantId: 't1',
        userId: 'u1',
        provider: 'shopify',
        externalAccountId: 'rdyxjm-bo.myshopify.com',
      }),
    ).rejects.toMatchObject({ status: 409 })
    expect(prisma.connectionRequest.create).not.toHaveBeenCalled()
  })
})
