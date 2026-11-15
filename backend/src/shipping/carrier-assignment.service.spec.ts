import { BadRequestException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { CarrierAssignmentService } from './carrier-assignment.service'

function makePrisma(rules: Array<Record<string, unknown>> = []) {
  const store = [...rules]
  return {
    store,
    carrierAssignmentRule: {
      findMany: jest.fn(async ({ where }: { where?: { tenantId?: string; active?: boolean } }) => {
        return store
          .filter((r) => r.tenantId === (where?.tenantId ?? r.tenantId))
          .filter((r) => (where?.active == null ? true : r.active === where.active))
          .sort((a, b) => Number(a.priority) - Number(b.priority))
      }),
      findFirst: jest.fn(async ({ where }: { where: { id: string; tenantId: string } }) =>
        store.find((r) => r.id === where.id && r.tenantId === where.tenantId) ?? null,
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          ...data,
          id: 'rule_new',
          createdAt: new Date(),
          updatedAt: new Date(),
          warehouse: null,
          boutique: null,
          carrierAccount: data.carrierAccountId
            ? { id: data.carrierAccountId, name: 'Acc', carrierKey: 'intigo' }
            : null,
        }
        store.push(row)
        return row
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = store.findIndex((r) => r.id === where.id)
        store[idx] = { ...store[idx], ...data, updatedAt: new Date() }
        return {
          ...store[idx],
          warehouse: null,
          boutique: null,
          carrierAccount: store[idx]!.carrierAccountId
            ? { id: store[idx]!.carrierAccountId, name: 'Acc', carrierKey: 'intigo' }
            : null,
        }
      }),
      delete: jest.fn(async ({ where }: { where: { id: string } }) => {
        const idx = store.findIndex((r) => r.id === where.id)
        store.splice(idx, 1)
      }),
      aggregate: jest.fn(async () => ({
        _max: { priority: store.reduce((m, r) => Math.max(m, Number(r.priority) || 0), 0) },
      })),
    },
    warehouse: {
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
        where.id.startsWith('wh') ? { id: where.id } : null,
      ),
    },
    boutique: {
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
        where.id.startsWith('b') ? { id: where.id } : null,
      ),
    },
    carrierAccount: {
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
        where.id.startsWith('acc')
          ? { id: where.id, active: true, carrierKey: 'intigo', tenantId: 't1', name: 'Acc' }
          : null,
      ),
    },
    $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  }
}

describe('CarrierAssignmentService', () => {
  const role = MembershipRole.OWNER

  it('resolve: priority + wildcards + targetNone', async () => {
    const accTunis = {
      id: 'acc_tunis',
      tenantId: 't1',
      carrierKey: 'intigo',
      name: 'Intigo Tunis',
      active: true,
      credentialsEnc: '',
      isDefault: false,
      warehouseId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      settingsJson: null,
      defaultDeliveryFee: null,
    }
    const prisma = makePrisma([
      {
        id: 'r1',
        tenantId: 't1',
        priority: 20,
        active: true,
        governorate: 'Tunis',
        delegation: null,
        warehouseId: null,
        boutiqueId: null,
        carrierAccountId: 'acc_tunis',
        targetNone: false,
        carrierAccount: accTunis,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'r2',
        tenantId: 't1',
        priority: 10,
        active: true,
        governorate: 'Sfax',
        delegation: null,
        warehouseId: null,
        boutiqueId: null,
        carrierAccountId: null,
        targetNone: true,
        carrierAccount: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ])
    const svc = new CarrierAssignmentService(prisma as never)

    const none = await svc.resolve('t1', { shippingGov: 'Sfax', shippingCity: 'Sakiet' })
    expect(none).toEqual({ kind: 'none' })

    const acc = await svc.resolve('t1', { shippingGov: 'Tunis', shippingCity: 'Centre' })
    expect(acc?.kind).toBe('account')
    if (acc?.kind === 'account') expect(acc.account.id).toBe('acc_tunis')

    const miss = await svc.resolve('t1', { shippingGov: 'Sousse' })
    expect(miss).toBeNull()
  })

  it('resolve: warehouse + brand must all match when set', async () => {
    const acc = {
      id: 'acc1',
      tenantId: 't1',
      carrierKey: 'shipper',
      name: 'Shipper',
      active: true,
      credentialsEnc: '',
      isDefault: false,
      warehouseId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      settingsJson: null,
      defaultDeliveryFee: null,
    }
    const prisma = makePrisma([
      {
        id: 'r1',
        tenantId: 't1',
        priority: 10,
        active: true,
        governorate: null,
        delegation: null,
        warehouseId: 'wh1',
        boutiqueId: 'b1',
        carrierAccountId: 'acc1',
        targetNone: false,
        carrierAccount: acc,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ])
    const svc = new CarrierAssignmentService(prisma as never)
    expect(await svc.resolve('t1', { warehouseId: 'wh1', boutiqueId: 'b2' })).toBeNull()
    expect(await svc.resolve('t1', { warehouseId: 'wh2', boutiqueId: 'b1' })).toBeNull()
    const hit = await svc.resolve('t1', { warehouseId: 'wh1', boutiqueId: 'b1' })
    expect(hit?.kind).toBe('account')
  })

  it('create requires a match criterion', async () => {
    const prisma = makePrisma()
    const svc = new CarrierAssignmentService(prisma as never)
    await expect(
      svc.create('t1', role, { targetNone: true }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('create targetNone rule', async () => {
    const prisma = makePrisma()
    const svc = new CarrierAssignmentService(prisma as never)
    const row = await svc.create('t1', role, {
      governorate: 'Tunis',
      targetNone: true,
    })
    expect(row.targetNone).toBe(true)
    expect(row.carrierAccountId).toBeNull()
    expect(row.governorate).toBe('Tunis')
  })
})
