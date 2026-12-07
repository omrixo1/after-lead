// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { shouldIgnoreSchedulePopoverOutsideClick } from './confirmation-decision-schedule'

describe('shouldIgnoreSchedulePopoverOutsideClick', () => {
  it('ignores clicks inside the status dropdown menu', () => {
    const menu = document.createElement('div')
    menu.setAttribute('data-slot', 'dropdown-menu-content')
    const item = document.createElement('button')
    menu.appendChild(item)
    document.body.appendChild(menu)
    expect(shouldIgnoreSchedulePopoverOutsideClick(item)).toBe(true)
    menu.remove()
  })

  it('does not ignore normal outside targets', () => {
    const el = document.createElement('div')
    expect(shouldIgnoreSchedulePopoverOutsideClick(el)).toBe(false)
  })
})