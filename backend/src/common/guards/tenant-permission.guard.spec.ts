import { ForbiddenException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { PERMISSIONS } from '../../team/permissions'
import { TenantPermissionGuard } from './tenant-permission.guard'

/**
 * Enforcement des permissions d’équipe — un cas autorisé + un cas refusé
 * pour chaque clé du catalogue (donc chaque module).
 */

function makeGuard(teamsPermissions: string[][], role: MembershipRole) {
  const reflector = {
    getAllAndOverride: (key: string) => {
      if (key === 'require_permission') return (globalThis as any).__required as string[]
      if (key === 'owner_only') return (globalThis as any).__ownerOnly as string | undefined
      return undefined
    },
  }
  const tenantContext = {
    requireActiveMembership: async () => ({ tenantId: 't1', role }),
  }
  const prisma = {
    workTeamMember: {
      findMany: async () =>
        teamsPermissions.map((permissions) => ({ team: { permissions } })),
    },
  }
  return new TenantPermissionGuard(reflector as any, tenantContext as any, prisma as any)
}

function contextFor(role: MembershipRole) {
  const user: JwtPayloadUser = {
    sub: 'u1',
    email: 'a@b.c',
    sid: 's1',
    tokenVersion: 1,
    aud: 'app' as any,
    tenantId: 't1',
    membershipRole: role,
  }
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as any
}

const MODULE_KEYS: Record<string, string[]> = {}
for (const def of PERMISSIONS) {
  ;(MODULE_KEYS[def.module] ??= []).push(def.key)
}

describe('TenantPermissionGuard', () => {
  afterEach(() => {
    delete (globalThis as any).__required
    delete (globalThis as any).__ownerOnly
  })

  it('refuse un handler sans @RequirePermission', async () => {
    ;(globalThis as any).__required = undefined
    const guard = makeGuard([], MembershipRole.AGENT)
    await expect(guard.canActivate(contextFor(MembershipRole.AGENT))).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('OWNER passe sans équipe', async () => {
    ;(globalThis as any).__required = ['orders.delete']
    const guard = makeGuard([], MembershipRole.OWNER)
    await expect(guard.canActivate(contextFor(MembershipRole.OWNER))).resolves.toBe(true)
  })

  it('TENANT_ADMIN passe comme OWNER, même avec une équipe vide', async () => {
    ;(globalThis as any).__required = ['orders.delete']
    const emptyTeam = makeGuard([[]], MembershipRole.TENANT_ADMIN)
    await expect(emptyTeam.canActivate(contextFor(MembershipRole.TENANT_ADMIN))).resolves.toBe(true)
    ;(globalThis as any).__required = ['settings.users']
    const noTeam = makeGuard([], MembershipRole.TENANT_ADMIN)
    await expect(noTeam.canActivate(contextFor(MembershipRole.TENANT_ADMIN))).resolves.toBe(true)
  })

  it('TENANT_ADMIN reste bloqué sur @OwnerOnly', async () => {
    ;(globalThis as any).__ownerOnly = 'workspace security'
    ;(globalThis as any).__required = ['home.view']
    const guard = makeGuard([], MembershipRole.TENANT_ADMIN)
    await expect(guard.canActivate(contextFor(MembershipRole.TENANT_ADMIN))).rejects.toBeInstanceOf(ForbiddenException)
  })

  // Un cas autorisé + un cas refusé par module.
  for (const [module, keys] of Object.entries(MODULE_KEYS)) {
    it(`${module} : autorisé quand une équipe donne la permission`, async () => {
      ;(globalThis as any).__required = [keys[0]]
      const guard = makeGuard([[keys[0]]], MembershipRole.AGENT)
      await expect(guard.canActivate(contextFor(MembershipRole.AGENT))).resolves.toBe(true)
    })

    it(`${module} : refusé (403) sans la permission`, async () => {
      const denied = keys.find((key) => key !== 'home.view') ?? keys[0]
      ;(globalThis as any).__required = [denied]
      const guard = makeGuard([['autre.permission']], MembershipRole.AGENT)
      if (denied === 'home.view') {
        await expect(guard.canActivate(contextFor(MembershipRole.AGENT))).resolves.toBe(true)
        return
      }
      await expect(guard.canActivate(contextFor(MembershipRole.AGENT))).rejects.toBeInstanceOf(
        ForbiddenException,
      )
    })
  }

  it('union de plusieurs équipes', async () => {
    ;(globalThis as any).__required = ['inventory.adjust']
    const guard = makeGuard([['orders.view'], ['inventory.adjust']], MembershipRole.AGENT)
    await expect(guard.canActivate(contextFor(MembershipRole.AGENT))).resolves.toBe(true)
  })

  it('ancienne clé confirmation.view_assigned reste lisible avant la migration JSON', async () => {
    ;(globalThis as any).__required = ['confirmation.view_assigned']
    const guard = makeGuard([['confirmation.view_assigned']], MembershipRole.AGENT)
    await expect(guard.canActivate(contextFor(MembershipRole.AGENT))).resolves.toBe(true)
    ;(globalThis as any).__required = ['confirmation.act']
    const actor = makeGuard([['confirmation.view_assigned', 'confirmation.act']], MembershipRole.AGENT)
    await expect(actor.canActivate(contextFor(MembershipRole.AGENT))).resolves.toBe(true)
  })

  it('sémantique OU : une clé parmi plusieurs suffit', async () => {
    ;(globalThis as any).__required = ['orders.view', 'orders.view_assigned']
    const guard = makeGuard([['orders.view_assigned']], MembershipRole.AGENT)
    await expect(guard.canActivate(contextFor(MembershipRole.AGENT))).resolves.toBe(true)
  })

  it('préparateur sans équipe : plus de droits implicites', async () => {
    ;(globalThis as any).__required = ['warehouse.prep.pack']
    const guard = makeGuard([], MembershipRole.PREPARATEUR)
    await expect(guard.canActivate(contextFor(MembershipRole.PREPARATEUR))).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('préparateur avec équipe : les droits viennent de l’équipe, pas du rôle', async () => {
    ;(globalThis as any).__required = ['orders.view']
    const guard = makeGuard([['orders.view', 'confirmation.view']], MembershipRole.PREPARATEUR)
    await expect(guard.canActivate(contextFor(MembershipRole.PREPARATEUR))).resolves.toBe(true)
    ;(globalThis as any).__required = ['warehouse.prep.pack']
    await expect(guard.canActivate(contextFor(MembershipRole.PREPARATEUR))).rejects.toBeInstanceOf(
      ForbiddenException,
    )
  })

  it('confirmation manuelle : inventory.adjust ne suffit pas', async () => {
    ;(globalThis as any).__required = ['warehouse.prep.manual_confirm']
    const guard = makeGuard([['inventory.adjust', 'warehouse.prep.pack']], MembershipRole.AGENT)
    await expect(guard.canActivate(contextFor(MembershipRole.AGENT))).rejects.toBeInstanceOf(
      ForbiddenException,
    )
  })

  it('aucune équipe = aucune permission', async () => {
    ;(globalThis as any).__required = ['products.view']
    const guard = makeGuard([], MembershipRole.AGENT)
    await expect(guard.canActivate(contextFor(MembershipRole.AGENT))).rejects.toBeInstanceOf(
      ForbiddenException,
    )
  })
})
