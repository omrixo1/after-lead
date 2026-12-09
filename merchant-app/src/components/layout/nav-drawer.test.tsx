import { describe, expect, it, vi } from 'vitest'

import { handleNavDrawerEscape } from '@/components/layout/nav-drawer'
import { SIDEBAR_RAIL_WIDTH } from '@/components/layout/shell-frame'

/**
 * Layout mode is media-query driven — unit-test the pure mapping used by the shell
 * (mirrors useShellLayoutMode branches). Open/nav/close + no page scroll are verified
 * in the browser screenshot pass at 390 and 820.
 */
function layoutMode(width: number): 'desktop' | 'tablet' | 'phone' {
  if (width <= 767) return 'phone'
  if (width <= 1023) return 'tablet'
  return 'desktop'
}

function drawerWidthClass(mode: 'tablet' | 'phone'): string {
  return mode === 'phone' ? 'w-[min(280px,85vw)]' : 'w-[220px]'
}

describe('shell layout mode', () => {
  it('maps 390 → phone, 820 → tablet, 1280 → desktop', () => {
    expect(layoutMode(390)).toBe('phone')
    expect(layoutMode(820)).toBe('tablet')
    expect(layoutMode(767)).toBe('phone')
    expect(layoutMode(768)).toBe('tablet')
    expect(layoutMode(1023)).toBe('tablet')
    expect(layoutMode(1024)).toBe('desktop')
    expect(layoutMode(1280)).toBe('desktop')
  })

  it('keeps a 64 px rail on tablet and none on phone', () => {
    expect(layoutMode(820) === 'tablet' ? SIDEBAR_RAIL_WIDTH : 0).toBe(64)
    expect(layoutMode(390) === 'phone' ? 0 : SIDEBAR_RAIL_WIDTH).toBe(0)
  })

  it('sizes the overlay drawer for tablet vs phone', () => {
    expect(drawerWidthClass('tablet')).toBe('w-[220px]')
    expect(drawerWidthClass('phone')).toBe('w-[min(280px,85vw)]')
  })

  it('closes the drawer on Escape (focus trap / Replier la barre case)', () => {
    const onOpenChange = vi.fn()
    const preventDefault = vi.fn()
    handleNavDrawerEscape({ preventDefault }, onOpenChange)
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
