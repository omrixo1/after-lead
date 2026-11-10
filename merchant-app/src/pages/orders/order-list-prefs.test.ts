import { describe, expect, it } from 'vitest'

import {
  applyTabPrefs,
  canMoveTab,
  EMPTY_TAB_PREFS,
  moveTab,
  reorderTab,
  togglePin,
  userPrefKey,
} from './order-list-prefs'

const IDS = ['all', 'pending', 'confirmed', 'packing', 'shipped']

describe('order list tab prefs', () => {
  it('keeps workflow order without prefs', () => {
    expect(applyTabPrefs(IDS, EMPTY_TAB_PREFS)).toEqual(IDS)
  })

  it('puts pinned tabs right after "all", in pin order', () => {
    const prefs = togglePin(togglePin(EMPTY_TAB_PREFS, 'shipped'), 'packing')
    expect(applyTabPrefs(IDS, prefs)).toEqual(['all', 'shipped', 'packing', 'pending', 'confirmed'])
    expect(applyTabPrefs(IDS, togglePin(prefs, 'shipped'))).toEqual([
      'all',
      'packing',
      'pending',
      'confirmed',
      'shipped',
    ])
  })

  it('never moves or pins the "all" tab', () => {
    expect(togglePin(EMPTY_TAB_PREFS, 'all')).toBe(EMPTY_TAB_PREFS)
    expect(reorderTab(IDS, EMPTY_TAB_PREFS, 'shipped', 'all')).toBe(EMPTY_TAB_PREFS)
    expect(canMoveTab(IDS, EMPTY_TAB_PREFS, 'pending', -1)).toBe(false)
  })

  it('drag reorder adopts the target pin state', () => {
    const pinned = togglePin(EMPTY_TAB_PREFS, 'packing')
    const dropped = reorderTab(IDS, pinned, 'shipped', 'packing')
    expect(applyTabPrefs(IDS, dropped)).toEqual(['all', 'shipped', 'packing', 'pending', 'confirmed'])
    expect(dropped.pinned).toEqual(['shipped', 'packing'])
    const unpinned = reorderTab(IDS, dropped, 'packing', 'confirmed')
    expect(unpinned.pinned).toEqual(['shipped'])
    expect(applyTabPrefs(IDS, unpinned)).toEqual(['all', 'shipped', 'pending', 'confirmed', 'packing'])
  })

  it('moves one step within its group only', () => {
    const prefs = togglePin(EMPTY_TAB_PREFS, 'packing')
    expect(applyTabPrefs(IDS, moveTab(IDS, prefs, 'confirmed', -1))).toEqual([
      'all',
      'packing',
      'confirmed',
      'pending',
      'shipped',
    ])
    expect(canMoveTab(IDS, prefs, 'pending', -1)).toBe(false)
  })

  it('appends new workflow stages after saved ones', () => {
    const prefs = reorderTab(IDS, EMPTY_TAB_PREFS, 'shipped', 'pending')
    expect(applyTabPrefs([...IDS, 'returns'], prefs)).toEqual([
      'all',
      'shipped',
      'pending',
      'confirmed',
      'packing',
      'returns',
    ])
  })

  it('scopes keys per tenant and user', () => {
    expect(userPrefKey('orders.density', { tenantId: 't1', userId: 'u1' })).toBe('orders.density:t1:u1')
    expect(userPrefKey('orders.density', null)).toBeNull()
  })
})
