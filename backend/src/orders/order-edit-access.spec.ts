import { ForbiddenException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { ConfirmationService } from '../confirmation/confirmation.service'
import { ShippingController } from '../shipping/shipping.controller'
import { assertCanEditCustomerShippingFee } from './order-edit-access'

describe('customer delivery fee edit', () => {
  it.each([MembershipRole.AGENT, MembershipRole.OWNER, MembershipRole.TENANT_ADMIN])(
    'returns 403 when %s changes the customer delivery fee from the confirmation queue',
    async (role) => {
      const confirmation = new ConfirmationService({} as never, {} as never, {} as never, {} as never)
      try {
        await confirmation.patchOrder('t1', 'u1', 'order1', { shippingFee: 9 }, role)
        throw new Error('expected 403')
      } catch (err) {
        expect(err).toBeInstanceOf(ForbiddenException)
        expect((err as ForbiddenException).getStatus()).toBe(403)
        expect((err as ForbiddenException).getResponse()).toMatchObject({
          messageCode: 'confirmation.shippingFeeFromOrderPage',
          message: 'Les frais de livraison se modifient depuis la fiche commande',
        })
      }
    },
  )

  it('lets owners and admins change the customer delivery fee from the order page', () => {
    expect(() => assertCanEditCustomerShippingFee(MembershipRole.OWNER)).not.toThrow()
    expect(() => assertCanEditCustomerShippingFee(MembershipRole.TENANT_ADMIN)).not.toThrow()
    expect(() => assertCanEditCustomerShippingFee(MembershipRole.AGENT)).toThrow(ForbiddenException)
  })
})

describe('carrier change', () => {
  function controller() {
    const change = jest.fn(async () => ({ changed: ['order1'], reprint: [], skipped: [] }))
    const ctrl = Object.create(ShippingController.prototype) as ShippingController
    Object.assign(ctrl, {
      tenantContext: { resolveTenantId: async () => 't1' },
      orderCarriers: { change },
    })
    return { ctrl, change }
  }

  const req = (role: MembershipRole) => ({ user: { sub: 'u1', membershipRole: role } }) as never
  const body = { orderIds: ['order1'], carrierAccountId: 'intigo-1' }

  it('returns 403 « Vous ne pouvez pas changer le livreur » when an AGENT changes the carrier', async () => {
    const { ctrl, change } = controller()
    try {
      await ctrl.changeOrdersCarrier(req(MembershipRole.AGENT), body)
      throw new Error('expected 403')
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException)
      expect((err as ForbiddenException).getStatus()).toBe(403)
      expect((err as ForbiddenException).getResponse()).toMatchObject({
        messageCode: 'orders.carrierChangeForbidden',
        message: 'Vous ne pouvez pas changer le livreur',
      })
    }
    expect(change).not.toHaveBeenCalled()
  })

  it('returns 403 when an AGENT picks a carrier while preparing or sending', async () => {
    const { ctrl } = controller()
    await expect(ctrl.prepare(req(MembershipRole.AGENT), body)).rejects.toBeInstanceOf(ForbiddenException)
    await expect(ctrl.sync(req(MembershipRole.AGENT), body)).rejects.toBeInstanceOf(ForbiddenException)
  })

  it.each([MembershipRole.OWNER, MembershipRole.TENANT_ADMIN])('lets %s change the carrier', async (role) => {
    const { ctrl, change } = controller()
    await expect(ctrl.changeOrdersCarrier(req(role), body)).resolves.toMatchObject({ changed: ['order1'] })
    expect(change).toHaveBeenCalledWith('t1', 'u1', ['order1'], 'intigo-1')
  })
})
