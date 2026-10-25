import { MembershipRole } from '@prisma/client'

import { defaultScopesForRole } from '../ai-access.types'
import { matchIntent } from './intents.matcher'
import { loadIntentLibrary, resetIntentLibraryCache } from './intents.library'

describe('AI intents permissions', () => {
  beforeAll(() => {
    resetIntentLibraryCache()
    loadIntentLibrary()
  })

  it('returns denied for OWNER-only data intent when role is AGENT', () => {
    const agentScopes = defaultScopesForRole(MembershipRole.AGENT)
    const match = matchIntent('résumé de la journée', {
      role: MembershipRole.AGENT,
      scopes: agentScopes,
    })
    expect(match.kind).toBe('denied')
    if (match.kind === 'denied') {
      expect(match.hit.intent.id).toBe('data.today_summary')
      expect(match.hit.score).toBeGreaterThanOrEqual(0.82)
    }
  })

  it('matches for OWNER with full scopes', () => {
    const match = matchIntent('résumé de la journée', {
      role: MembershipRole.OWNER,
      scopes: defaultScopesForRole(MembershipRole.OWNER),
    })
    expect(match.kind).toBe('matched')
    if (match.kind === 'matched') {
      expect(match.hit.intent.id).toBe('data.today_summary')
    }
  })

  it('returns no_permission reply text from library fallback', () => {
    const lib = loadIntentLibrary()
    expect(lib).not.toBeNull()
    expect(lib!.fallback.no_permission_reply.fr).toMatch(/droits/i)
    expect(lib!.fallback.no_permission_reply.en).toMatch(/permission/i)
  })
})
