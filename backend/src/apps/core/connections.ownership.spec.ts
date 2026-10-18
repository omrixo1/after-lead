import { ForbiddenException, NotFoundException } from '@nestjs/common'

import { ConnectionsService } from './connections.service'

describe('ConnectionsService.getOwned', () => {
  it('403 si la connexion appartient à un autre tenant', async () => {
    const prisma = {
      appConnection: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'c1',
          tenantId: 'tenant-b',
          provider: 'shopify',
        }),
      },
    }
    const service = new ConnectionsService(prisma as never, {} as never, { notifyPlatformAdminsDeduped: jest.fn() } as never)
    await expect(service.getOwned('tenant-a', 'c1')).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('404 si la connexion n’existe pas', async () => {
    const prisma = {
      appConnection: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    }
    const service = new ConnectionsService(prisma as never, {} as never, { notifyPlatformAdminsDeduped: jest.fn() } as never)
    await expect(service.getOwned('tenant-a', 'missing')).rejects.toBeInstanceOf(NotFoundException)
  })
})
