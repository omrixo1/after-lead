import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from './i18n'

describe('translate — unknown keys never crash', () => {
  it('returns the key when it is missing from the dictionary, with or without vars', () => {
    const key = 'activity.action.some.future.action' as MessageKey
    expect(translate('fr', key)).toBe(key)
    expect(translate('en', key, { ref: 'X' })).toBe(key)
    expect(translate('ar', key, { ref: 'X', fields: 'a' })).toBe(key)
  })

  it('translates the settings activity entries in FR / EN / AR', () => {
    for (const locale of ['fr', 'en', 'ar'] as const) {
      expect(translate(locale, 'activity.action.settings.inventory.updated' as MessageKey, { fields: 'wmsEnabled' })).toContain('wmsEnabled')
      expect(translate(locale, 'activity.action.settings.reservation_mode.changed' as MessageKey, {})).not.toContain('activity.action')
    }
  })
})
