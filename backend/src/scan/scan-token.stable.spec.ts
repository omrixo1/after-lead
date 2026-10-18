import { createHash } from 'crypto'
import { OrderStatus } from '@prisma/client'

import { ScanTokenService } from './scan-token.service'

function hash(raw: string) {
  return createHash('sha256').update(raw).digest('hex')
}

describe('ScanTokenService — token stable à la réimpression', () => {
  function makeSvc() {
    const tokens: Array<{
      id: string
      tenantId: string
      orderId: string
      tokenHash: string
      tokenPrefix: string
      rawToken: string | null
      revokedAt: Date | null
      createdAt: Date
      order: {
        id: string
        tenantId: string
        status: OrderStatus
        cancelled: boolean
        shipmentSyncedAt: Date | null
      }
    }> = []
    let seq = 0
    const order: {
      id: string
      tenantId: string
      status: OrderStatus
      cancelled: boolean
      shipmentSyncedAt: Date | null
    } = {
      id: 'o1',
      tenantId: 't1',
      status: OrderStatus.PACKING,
      cancelled: false,
      shipmentSyncedAt: new Date(),
    }

    const prisma: any = {
      order: {
        findFirst: jest.fn(async ({ where }: { where: { id: string; tenantId: string } }) =>
          where.id === order.id && where.tenantId === order.tenantId ? { id: order.id } : null,
        ),
        findMany: jest.fn(async () => [{ id: order.id, tenantId: order.tenantId }]),
      },
      orderScanToken: {
        findFirst: jest.fn(
          async ({
            where,
            orderBy,
          }: {
            where: Record<string, unknown>
            orderBy?: { createdAt: 'desc' | 'asc' }
          }) => {
            let rows = tokens.filter((t) => {
              if (where.tokenHash && t.tokenHash !== where.tokenHash) return false
              if (where.tenantId && t.tenantId !== where.tenantId) return false
              if (where.orderId && t.orderId !== where.orderId) return false
              if (where.revokedAt === null && t.revokedAt !== null) return false
              if (
                where.rawToken &&
                typeof where.rawToken === 'object' &&
                where.rawToken !== null &&
                'not' in (where.rawToken as object) &&
                (where.rawToken as { not: null }).not === null &&
                t.rawToken == null
              ) {
                return false
              }
              return true
            })
            if (orderBy?.createdAt === 'desc') {
              rows = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            }
            const hit = rows[0]
            return hit
              ? {
                  ...hit,
                  order: { ...order },
                }
              : null
          },
        ),
        updateMany: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { orderId?: string; tenantId?: string; revokedAt?: null }
            data: { revokedAt: Date }
          }) => {
            let n = 0
            for (const t of tokens) {
              if (where.orderId && t.orderId !== where.orderId) continue
              if (where.tenantId && t.tenantId !== where.tenantId) continue
              if (where.revokedAt === null && t.revokedAt !== null) continue
              t.revokedAt = data.revokedAt
              n += 1
            }
            return { count: n }
          },
        ),
        create: jest.fn(
          async ({
            data,
          }: {
            data: {
              tenantId: string
              orderId: string
              tokenHash: string
              tokenPrefix: string
              rawToken?: string
            }
          }) => {
            const row = {
              id: `tok${++seq}`,
              tenantId: data.tenantId,
              orderId: data.orderId,
              tokenHash: data.tokenHash,
              tokenPrefix: data.tokenPrefix,
              rawToken: data.rawToken ?? null,
              revokedAt: null as Date | null,
              createdAt: new Date(Date.now() + seq),
              order: { ...order },
            }
            tokens.push(row)
            return row
          },
        ),
      },
      $transaction: jest.fn(async (fn: (tx: any) => Promise<unknown>) => fn(prisma)),
    }

    const svc = new ScanTokenService(prisma as never, {
      get: (k: string) => (k === 'PUBLIC_APP_URL' ? 'https://app.afterlead.io' : undefined),
    } as never)

    return { svc, tokens, order, prisma }
  }

  it('print → reprint → même URL / même token', async () => {
    const { svc } = makeSvc()
    const first = await svc.ensureForPrint('t1', 'o1')
    const second = await svc.ensureForPrint('t1', 'o1')
    expect(second.token).toBe(first.token)
    expect(second.url).toBe(first.url)
    expect(second.url).toBe(`https://app.afterlead.io/s/${first.token}`)
  })

  it('scan du premier token après réimpression → active', async () => {
    const { svc } = makeSvc()
    const first = await svc.ensureForPrint('t1', 'o1')
    await svc.ensureForPrint('t1', 'o1')
    const hit = await svc.lookupToken(first.token)
    expect(hit.state).toBe('active')
    if (hit.state === 'active') expect(hit.orderId).toBe('o1')
  })

  it('après Annuler l’envoi, l’ancien QR → revoked', async () => {
    const { svc, order } = makeSvc()
    const issued = await svc.ensureForPrint('t1', 'o1')
    await svc.revokeAllForOrder('t1', 'o1')
    order.shipmentSyncedAt = null
    order.status = OrderStatus.CONFIRMED
    const hit = await svc.lookupToken(issued.token)
    expect(hit.state).toBe('revoked')
  })

  it('token révoqué mais envoi encore actif → toujours scannable', async () => {
    const { svc, tokens } = makeSvc()
    const issued = await svc.ensureForPrint('t1', 'o1')
    tokens[0]!.revokedAt = new Date()
    const hit = await svc.lookupToken(issued.token)
    expect(hit.state).toBe('active')
  })

  it('hash lookup cohérent avec rawToken stocké', async () => {
    const { svc, tokens } = makeSvc()
    const issued = await svc.ensureForPrint('t1', 'o1')
    expect(tokens[0]!.rawToken).toBe(issued.token)
    expect(tokens[0]!.tokenHash).toBe(hash(issued.token))
  })
})
