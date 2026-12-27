import { ForbiddenException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { ConfirmationService } from '../confirmation/confirmation.service'
import { assertCanEditCustomerShippingFee } from './shipping-fee-edit'

describe('customer delivery fee edit', () => {
  it('returns 403 when an AGENT changes the customer delivery fee', async () => {
    const confirmation = new ConfirmationService({} as never, {} as never, {} as never, {} as never)
    await expect(
      confirmation.patchOrder('t1', 'agent1', 'order1', { shippingFee: 9 }, MembershipRole.AGENT),
    ).rejects.toBeInstanceOf(ForbiddenException)
    try {
      await confirmation.patchOrder('t1', 'agent1', 'order1', { shippingFee: 0 }, MembershipRole.AGENT)
      throw new Error('expected 403')
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException)
      expect((err as ForbiddenException).getStatus()).toBe(403)
      expect((err as ForbiddenException).getResponse()).toMatchObject({
        messageCode: 'orders.shippingFeeAgentForbidden',
      })
    }
  })

  it('lets owners and admins change the customer delivery fee', () => {
    expect(() => assertCanEditCustomerShippingFee(MembershipRole.OWNER)).not.toThrow()
    expect(() => assertCanEditCustomerShippingFee(MembershipRole.TENANT_ADMIN)).not.toThrow()
  })
})

