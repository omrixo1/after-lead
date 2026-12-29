import {
  OLD_TO_NEW_PERMISSIONS,
  PERMISSION_KEYS,
  PERMISSION_PRESETS,
  expandPermissionKeys,
  mapStoredPermissionKeys,
  persistPermissionKeys,
} from './permissions'

describe('permission catalogue mapping', () => {
  it('maps every old key to existing new keys', () => {
    for (const [oldKey, next] of Object.entries(OLD_TO_NEW_PERMISSIONS)) {
      expect(next.length).toBeGreaterThan(0)
      for (const key of next) expect(PERMISSION_KEYS).toContain(key)
      expect(mapStoredPermissionKeys([oldKey])).toEqual(expect.arrayContaining([...next]))
    }
  })

  it('keeps old handler keys as aliases after expansion', () => {
    const expanded = expandPermissionKeys(['orders.manage'])
    expect(expanded).toContain('orders.edit')
    expect(expanded).toContain('orders.manage')
  })

  it('does not widen assigned-only into full order view', () => {
    const expanded = expandPermissionKeys(['orders.view_assigned'])
    expect(expanded).toContain('orders.view_assigned')
    expect(expanded).not.toContain('orders.view')
  })

  it('persists only new catalogue keys', () => {
    expect(persistPermissionKeys(['orders.manage', 'wms.pick']).every((key) => PERMISSION_KEYS.includes(key))).toBe(true)
    expect(persistPermissionKeys(['orders.manage'])).not.toContain('orders.manage')
  })

  it('presets stay inside the catalogue', () => {
    for (const keys of Object.values(PERMISSION_PRESETS)) {
      for (const key of keys) expect(PERMISSION_KEYS).toContain(key)
    }
  })
})
