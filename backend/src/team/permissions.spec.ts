import { PERMISSION_KEYS, computeEffectiveAccess, sanitizePermissionKeys } from './permissions'

describe('team permissions', () => {
  it('sanitizes unknown keys', () => {
    const sanitized = sanitizePermissionKeys(['orders.view', 'nope', 'orders.view', 42])
    expect(sanitized).toEqual(expect.arrayContaining(['orders.view', 'home.view', 'calendar.view']))
    expect(sanitized).not.toContain('nope')
    expect(sanitizePermissionKeys(null)).toEqual([])
  })

  it('admin gets everything, unrestricted', () => {
    const access = computeEffectiveAccess(true, [])
    expect(access.permissions).toEqual(PERMISSION_KEYS)
    expect(access.stagesUnrestricted).toBe(true)
    expect(access.stageView).toBeNull()
  })

  it('unions team permissions and stage access (manage implies view)', () => {
    const access = computeEffectiveAccess(false, [
      {
        id: 't1',
        permissions: ['orders.view'],
        restrictStages: true,
        stageAccess: [
          { stageId: 's1', canView: true, canManage: false },
          { stageId: 's2', canView: false, canManage: true },
        ],
      },
      { id: 't2', permissions: ['orders.view_assigned'], restrictStages: true, stageAccess: [] },
    ])
    expect(access.permissions).toEqual(expect.arrayContaining(['orders.view', 'orders.view_assigned', 'home.view']))
    expect(access.stagesUnrestricted).toBe(false)
    expect(access.stageView?.sort()).toEqual(['s1', 's2'])
    expect(access.stageManage).toEqual(['s2'])
    expect(access.viewAssignedOnly).toBe(false)
  })

  it('one unrestricted team lifts the stage restriction', () => {
    const access = computeEffectiveAccess(false, [
      { id: 't1', permissions: [], restrictStages: true, stageAccess: [] },
      { id: 't2', permissions: [], restrictStages: false, stageAccess: [] },
    ])
    expect(access.stagesUnrestricted).toBe(true)
    expect(access.stageView).toBeNull()
  })

  it('assigned-only when the member lacks the full view permission', () => {
    const access = computeEffectiveAccess(false, [
      { id: 't1', permissions: ['orders.view_assigned'], restrictStages: false, stageAccess: [] },
    ])
    expect(access.viewAssignedOnly).toBe(true)
  })
})
