import { describe, expect, it } from 'vitest'
import { resolveNavGroupOpen } from './nav-groups'

describe('resolveNavGroupOpen', () => {
  it('hors section : la préférence persistée décide', () => {
    expect(resolveNavGroupOpen(true, false, false)).toBe(true)
    expect(resolveNavGroupOpen(false, false, false)).toBe(false)
    // Un repli de visite résiduel ne doit rien changer hors section.
    expect(resolveNavGroupOpen(true, false, true)).toBe(true)
    expect(resolveNavGroupOpen(false, false, true)).toBe(false)
  })

  it('à l’arrivée dans la section : ouvert même si la préférence est repliée', () => {
    expect(resolveNavGroupOpen(false, true, false)).toBe(true)
    expect(resolveNavGroupOpen(true, true, false)).toBe(true)
  })

  it('pendant la visite : le clic peut replier le groupe actif (le `|| actif` ne bloque plus)', () => {
    expect(resolveNavGroupOpen(true, true, true)).toBe(false)
    expect(resolveNavGroupOpen(false, true, true)).toBe(false)
  })
})
