import { WebhookIngestController } from './webhook-ingest.controller'

describe('WebhookIngestController CONNECTED gate', () => {
  it('ignore (200) si connexion DISCONNECTED', async () => {
    const controller = new WebhookIngestController(
      {
        tryGet: () => ({
          resolveConnection: async () => 'c1',
          verifyWebhook: () => true,
          getEventMeta: () => ({ eventId: 'e1', topic: 'orders/create' }),
        }),
      } as never,
      {
        appConnection: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'c1',
            provider: 'shopify',
            status: 'DISCONNECTED',
          }),
          update: jest.fn(),
        },
        webhookReceipt: { create: jest.fn() },
      } as never,
      { enqueueKick: jest.fn() } as never,
    )

    const req = {
      rawBody: Buffer.from('{}'),
      body: {},
      headers: { 'x-shopify-topic': 'orders/create', 'x-shopify-shop-domain': 'x.myshopify.com' },
    }
    const res = await controller.ingestProvider('shopify', req as never)
    expect(res).toEqual({ ok: true, ignored: 'not_connected' })
  })
})
