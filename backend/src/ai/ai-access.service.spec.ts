import { MembershipRole } from '@prisma/client'

import { AiAccessService } from './ai-access.service'
import {
  AI_ACCESS_DENIED_MESSAGE,
  defaultTenantAccessConfig,
  toolAllowedByScopes,
} from './ai-access.types'

describe('AiAccessService', () => {
  function makePrisma(overrides?: {
    config?: unknown
    teamIds?: string[]
  }) {
    return {
      aiTenantAccessConfig: {
        findUnique: jest.fn(async () =>
          overrides?.config != null
            ? { config: overrides.config, tenantId: 't1' }
            : null,
        ),
        upsert: jest.fn(async ({ create }: { create: { config: unknown } }) => ({
          config: create.config,
        })),
      },
      workTeamMember: {
        findMany: jest.fn(async () =>
          (overrides?.teamIds ?? []).map((teamId) => ({ teamId })),
        ),
      },
      auditLog: { create: jest.fn(async () => ({})) },
    }
  }

  it('defaults: Owner autorisé, Agent non autorisé', async () => {
    const svc = new AiAccessService(makePrisma() as never)
    const owner = await svc.resolve({
      tenantId: 't1',
      userId: 'u1',
      role: MembershipRole.OWNER,
      permissions: ['*'],
    })
    expect(owner.allowed).toBe(true)
    expect(owner.scopes.finance).toBe(true)
    expect(owner.scopes.salaries).toBe(true)

    const agent = await svc.resolve({
      tenantId: 't1',
      userId: 'a1',
      role: MembershipRole.AGENT,
      permissions: ['orders.view', 'finance.view'],
    })
    expect(agent.allowed).toBe(false)
  })

  it('Agent avec accès « mes commandes » : finance off, intersection app', async () => {
    const config = defaultTenantAccessConfig()
    config.roles.AGENT = {
      access: 'allowed',
      scopes: {
        help: true,
        orders: 'mine',
        clients: 'masked',
        productsStock: true,
        analytics: 'mine',
        delivery: false,
        finance: true, // demandé mais pas de permission app
        salaries: false,
        settings: false,
        actions: false,
      },
    }
    const svc = new AiAccessService(makePrisma({ config }) as never)
    const access = await svc.resolve({
      tenantId: 't1',
      userId: 'a1',
      role: MembershipRole.AGENT,
      permissions: ['orders.view_assigned', 'products.view', 'analytics.view'],
    })
    expect(access.allowed).toBe(true)
    expect(access.scopes.orders).toBe('mine')
    expect(access.scopes.finance).toBe(false)
    expect(access.scopes.clients).toBe('masked')
    expect(toolAllowedByScopes('getFinanceSnapshot', access.scopes)).toBe(false)
    expect(toolAllowedByScopes('searchOrders', access.scopes)).toBe(true)
  })

  it('refuse salaries sur rôle AGENT à la sauvegarde', async () => {
    const svc = new AiAccessService(makePrisma() as never)
    const config = defaultTenantAccessConfig()
    config.roles.AGENT.scopes.salaries = true
    await expect(
      svc.updateConfig({ tenantId: 't1', actorUserId: 'owner', config }),
    ).rejects.toThrow(/Salaires/)
  })

  it('user override deny gagne sur rôle allowed', async () => {
    const config = defaultTenantAccessConfig()
    config.users.uDeny = { access: 'denied' }
    const svc = new AiAccessService(makePrisma({ config }) as never)
    const access = await svc.resolve({
      tenantId: 't1',
      userId: 'uDeny',
      role: MembershipRole.OWNER,
      permissions: ['*'],
    })
    expect(access.allowed).toBe(false)
    expect(access.source).toBe('user')
  })

  it('redacte l’historique si finance hors scope', () => {
    const svc = new AiAccessService(makePrisma() as never)
    const scopes = defaultTenantAccessConfig().roles.AGENT.scopes
    const out = svc.redactMessageForScopes(
      {
        role: 'assistant',
        content: 'Voici le snapshot finance et les encaissements COD.',
        entities: [{ type: 'order', id: 'o1', label: 'CMD' }],
      },
      { ...scopes, orders: 'mine', finance: false },
    )
    expect(out.redacted).toBe(true)
    expect(out.content).toBe(AI_ACCESS_DENIED_MESSAGE)
  })
})
