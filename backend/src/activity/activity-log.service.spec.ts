import { AuditActorType, AuditResult } from '@prisma/client'

import { ActivityLogService } from './activity-log.service'
import { GENESIS_HASH } from './activity-hash'

describe('ActivityLogService', () => {
  function makePrisma(store: {
    logs: Array<Record<string, unknown>>
    chain: { lastHash: string; lastId: string | null }
  }) {
    const tx = {
      tenantAuditChain: {
        upsert: jest.fn(async () => ({ ...store.chain, tenantId: 't1' })),
        findUnique: jest.fn(async () => ({ ...store.chain, tenantId: 't1' })),
        update: jest.fn(async ({ data }: { data: { lastHash: string; lastId: string } }) => {
          store.chain.lastHash = data.lastHash
          store.chain.lastId = data.lastId
          return store.chain
        }),
      },
      auditLog: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          store.logs.push(data)
          return data
        }),
        findMany: jest.fn(async () => store.logs),
        count: jest.fn(async () => store.logs.length),
      },
    }
    return {
      ...tx,
      $transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
      auditLog: tx.auditLog,
      tenantAuditChain: tx.tenantAuditChain,
    }
  }

  it('append écrit hash chain et refuse secrets en clair', async () => {
    const store = { logs: [] as Array<Record<string, unknown>>, chain: { lastHash: GENESIS_HASH, lastId: null as string | null } }
    const prisma = makePrisma(store)
    const svc = new ActivityLogService(prisma as never)
    const a = await svc.append(prisma as never, {
      tenantId: 't1',
      action: 'order.cancelled',
      actorUserId: 'u1',
      actorType: AuditActorType.USER,
      entityType: 'Order',
      entityId: 'o1',
      entityRef: '#1048',
      changes: {
        status: { before: 'PENDING', after: 'CANCELLED' },
        password: { before: 'x', after: 'y' },
        phone: { before: '98111222', after: '98111222' },
      },
      result: AuditResult.SUCCESS,
    })
    expect(a.rowHash).toHaveLength(64)
    expect(store.logs).toHaveLength(1)
    const changes = store.logs[0]!.changes as Record<string, { before: unknown; after: unknown }>
    expect(changes.password.after).toBe('[redacted]')
    expect(String(changes.phone.after)).toContain('***')
    expect(store.chain.lastHash).toBe(a.rowHash)

    const b = await svc.append(prisma as never, {
      tenantId: 't1',
      action: 'order.status_changed',
      actorUserId: 'u1',
      entityType: 'Order',
      entityId: 'o2',
    })
    expect(store.logs[1]!.prevHash).toBe(a.rowHash)
    expect(b.rowHash).not.toBe(a.rowHash)
  })

  it('permissions AGENT → onlyActorUserId', () => {
    const svc = new ActivityLogService({} as never)
    const scope = svc.resolveViewerScope({
      role: 'AGENT' as never,
      userId: 'agent-1',
      permissions: [],
    })
    expect(scope.onlyActorUserId).toBe('agent-1')
    expect(scope.hideFinance).toBe(true)
  })
})
