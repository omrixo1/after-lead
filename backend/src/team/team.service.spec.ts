import { ForbiddenException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { TeamService } from './team.service'

describe('TeamService role rules', () => {
  const service = new TeamService(
    {} as never,
    {} as never,
    {} as never,
    { invalidateUser: () => undefined } as never,
    { invalidateUser: () => undefined } as never,
    {} as never,
  )

  it('OWNER peut gérer OWNER', () => {
    expect(() =>
      (service as unknown as { assertCanManageRole: (a: MembershipRole, t: MembershipRole) => void }).assertCanManageRole(
        MembershipRole.OWNER,
        MembershipRole.OWNER,
      ),
    ).not.toThrow()
  })

  it('TENANT_ADMIN ne peut pas gérer OWNER', () => {
    expect(() =>
      (service as unknown as { assertCanManageRole: (a: MembershipRole, t: MembershipRole) => void }).assertCanManageRole(
        MembershipRole.TENANT_ADMIN,
        MembershipRole.OWNER,
      ),
    ).toThrow(ForbiddenException)
  })

  it('AGENT ne peut pas gérer', () => {
    expect(() =>
      (service as unknown as { assertCanManageRole: (a: MembershipRole, t: MembershipRole) => void }).assertCanManageRole(
        MembershipRole.AGENT,
        MembershipRole.AGENT,
      ),
    ).toThrow(ForbiddenException)
  })
})
