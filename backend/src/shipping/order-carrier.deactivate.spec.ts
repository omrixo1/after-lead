import { ConflictException } from '@nestjs/common'
import { MembershipRole, OrderStatus } from '@prisma/client'

import { OrderCarrierService } from './order-carrier.service'

describe('deactivate livreur', () => {
  const tenantId = 't1'
  const account = {
    id: 'acc-intigo',
    tenantId,
    carrierKey: 'intigo',
    name: 'Intigo',
    active: true,
    isDefault: true,
  }

  function build(previewish: { rules?: number; pending?: number; others?: Array<{ id: string; name: string; carrierKey: string }> }) {
    const prisma = {
      carrierAccount: {
        findFirst: jest.fn(async () => account),
        update: jest.fn(async () => ({ ...account, active: false })),
        findMany: jest.fn(async () => []),
      },
      tenantShippingSettings: {
        findUnique: jest.fn(async () => ({ defaultCarrierAccountId: account.id })),
      },
      carrierAssignmentRule: {
        count: jest.fn(async () => previewish.rules ?? 0),
        updateMany: jest.fn(async () => ({ count: 0 })),
      },
      boutique: {
        count: jest.fn(async () => 0),
        updateMany: jest.fn(async () => ({ count: 0 })),
      },
      order: {
        count: jest.fn(async () => previewish.pending ?? 0),
        findMany: jest.fn(async () =>
          previewish.pending
            ? [{ id: 'ord-1', trackingNumber: null, status: OrderStatus.CONFIRMED, shipmentSyncedAt: null }]
            : [],
        ),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    }
    const accounts = {
      setDefault: jest.fn(async () => account),
      clearDefault: jest.fn(async () => undefined),
      recordAccountActivity: jest.fn(),
    }
    const svc = new OrderCarrierService(prisma as never, accounts as never, { get: jest.fn() } as never)
    jest.spyOn(svc, 'choices').mockResolvedValue(
      (previewish.others ?? [{ id: 'acc-shipper', name: 'Shipper', carrierKey: 'shipper' }]).map((c) => ({
        ...c,
        labelFirst: false,
        requireDelegation: true,
        isDefault: false,
        labelRequired: true,
        testMode: false,
        coveredGovernorates: null,
      })),
    )
    jest.spyOn(svc, 'ensureAssigned').mockResolvedValue(new Map([['ord-1', null]]))
    return { svc, prisma, accounts }
  }

  it('asks which carrier replaces the default when pending orders exist', async () => {
    const { svc } = build({ pending: 2, rules: 1 })
    await expect(svc.deactivate(tenantId, account.id, MembershipRole.OWNER, 'u1', {})).rejects.toBeInstanceOf(
      ConflictException,
    )
  })

  it('« aucun » clears the default, deactivates, and reassigns pending orders by the rules', async () => {
    const { svc, prisma, accounts } = build({ pending: 1 })
    const result = await svc.deactivate(tenantId, account.id, MembershipRole.OWNER, 'u1', {
      replacementAccountId: null,
    })
    expect(accounts.clearDefault).toHaveBeenCalledWith(tenantId)
    expect(prisma.carrierAccount.update).toHaveBeenCalledWith({
      where: { id: account.id },
      data: { active: false, isDefault: false },
    })
    expect(svc.ensureAssigned).toHaveBeenCalledWith(tenantId, ['ord-1'])
    expect(result).toMatchObject({ ok: true, blocked: 1, reassigned: 0 })
    expect(accounts.recordAccountActivity).toHaveBeenCalled()
  })
})
