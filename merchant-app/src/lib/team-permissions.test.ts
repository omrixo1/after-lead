import { describe, expect, it } from 'vitest'

import { ALL_PERMISSION_KEYS, grantPermission } from '@/lib/team-permissions'

describe('team permissions', () => {
  it('lists manual pack confirmation as its own key', () => {
    expect(ALL_PERMISSION_KEYS).toContain('wms.pack.manual_confirm')
  })

  it('warehouse managers get manual pack confirmation, the team page and handouts by default', () => {
    expect(grantPermission(['wms.view'], 'wms.all_warehouses')).toEqual([
      'wms.view',
      'wms.all_warehouses',
      'wms.pack.manual_confirm',
      'wms.team.view',
      'wms.handouts.manage',
    ])
  })

  it('packers do not get it with plain packing', () => {
    expect(grantPermission(['wms.view'], 'wms.pack')).toEqual(['wms.view', 'wms.pack'])
  })

  it('does not duplicate keys', () => {
    expect(grantPermission(['wms.pack.manual_confirm'], 'wms.all_warehouses')).toEqual([
      'wms.pack.manual_confirm',
      'wms.all_warehouses',
      'wms.team.view',
      'wms.handouts.manage',
    ])
  })
})
