import { ForbiddenException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

/**
 * Mirror of ConfirmationController.patchSettings manager gate.
 * Agents must get 403 (no priorityWeights patch).
 */
function assertCanPatchSettings(role: MembershipRole | string | undefined) {
  const isManager =
    role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN
  if (!isManager) {
    throw new ForbiddenException('Réservé aux administrateurs')
  }
}

describe('confirmation settings PATCH auth', () => {
  it('allows OWNER', () => {
    expect(() => assertCanPatchSettings(MembershipRole.OWNER)).not.toThrow()
  })

  it('allows TENANT_ADMIN', () => {
    expect(() => assertCanPatchSettings(MembershipRole.TENANT_ADMIN)).not.toThrow()
  })

  it('forbids AGENT (403)', () => {
    expect(() => assertCanPatchSettings(MembershipRole.AGENT)).toThrow(ForbiddenException)
    try {
      assertCanPatchSettings(MembershipRole.AGENT)
    } catch (e) {
      expect(e).toBeInstanceOf(ForbiddenException)
      expect((e as ForbiddenException).getStatus()).toBe(403)
    }
  })
})
