import { BadRequestException } from '@nestjs/common'
import { ConnectionRequestStatus } from '@prisma/client'

import { ConnectionRequestsService } from './connection-requests.service'

function makeSvc(findUnique: jest.Mock) {
  return new ConnectionRequestsService(
    {
      connectionRequest: { findUnique },
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {
      getBaseUrl: () => 'https://api.afterlead.io',
      webhookCallbackUrl: () => 'https://api.afterlead.io/webhooks/shopify',
    } as never,
  )
}

describe('Shopify Demandes PCD checklist', () => {
  it('inclut le correctif PCD obligatoire, Distribution Custom, IP allowlist et release', () => {
    const svc = makeSvc(jest.fn())
    const meta = svc.shopifySetupMeta()
    const joined = meta.checklist.join('\n')
    expect(joined).toMatch(/Release a version/)
    expect(joined).toMatch(/Distribution → Custom/)
    expect(joined).toMatch(/217\.76\.50\.105/)
    expect(joined).toMatch(
      /Dev Dashboard → app → Settings → Access requests → Protected customer data → Manage → niveau 1 \+ niveau 2 \(Name, Email, Phone, Address\) → Request access/,
    )
    expect(joined).toMatch(/10 déc\. 2026/)
    expect(joined).toMatch(/OBLIGATOIRE avant « Marquer prêt »/)
  })

  it('refuse Marquer prêt sans confirmation Protected customer data', async () => {
    const findUnique = jest.fn().mockResolvedValue({
      id: 'r1',
      tenantId: 't1',
      provider: 'shopify',
      externalAccountId: 'demo.myshopify.com',
      status: ConnectionRequestStatus.IN_PROGRESS,
    })
    const svc = makeSvc(findUnique)
    await expect(
      svc.registerFromRequest('r1', { clientId: 'id', clientSecret: 'secret' }),
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      svc.registerFromRequest('r1', {
        clientId: 'id',
        clientSecret: 'secret',
        protectedCustomerDataRequested: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })
})
