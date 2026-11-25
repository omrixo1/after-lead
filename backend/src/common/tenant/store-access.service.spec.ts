import { ForbiddenException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { StoreAccessService } from './store-access.service'

function make(membership: unknown) {
  const prisma = {
    membership: { findFirst: jest.fn().mockResolvedValue(membership) },
    order: { findFirst: jest.fn() },
    boutique: { count: jest.fn(), findMany: jest.fn() },
  }
  return { svc: new StoreAccessService(prisma as never), prisma }
}

describe('StoreAccessService', () => {
  it('OWNER and TENANT_ADMIN see every store without a DB read', async () => {
    const { svc, prisma } = make(null)
    expect(await svc.scopeFor({ tenantId: 't', userId: 'u', role: MembershipRole.OWNER })).toEqual({ all: true })
    expect(await svc.scopeFor({ tenantId: 't', userId: 'u', role: MembershipRole.TENANT_ADMIN })).toEqual({ all: true })
    expect(prisma.membership.findFirst).not.toHaveBeenCalled()
  })

  it('unrestricted members see every store', async () => {
    const { svc } = make({ role: MembershipRole.AGENT, restrictStores: false, storeAccess: [] })
    expect(await svc.scopeFor({ tenantId: 't', userId: 'u' })).toEqual({ all: true })
  })

  it('restricted members are limited to their rows (empty list = nothing, fail closed)', async () => {
    const a = make({ role: MembershipRole.AGENT, restrictStores: true, storeAccess: [{ boutiqueId: 'b1' }, { boutiqueId: 'b2' }] })
    expect(await a.svc.scopeFor({ tenantId: 't', userId: 'u' })).toEqual({ all: false, boutiqueIds: ['b1', 'b2'] })
    const b = make({ role: MembershipRole.AGENT, restrictStores: true, storeAccess: [] })
    const scope = await b.svc.scopeFor({ tenantId: 't', userId: 'u' })
    expect(b.svc.resolve(scope)).toEqual([])
  })

  it('missing membership never widens access', async () => {
    const { svc } = make(null)
    expect(await svc.scopeFor({ tenantId: 't', userId: 'u' })).toEqual({ all: false, boutiqueIds: [] })
  })

  it('resolve: requested store outside the scope is a 403, "all"/omitted maps to the scope', () => {
    const { svc } = make(null)
    const scope = { all: false as const, boutiqueIds: ['b1', 'b2'] }
    expect(svc.resolve(scope, 'b1')).toEqual(['b1'])
    expect(() => svc.resolve(scope, 'b9')).toThrow(ForbiddenException)
    expect(svc.resolve(scope, 'all')).toEqual(['b1', 'b2'])
    expect(svc.resolve(scope)).toEqual(['b1', 'b2'])
    expect(svc.resolve({ all: true })).toBeUndefined()
    expect(svc.resolve({ all: true }, 'b9')).toEqual(['b9'])
  })

  it('rows without a store are hidden from restricted members only', () => {
    const { svc } = make(null)
    expect(svc.allows({ all: true }, null)).toBe(true)
    expect(svc.allows({ all: false, boutiqueIds: ['b1'] }, null)).toBe(false)
    expect(svc.allows({ all: false, boutiqueIds: ['b1'] }, 'b1')).toBe(true)
  })

  it('assertOrder 403s on another store and passes unknown orders through', async () => {
    const { svc, prisma } = make(null)
    const scope = { all: false as const, boutiqueIds: ['b1'] }
    prisma.order.findFirst.mockResolvedValueOnce({ boutiqueId: 'b2' })
    await expect(svc.assertOrder(scope, 't', 'o1')).rejects.toThrow(ForbiddenException)
    prisma.order.findFirst.mockResolvedValueOnce({ boutiqueId: 'b1' })
    await expect(svc.assertOrder(scope, 't', 'o1')).resolves.toBeUndefined()
    prisma.order.findFirst.mockResolvedValueOnce(null)
    await expect(svc.assertOrder(scope, 't', 'o1')).resolves.toBeUndefined()
  })
})
