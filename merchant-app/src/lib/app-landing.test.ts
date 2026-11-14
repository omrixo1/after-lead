import { describe, expect, it } from 'vitest'

import { appLandingPath } from '@/lib/app-landing'
import type { MyAccess } from '@/lib/team-api'

const financeOnly: MyAccess = {
  isAdmin: false,
  permissions: ['finance.view'],
  stagesUnrestricted: true,
  stageView: null,
  stageManage: null,
  viewAssignedOnly: false,
}

describe('appLandingPath', () => {
  it('sends packers to preparation and agents to confirmation', () => {
    expect(appLandingPath({ platformRole: null, membershipRole: 'PREPARATEUR' })).toBe(
      '/app/wms/preparation',
    )
    expect(appLandingPath({ platformRole: null, membershipRole: 'AGENT' })).toBe(
      '/app/orders/confirmation',
    )
  })

  it('keeps owners on Accueil', () => {
    expect(appLandingPath({ platformRole: null, membershipRole: 'OWNER' })).toBe('/app')
  })

  it('sends finance-only members to Finance', () => {
    expect(appLandingPath({ platformRole: null, membershipRole: 'COURIER' }, financeOnly)).toBe(
      '/app/finance',
    )
  })
})
