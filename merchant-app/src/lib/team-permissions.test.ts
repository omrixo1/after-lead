import { describe, expect, it } from 'vitest'
import {
  OLD_TO_NEW_PERMISSIONS,
  PERMISSION_KEYS,
  PERMISSION_PRESETS,
  mapStoredPermissionKeys,
} from '@afterlead/shared'

import { collectNavCoverageIds, NAV_VIEW_KEYS } from '@/lib/nav-permission-coverage'
import { ALL_PERMISSION_KEYS, applyPermissionToggle, grantPermission } from '@/lib/team-permissions'

describe('team permissions', () => {
  it('maps every sidebar item and tab to exactly one view key', () => {
    const ids = collectNavCoverageIds()
    const missing = ids.filter((id) => !NAV_VIEW_KEYS[id])
    expect(missing).toEqual([])
    for (const id of ids) {
      expect(NAV_VIEW_KEYS[id], id).toBeTruthy()
      expect(PERMISSION_KEYS).toContain(NAV_VIEW_KEYS[id])
    }
    const viewKeys = Object.values(NAV_VIEW_KEYS)
    expect(new Set(viewKeys).size).toBeGreaterThan(10)
  })

  it('presets only contain catalogue keys', () => {
    for (const [id, keys] of Object.entries(PERMISSION_PRESETS)) {
      expect(keys.length, id).toBeGreaterThan(0)
      for (const key of keys) expect(ALL_PERMISSION_KEYS).toContain(key)
    }
    expect(PERMISSION_PRESETS.sub_admin).not.toContain('settings.users')
    expect(PERMISSION_PRESETS.sub_admin).not.toContain('finance.payroll')
    expect(PERMISSION_PRESETS.sub_admin).not.toContain('settings.brands_delete')
    expect(PERMISSION_PRESETS.confirmation_agent).toContain('confirmation.act')
  })

  it('maps every old key onto new keys and never drops access', () => {
    for (const [oldKey, next] of Object.entries(OLD_TO_NEW_PERMISSIONS)) {
      expect(next.length, oldKey).toBeGreaterThan(0)
      const mapped = mapStoredPermissionKeys([oldKey])
      for (const key of next) expect(mapped).toContain(key)
    }
  })

  it('ticking an action also ticks Voir, and unticking Voir clears the page', () => {
    expect(applyPermissionToggle([], 'orders.edit', true)).toEqual(expect.arrayContaining(['orders.edit', 'orders.view']))
    expect(applyPermissionToggle(['orders.view', 'orders.edit', 'orders.cancel'], 'orders.view', false)).toEqual([])
    expect(applyPermissionToggle([], 'orders.view_assigned', true)).toEqual(['orders.view_assigned'])
    expect(applyPermissionToggle(['orders.view_assigned'], 'orders.edit', true)).toEqual(
      expect.arrayContaining(['orders.view_assigned', 'orders.edit']),
    )
    expect(applyPermissionToggle(['orders.view_assigned'], 'orders.edit', true)).not.toContain('orders.view')
  })

  it('warehouse managers still get related defaults', () => {
    expect(grantPermission([], 'warehouse.all_warehouses')).toEqual(
      expect.arrayContaining(['warehouse.all_warehouses', 'warehouse.prep.view', 'warehouse.prep.manual_confirm']),
    )
  })
})
