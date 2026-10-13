import { GdprWebhooksService } from './gdpr-webhooks.service'

describe('GdprWebhooksService', () => {
  it('customers/data_request notifie les admins', async () => {
    const notifyPlatformAdmins = jest.fn().mockResolvedValue({ created: 1 })
    const svc = new GdprWebhooksService(
      {} as never,
      { notifyPlatformAdmins } as never,
    )
    await svc.handleCustomersDataRequest('c1', {
      shop_domain: 'demo.myshopify.com',
      customer: { id: 9 },
    })
    expect(notifyPlatformAdmins).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'gdpr.customers_data_request' }),
    )
  })

  it('customers/redact anonymise les commandes', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 2 })
    const findMany = jest.fn().mockResolvedValue([])
    const prisma = {
      order: { updateMany },
      webhookReceipt: { findMany, updateMany: jest.fn() },
    }
    const svc = new GdprWebhooksService(prisma as never, { notifyPlatformAdmins: jest.fn() } as never)
    const res = await svc.handleCustomersRedact('c1', {
      orders_to_redact: [11, 12],
      customer: { email: 'a@b.com' },
    })
    expect(res.updated).toBe(2)
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ customerName: 'Redacted', customerPhone: '' }),
      }),
    )
  })

  it('shop/redact purge PII commandes + receipts', async () => {
    const orderUpdate = jest.fn().mockResolvedValue({ count: 5 })
    const receiptUpdate = jest.fn().mockResolvedValue({ count: 3 })
    const prisma = {
      order: { updateMany: orderUpdate },
      webhookReceipt: { updateMany: receiptUpdate },
    }
    const svc = new GdprWebhooksService(prisma as never, { notifyPlatformAdmins: jest.fn() } as never)
    const res = await svc.handleShopRedact('c1')
    expect(res.orders).toBe(5)
    expect(orderUpdate).toHaveBeenCalled()
    expect(receiptUpdate).toHaveBeenCalled()
  })
})
