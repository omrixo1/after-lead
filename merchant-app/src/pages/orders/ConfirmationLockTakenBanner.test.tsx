// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { translate } from '@/lib/i18n'

describe('confirmation lock-taken banner', () => {
  it('FR copy matches the blocking call-screen banner', () => {
    expect(
      translate('fr', 'confirmationQueue.lockTaken.banner', { name: 'Tasnim', time: '14:32' }),
    ).toBe('Commande reprise par Tasnim à 14:32 — passez à la suivante')
  })

  it('EN and AR banners stay filled', () => {
    expect(translate('en', 'confirmationQueue.lockTaken.banner', { name: 'Tasnim', time: '14:32' })).toContain(
      'Tasnim',
    )
    expect(translate('ar', 'confirmationQueue.lockTaken.banner', { name: 'Tasnim', time: '14:32' })).toContain(
      'Tasnim',
    )
  })
})
