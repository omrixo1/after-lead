import { describe, expect, it } from 'vitest'

import { appLandingPath } from '@/lib/app-landing'
import type { MyAccess } from '@/lib/team-api'

function access(permissions: string[], extra?: Partial<MyAccess>): MyAccess {
  return {
    isAdmin: false,
    permissions,
    stagesUnrestricted: true,
    stageView: null,
    stageManage: null,
    viewAssignedOnly: false,
    ...extra,
  }
}

const financeOnly = access(['finance.overview'])

describe('appLandingPath', () => {
  it('lands on the first page the team permissions allow', () => {
    expect(
      appLandingPath(
        { platformRole: null, membershipRole: 'PREPARATEUR' },
        access(['orders.view', 'confirmation.view']),
      ),
    ).toBe('/app/orders')
    expect(
      appLandingPath({ platformRole: null, membershipRole: 'AGENT' }, access(['confirmation.view'])),
    ).toBe('/app/orders/confirmation')
    expect(
      appLandingPath({ platformRole: null, membershipRole: 'PREPARATEUR' }, access(['warehouse.prep.pack', 'inventory.view'])),
    ).toBe('/app/wms/preparation')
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
