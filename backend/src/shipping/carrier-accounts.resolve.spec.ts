import { MembershipRole } from '@prisma/client'

import { CarrierAccountsService } from './carrier-accounts.service'
import type { CarrierAssignmentService } from './carrier-assignment.service'

describe('CarrierAccountsService.resolveForOrder + rules', () => {
  const tenantId = 't1'
  const intigo = {
    id: 'acc_intigo',
    tenantId,
    carrierKey: 'intigo',
    name: 'Intigo',
    active: true,
    credentialsEnc: '',
    isDefault: true,
    warehouseId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    settingsJson: null,
    defaultDeliveryFee: null,
  }

  function build(assignmentResolve: CarrierAssignmentService['resolve']) {
    const prisma = {
      carrierAccount: {
        findFirst: jest.fn(async (args: { where: Record<string, unknown> }) => {
          if (args.where.id === intigo.id) return intigo
          if (args.where.warehouseId) return null
          if (args.where.id && args.where.id !== intigo.id) return null
          return intigo
        }),
      },
      tenantShippingSettings: {
        findUnique: jest.fn(async () => ({ defaultCarrierAccountId: intigo.id })),
      },
    }
    const assignment = { resolve: jest.fn(assignmentResolve) }
    const svc = new CarrierAccountsService(
      prisma as never,
      { encryptJson: jest.fn(), decryptJson: jest.fn() } as never,
      { get: jest.fn(), list: jest.fn(), require: jest.fn() } as never,
      { ensureTariff: jest.fn() } as never,
      assignment as never,
    )
    return { svc, assignment, prisma }
  }

  it('explicit account wins over rules', async () => {
    const { svc, assignment } = build(async () => ({ kind: 'none' }))
    const acc = await svc.resolveForOrder(tenantId, null, intigo.id, {
      shippingGov: 'Sfax',
    })
    expect(acc?.id).toBe(intigo.id)
    expect(assignment.resolve).not.toHaveBeenCalled()
  })

  it('rules none → null (Sans transporteur)', async () => {
    const { svc, assignment } = build(async () => ({ kind: 'none' }))
    const acc = await svc.resolveForOrder(tenantId, 'wh1', undefined, {
      shippingGov: 'Sfax',
      warehouseId: 'wh1',
    })
    expect(acc).toBeNull()
    expect(assignment.resolve).toHaveBeenCalled()
  })

  it('rules account → that account', async () => {
    const { svc } = build(async () => ({ kind: 'account', account: intigo as never }))
    const acc = await svc.resolveForOrder(tenantId, null, undefined, {
      shippingGov: 'Tunis',
    })
    expect(acc?.id).toBe(intigo.id)
  })

  it('no rule → legacy default', async () => {
    const { svc, prisma } = build(async () => null)
    const acc = await svc.resolveForOrder(tenantId, null, undefined, {
      shippingGov: 'Sousse',
    })
    expect(acc?.id).toBe(intigo.id)
    expect(prisma.tenantShippingSettings.findUnique).toHaveBeenCalled()
  })

  it('explicit Aucun default → null (After Lead), even if accounts exist', async () => {
    const { svc, prisma } = build(async () => null)
    ;(prisma.tenantShippingSettings.findUnique as jest.Mock).mockResolvedValue({
      defaultCarrierAccountId: null as string | null,
    })
    const acc = await svc.resolveForOrder(tenantId, null, undefined, {
      shippingGov: 'Tunis',
    })
    expect(acc).toBeNull()
    expect(prisma.carrierAccount.findFirst).not.toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId, active: true }),
      }),
    )
  })

  // silence unused import
  void MembershipRole
})
