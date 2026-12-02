import { MembershipRole } from '@prisma/client'

import { AiAccessService } from './ai-access.service'
import { defaultTenantAccessConfig } from './ai-access.types'

describe('AiAccessService.effectiveAccessFlag', () => {
  const svc = new AiAccessService({} as never)

  it('uses role default then team deny then user override', () => {
    const config = defaultTenantAccessConfig()
    config.roles.AGENT.access = 'allowed'
    expect(
      svc.effectiveAccessFlag({
        config,
        role: MembershipRole.AGENT,
        teamIds: [],
        userId: 'u1',
      }),
    ).toBe('allowed')

    config.teams.t1 = { access: 'denied' }
    expect(
      svc.effectiveAccessFlag({
        config,
        role: MembershipRole.AGENT,
        teamIds: ['t1'],
        userId: 'u1',
      }),
    ).toBe('denied')

    config.users.u1 = { access: 'allowed' }
    expect(
      svc.effectiveAccessFlag({
        config,
        role: MembershipRole.AGENT,
        teamIds: ['t1'],
        userId: 'u1',
      }),
    ).toBe('allowed')
  })
})
