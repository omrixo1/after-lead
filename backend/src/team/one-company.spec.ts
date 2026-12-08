import { ConflictException } from '@nestjs/common'

import { apiMessage } from '../common/api-text'
import { TeamService } from './team.service'

describe('one company per account', () => {
  function serviceWith(findFirst: jest.Mock) {
    return new TeamService(
      { membership: { findFirst } } as never,
      {} as never,
      {} as never,
      { invalidateUser: () => undefined } as never,
      { invalidateUser: () => undefined } as never,
      {} as never,
    )
  }

  it('assertNotMemberOfOtherCompany refuses when another tenant membership exists', async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: 'm-elsewhere' })
    const service = serviceWith(findFirst)
    await expect(service.assertNotMemberOfOtherCompany('u1', 't-invite')).rejects.toBeInstanceOf(
      ConflictException,
    )
    expect(findFirst).toHaveBeenCalledWith({
      where: { userId: 'u1', tenantId: { not: 't-invite' }, disabledAt: null },
      select: { id: true },
    })
  })

  it('assertNotMemberOfOtherCompany allows when only this company (or none)', async () => {
    const findFirst = jest.fn().mockResolvedValue(null)
    const service = serviceWith(findFirst)
    await expect(service.assertNotMemberOfOtherCompany('u1', 't1')).resolves.toBeUndefined()
  })

  it('team.belongsToOtherCompany message matches the product copy', () => {
    const msg = apiMessage('team.belongsToOtherCompany') as unknown as {
      fr?: string
      en?: string
      ar?: string
      message?: string
    }
    // apiMessage may return a structured payload or a FR string depending on locale defaults.
    const text = typeof msg === 'string' ? msg : JSON.stringify(msg)
    expect(text).toMatch(/appartient déjà à une autre entreprise|already belongs to another company|ينتمي بالفعل/i)
  })
})
