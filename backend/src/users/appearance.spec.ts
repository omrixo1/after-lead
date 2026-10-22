import { ForbiddenException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { sanitizeAppearance } from './appearance-sanitize'
import { UsersService } from './users.service'

describe('sanitizeAppearance', () => {
  it('conserve les clés connues et valeurs valides', () => {
    expect(
      sanitizeAppearance({
        theme: 'dark',
        accentColor: '#FC5A31',
        textSize: 'xlarge',
        density: 'spacious',
        sidebarCollapsedDefault: true,
      }),
    ).toEqual({
      theme: 'dark',
      accentColor: '#fc5a31',
      textSize: 'xlarge',
      density: 'spacious',
      sidebarCollapsedDefault: true,
    })
  })

  it('rejette valeurs inconnues, hex invalide et clés étrangères', () => {
    expect(
      sanitizeAppearance({
        theme: 'neon',
        accentColor: 'red',
        density: 'huge',
        hacker: 'x',
        sidebarCollapsedDefault: 'oui',
      }),
    ).toEqual({})
  })

  it('entrée non-objet → objet vide', () => {
    expect(sanitizeAppearance(null)).toEqual({})
    expect(sanitizeAppearance('dark')).toEqual({})
    expect(sanitizeAppearance([1, 2])).toEqual({})
  })
})

describe('UsersService.updateWorkspaceAppearance (garde de rôle)', () => {
  function makeService() {
    const prisma = {
      tenant: { update: jest.fn(async () => ({})) },
    }
    return { svc: new UsersService(prisma as never, {} as never, {} as never), prisma }
  }

  it('AGENT refusé', async () => {
    const { svc } = makeService()
    await expect(
      svc.updateWorkspaceAppearance('t1', MembershipRole.AGENT, { theme: 'dark' }),
    ).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('OWNER accepté et assaini', async () => {
    const { svc, prisma } = makeService()
    const res = await svc.updateWorkspaceAppearance('t1', MembershipRole.OWNER, {
      theme: 'dark',
      accentColor: '#ABC123',
      inconnu: 1,
    })
    expect(res.appearance).toEqual({ theme: 'dark', accentColor: '#abc123' })
    expect(prisma.tenant.update).toHaveBeenCalled()
  })

  it('TENANT_ADMIN accepté', async () => {
    const { svc } = makeService()
    await expect(
      svc.updateWorkspaceAppearance('t1', MembershipRole.TENANT_ADMIN, {}),
    ).resolves.toEqual({ appearance: {} })
  })
})
