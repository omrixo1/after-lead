// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  DateRangePicker,
  rangeForPreset,
  type DateRangePickerLabels,
  type DateRangePickerValue,
} from '@afterlead/ui'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const NOW = new Date('2026-12-24T12:00:00.000Z')
const TODAY = '2026-12-24'

const labels: DateRangePickerLabels = {
  select: 'Period',
  today: 'Today',
  yesterday: 'Yesterday',
  d7: 'Last 7 days',
  d30: 'Last 30 days',
  d90: 'Last 90 days',
  month: 'This month',
  lastMonth: 'Last month',
  custom: 'Custom',
  from: 'From',
  to: 'To',
  apply: 'Apply',
  cancel: 'Cancel',
  prevMonth: 'Previous month',
  nextMonth: 'Next month',
  calendar: 'Calendar',
  days: (count) => `${count} days`,
  daysSelected: (count) => `${count} days selected`,
  weekdays: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
  monthTitle: (year, month) => `${year}-${month}`,
  presetHint: (from, to) => `${from} ${to}`,
  rangeLabel: (from, to) => `${from} – ${to}`,
  futureDate: 'Future date',
}

let host: HTMLDivElement
let root: Root
let last: DateRangePickerValue | null = null

function Harness({ initial }: { initial: DateRangePickerValue }) {
  const [value, setValue] = useState(initial)
  return (
    <DateRangePicker
      value={value}
      now={NOW}
      timeZone="Africa/Tunis"
      labels={labels}
      onChange={(next) => {
        last = next
        setValue(next)
      }}
    />
  )
}

function click(el: Element | null) {
  if (!el) throw new Error('missing element')
  act(() => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    ;(el as HTMLElement).click()
  })
}

function openPicker() {
  click(host.querySelector('button[aria-haspopup="dialog"]'))
}

beforeEach(() => {
  last = null
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent() {
        return false
      },
      onchange: null,
    }),
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('DateRangePicker', () => {
  it('applies a preset and closes', () => {
    act(() => {
      root.render(<Harness initial={{ preset: 'today', ...rangeForPreset('today', TODAY) }} />)
    })
    openPicker()
    expect(document.querySelector('[data-preset="7d"]')).not.toBeNull()
    click(document.querySelector('[data-preset="7d"]'))
    expect(last).toEqual({ preset: '7d', ...rangeForPreset('7d', TODAY) })
    expect(document.querySelector('[data-preset="7d"]')).toBeNull()
  })

  it('selects a custom range with two calendar clicks', () => {
    act(() => {
      root.render(<Harness initial={{ preset: 'today', ...rangeForPreset('today', TODAY) }} />)
    })
    openPicker()
    click(document.querySelector('[data-day="2026-12-08"]'))
    expect(document.querySelector('[data-preset="custom"]')).not.toBeNull()
    const apply = document.querySelector('[data-range-apply]') as HTMLButtonElement
    expect(apply.disabled).toBe(true)
    click(document.querySelector('[data-day="2026-12-17"]'))
    expect(apply.disabled).toBe(false)
    click(apply)
    expect(last).toEqual({ preset: 'custom', from: '2026-12-08', to: '2026-12-17' })
  })

  it('applies a typed custom range on Enter', () => {
    act(() => {
      root.render(<Harness initial={{ preset: 'today', ...rangeForPreset('today', TODAY) }} />)
    })
    openPicker()
    const from = document.querySelector('[data-range-from]') as HTMLInputElement
    const to = document.querySelector('[data-range-to]') as HTMLInputElement
    const setNative = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => {
      setNative.call(from, '08/12/2026')
      from.dispatchEvent(new Event('input', { bubbles: true }))
      setNative.call(to, '17/12/2026')
      to.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      to.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(last).toEqual({ preset: 'custom', from: '2026-12-08', to: '2026-12-17' })
  })

  it('disables future days', () => {
    act(() => {
      root.render(<Harness initial={{ preset: 'today', ...rangeForPreset('today', TODAY) }} />)
    })
    openPicker()
    const future = document.querySelector('[data-day="2026-12-25"]') as HTMLButtonElement
    expect(future).not.toBeNull()
    expect(future.disabled).toBe(true)
    expect(future.getAttribute('title')).toBe('Future date')
    click(future)
    expect(last).toBeNull()
  })

  it('highlights Aujourd’hui when the range is today, even if the stored preset is custom', () => {
    act(() => {
      root.render(<Harness initial={{ preset: 'custom', from: TODAY, to: TODAY }} />)
    })
    openPicker()
    expect(document.querySelector('[data-preset="today"]')?.getAttribute('data-selected')).toBe('true')
    expect(document.querySelector('[data-preset="custom"]')?.getAttribute('data-selected')).toBeNull()
  })

  it('paints no range band on a single-day selection', () => {
    act(() => {
      root.render(<Harness initial={{ preset: 'today', ...rangeForPreset('today', TODAY) }} />)
    })
    openPicker()
    const todayCell = document.querySelector(`[data-day="${TODAY}"]`)?.closest('[role="gridcell"]')
    expect(todayCell?.getAttribute('data-range-band')).toBe('single')
    expect(todayCell?.querySelector('[class*="FFEDD5"]')).toBeNull()
  })

  it('paints a half-cell band on a multi-day range', () => {
    act(() => {
      root.render(
        <Harness initial={{ preset: 'custom', from: '2026-12-08', to: '2026-12-17' }} />,
      )
    })
    openPicker()
    expect(document.querySelector('[data-day="2026-12-08"]')?.closest('[role="gridcell"]')?.getAttribute('data-range-band')).toBe(
      'start',
    )
    expect(document.querySelector('[data-day="2026-12-12"]')?.closest('[role="gridcell"]')?.getAttribute('data-range-band')).toBe(
      'mid',
    )
    expect(document.querySelector('[data-day="2026-12-17"]')?.closest('[role="gridcell"]')?.getAttribute('data-range-band')).toBe(
      'end',
    )
    const startBand = document
      .querySelector('[data-day="2026-12-08"]')
      ?.closest('[role="gridcell"]')
      ?.querySelector('[class*="FFEDD5"]')
    expect(startBand?.className).toContain('start-1/2')
  })

  it('previews the range on hover after the first day click', () => {
    act(() => {
      root.render(<Harness initial={{ preset: 'today', ...rangeForPreset('today', TODAY) }} />)
    })
    openPicker()
    click(document.querySelector('[data-day="2026-12-08"]'))
    act(() => {
      document.querySelector('[data-day="2026-12-10"]')?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    })
    expect(document.querySelector('[data-day="2026-12-08"]')?.closest('[role="gridcell"]')?.getAttribute('data-range-band')).toBe(
      'start',
    )
    expect(document.querySelector('[data-day="2026-12-09"]')?.closest('[role="gridcell"]')?.getAttribute('data-range-band')).toBe(
      'mid',
    )
    expect(document.querySelector('[data-day="2026-12-10"]')?.closest('[role="gridcell"]')?.getAttribute('data-range-band')).toBe(
      'end',
    )
  })

  it('hides adjacent-month days and closes on Escape', () => {
    act(() => {
      root.render(<Harness initial={{ preset: 'today', ...rangeForPreset('today', TODAY) }} />)
    })
    openPicker()
    expect(document.querySelector('[data-day="2026-11-30"]')).toBeNull()
    expect(document.querySelector('[data-day="2027-01-01"]')).toBeNull()
    const grid = document.querySelector('[role="grid"]')
    act(() => {
      grid?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.querySelector('[data-preset="today"]')).toBeNull()
  })
})
