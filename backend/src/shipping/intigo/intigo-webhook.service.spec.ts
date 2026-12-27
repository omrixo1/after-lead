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

  it('rejects unsigned calls (accepted=false → 401)', async () => {
    const prisma = {
      carrierAccount: {
        findFirst: jest.fn(async () => account),
        update: jest.fn(),
      },
      intigoWebhookEvent: { create: jest.fn() },
    }
    const svc = buildService(prisma)
    const body = Buffer.from('{"data":{"nid":"N1","new_status":2000}}')
    const unsigned = await svc.ingest(account.id, body, undefined)
    expect(unsigned.accepted).toBe(false)
    expect(prisma.intigoWebhookEvent.create).not.toHaveBeenCalled()
  })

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

  it('dedupes retries on nid + X-Webhook-Timestamp (Partner V3.4 up to 3 retries)', async () => {
    const creates: Array<{ data: { eventAt: Date; nid: string } }> = []
    const prisma = {
      carrierAccount: {
        findFirst: jest.fn(async () => account),
        update: jest.fn(async () => account),
      },
      intigoWebhookEvent: {
        create: jest.fn(async (args: { data: { eventAt: Date; nid: string } }) => {
          if (creates.length > 0) {
            const err = new Error('Unique constraint failed on the fields: (`accountId`,`nid`,`newStatus`,`eventAt`)')
            throw err
          }
          creates.push(args)
          return { id: 'ev1', ...args.data }
        }),
        findMany: jest.fn(async () => []),
      },
      order: { findFirst: jest.fn(async () => ({ id: 'ord1' })) },
    }
    const svc = buildService(prisma)
    const payload = {
      event_type: 'parcel.status_changed',
      // Payload timestamp differs on purpose — header wins for dedupe.
      timestamp: '2026-04-02T12:00:00.000Z',
      data: { nid: 'NID99', old_status: 1000, new_status: 2000, status_label: 'En attente' },
    }
    const body = Buffer.from(JSON.stringify(payload))
    const sig = intigoWebhookSignature(secret, body)
    const headerTs = '2026-04-02T12:00:01.000Z'
    expect(await svc.ingest(account.id, body, sig, headerTs)).toEqual({ accepted: true })
    expect(await svc.ingest(account.id, body, sig, headerTs)).toEqual({ accepted: true })
    expect(prisma.intigoWebhookEvent.create).toHaveBeenCalledTimes(2)
    expect(creates[0]!.data.eventAt.toISOString()).toBe(headerTs)
    expect(creates[0]!.data.nid).toBe('NID99')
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
