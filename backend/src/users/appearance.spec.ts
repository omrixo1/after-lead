import { ForbiddenException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { sanitizeAppearance } from './appearance-sanitize'
import { sanitizeSidebarModules } from './sidebar-modules'
import { UsersService, setClientPrefsColumnReadyForTests } from './users.service'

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

describe('UsersService.updatePreferences (appearance merge)', () => {
  beforeEach(() => {
    setClientPrefsColumnReadyForTests(true)
  })

  it('fusionne un PATCH partiel (theme) sans effacer les autres clés', async () => {
    const prisma = {
      userPreference: {
        findUnique: jest.fn(async () => ({
          appearance: { theme: 'system', density: 'compact', textSize: 'large' },
        })),
        upsert: jest.fn(async ({ update }: { update: { appearance?: unknown } }) => ({
          weeklyDigest: true,
          securityAlerts: true,
          locale: 'fr',
          timezone: 'Europe/Paris',
          fontScale: 'normal',
          cardDensity: 'comfortable',
          sidebarSize: 'normal',
          contentWidth: 'wide',
          appearance: update.appearance,
          navState: {},
          selectedBoutiqueId: null,
        })),
      },
    }
    const svc = new UsersService(prisma as never, {} as never, {} as never)
    const res = await svc.updatePreferences('u1', { appearance: { theme: 'light' } })
    expect(res.appearance).toEqual({
      theme: 'light',
      density: 'compact',
      textSize: 'large',
    })
    expect(prisma.userPreference.upsert).toHaveBeenCalled()
  })
})

describe('UsersService.updateWorkspaceAppearance (garde de rôle)', () => {
  function makeService(appearanceDefaults: unknown = {}) {
    const prisma = {
      tenant: {
        findUnique: jest.fn(async () => ({ appearanceDefaults })),
        update: jest.fn(async () => ({})),
      },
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
    const { svc, prisma } = makeService({ workspaceLogo: 'https://cdn.example/logo.png' })
    const res = await svc.updateWorkspaceAppearance('t1', MembershipRole.OWNER, {
      theme: 'dark',
      accentColor: '#ABC123',
      inconnu: 1,
    })
    expect(res.appearance).toEqual({ theme: 'dark', accentColor: '#abc123' })
    expect(prisma.tenant.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          appearanceDefaults: {
            theme: 'dark',
            accentColor: '#abc123',
            workspaceLogo: 'https://cdn.example/logo.png',
          },
        },
      }),
    )
  })

  it('TENANT_ADMIN accepté', async () => {
    const { svc } = makeService()
    await expect(
      svc.updateWorkspaceAppearance('t1', MembershipRole.TENANT_ADMIN, {}),
    ).resolves.toEqual({ appearance: {} })
  })
})

describe('sanitizeSidebarModules', () => {
  it('défaut = tout activé', () => {
    expect(sanitizeSidebarModules(null)).toEqual({
      analytics: true,
      finance: true,
      orders: true,
      products: true,
      procurement: true,
      pos: true,
    })
  })

  it('fusionne les booléens connus et ignore le reste', () => {
    expect(
      sanitizeSidebarModules({ pos: false, finance: false, hacker: true, analytics: 'no' }),
    ).toEqual({
      analytics: true,
      finance: false,
      orders: true,
      products: true,
      procurement: true,
      pos: false,
    })
  })
})

describe('UsersService.updateSidebarModules (garde de rôle)', () => {
  function makeService() {
    const prisma = {
      tenant: { update: jest.fn(async () => ({})) },
    }
    return { svc: new UsersService(prisma as never, {} as never, {} as never), prisma }
  }

  it('AGENT refusé', async () => {
    const { svc } = makeService()
    await expect(
      svc.updateSidebarModules('t1', MembershipRole.AGENT, { pos: false }),
    ).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('OWNER accepté', async () => {
    const { svc, prisma } = makeService()
    const res = await svc.updateSidebarModules('t1', MembershipRole.OWNER, { pos: false })
    expect(res.modules.pos).toBe(false)
    expect(prisma.tenant.update).toHaveBeenCalled()
  })
})
