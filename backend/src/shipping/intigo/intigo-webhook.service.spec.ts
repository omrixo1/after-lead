import { createHmac, randomBytes } from 'crypto'
import { WebhookReceiptStatus } from '@prisma/client'

import { intigoWebhookSignature } from './intigo-webhook-signature'
import { IntigoWebhookService } from './intigo-webhook.service'

describe('IntigoWebhookService.ingest (happy path, mocked)', () => {
  const secret = 'whsec_test_' + randomBytes(8).toString('hex')
  const enc = 'enc:' + secret
  const account = {
    id: 'acc_intigo_1',
    tenantId: 't1',
    carrierKey: 'intigo',
    active: true,
    webhookSecretEnc: enc,
    lastWebhookAt: null,
  }

  function buildService(prisma: Record<string, unknown>) {
    const crypto = {
      decryptUtf8: (s: string) => (s.startsWith('enc:') ? s.slice(4) : s),
      encryptUtf8: (s: string) => 'enc:' + s,
      decryptJson: () => ({}),
    }
    const intigo = {
      clientFor: () => ({}),
      applyPolledStatus: jest.fn(async () => undefined),
    }
    const lotHandover = { handOver: jest.fn(async () => ({ handedOver: 1 })) }
    return new IntigoWebhookService(
      prisma as never,
      crypto as never,
      intigo as never,
      lotHandover as never,
    )
  }

  it('rejects bad signature (accepted=false → 401)', async () => {
    const prisma = {
      carrierAccount: {
        findFirst: jest.fn(async () => account),
        update: jest.fn(),
      },
      intigoWebhookEvent: { create: jest.fn() },
    }
    const svc = buildService(prisma)
    const body = Buffer.from('{"data":{"nid":"N1","new_status":2000}}')
    const bad = await svc.ingest(account.id, body, 'sha256=00')
    expect(bad.accepted).toBe(false)
    expect(prisma.intigoWebhookEvent.create).not.toHaveBeenCalled()
  })

  it('does not mark Actif on signature-ok but incomplete payload', async () => {
    const prisma = {
      carrierAccount: {
        findFirst: jest.fn(async () => account),
        update: jest.fn(),
      },
      intigoWebhookEvent: { create: jest.fn() },
    }
    const svc = buildService(prisma)
    const body = Buffer.from(JSON.stringify({ event_type: 'ping', data: {} }))
    const sig = intigoWebhookSignature(secret, body)
    const ok = await svc.ingest(account.id, body, sig)
    expect(ok.accepted).toBe(true)
    expect(prisma.intigoWebhookEvent.create).not.toHaveBeenCalled()
    expect(prisma.carrierAccount.update).not.toHaveBeenCalled()
  })

  it('does not mark Actif when nid is unknown (no order)', async () => {
    const prisma = {
      carrierAccount: {
        findFirst: jest.fn(async () => account),
        update: jest.fn(async () => account),
      },
      intigoWebhookEvent: { create: jest.fn() },
      order: { findFirst: jest.fn(async () => null) },
    }
    const svc = buildService(prisma)
    const payload = {
      event_type: 'parcel.status_changed',
      timestamp: '2026-04-02T12:00:00.000Z',
      data: { nid: 'NID99', old_status: 1000, new_status: 2000, status_label: 'En attente' },
    }
    const body = Buffer.from(JSON.stringify(payload))
    const sig = intigoWebhookSignature(secret, body)
    const ok = await svc.ingest(account.id, body, sig)
    expect(ok.accepted).toBe(true)
    expect(prisma.intigoWebhookEvent.create).not.toHaveBeenCalled()
    expect(prisma.carrierAccount.update).not.toHaveBeenCalled()
  })

  it('stores inbox row and marks Actif when nid matches an order', async () => {
    const prisma = {
      carrierAccount: {
        findFirst: jest.fn(async () => account),
        update: jest.fn(async () => account),
      },
      intigoWebhookEvent: {
        create: jest.fn(async (args: { data: { status: WebhookReceiptStatus } }) => ({
          id: 'ev1',
          ...args.data,
        })),
        findMany: jest.fn(async () => []),
        findFirst: jest.fn(async () => null),
        update: jest.fn(),
      },
      order: { findFirst: jest.fn(async () => ({ id: 'ord1' })) },
    }
    const svc = buildService(prisma)
    const payload = {
      event_type: 'parcel.status_changed',
      timestamp: '2026-04-02T12:00:00.000Z',
      data: { nid: 'NID99', old_status: 1000, new_status: 2000, status_label: 'En attente' },
    }
    const body = Buffer.from(JSON.stringify(payload))
    const sig = intigoWebhookSignature(secret, body)
    const ok = await svc.ingest(account.id, body, sig)
    expect(ok.accepted).toBe(true)
    expect(prisma.intigoWebhookEvent.create).toHaveBeenCalled()
    expect(prisma.carrierAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: account.id },
        data: expect.objectContaining({ lastWebhookAt: expect.any(Date) }),
      }),
    )
  })
})

/** Sanity: helper matches what Intigo sends (sha256= + hex). */
describe('intigoWebhookSignature format', () => {
  it('matches createHmac hex', () => {
    const secret = 'abc'
    const body = Buffer.from('{"a":1}')
    const expected = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex')
    expect(intigoWebhookSignature(secret, body)).toBe(expected)
  })
})
